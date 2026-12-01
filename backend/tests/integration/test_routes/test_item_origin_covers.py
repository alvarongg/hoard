"""Wishlist / collection cards: offline covers and the item origin (category path)."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.dependencies import get_db
from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.catalog_image import STATUS_DONE, STATUS_PENDING, CatalogImage
from api.models.category import MainCategory, SubCategory
from api.models.collection import (
    Collection,
    CollectionCatalog,
    CollectionItem,
    CollectionItemMembership,
)
from api.models.wishlist import WishlistItem
from api.services.catalog_image_service import local_url_for, url_hash
from main import app

# Real production cover of Ocarina of Time (Rev 2): a libretro git symlink.
OOT = (
    "https://raw.githubusercontent.com/libretro-thumbnails/Nintendo_-_Nintendo_64/master/"
    "Named_Boxarts/Legend%20of%20Zelda%2C%20The%20-%20Ocarina%20of%20Time%20%28USA%29"
    "%20%28Rev%202%29.png"
)
NES = "https://x.test/Legend%20of%20Zelda%2C%20The%20%28USA%29.png"
BOX = "https://x.test/box.png"

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)


def _id() -> str:
    return str(uuid4())


async def _override_db() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as s:
        yield s


class Env:
    client: AsyncClient
    collection: str
    catalog: str
    oot: str
    nes: str
    copy: str
    wish_oot: str
    wish_nes: str


@pytest.fixture()
async def env() -> AsyncGenerator[Env, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    out = Env()
    async with _Session() as db:
        mc = MainCategory(id=_id(), name="Videojuegos", slug="videojuegos")
        sub = SubCategory(id=_id(), main_category_id=mc.id, name="Nintendo 64", slug="n64")
        db.add_all([mc, sub])
        await db.flush()
        cat = Catalog(id=_id(), sub_category_id=sub.id, name="N64 Games", platform="Nintendo 64")
        db.add(cat)
        await db.flush()
        oot = CatalogItem(
            id=_id(), catalog_id=cat.id, title="Ocarina of Time", region="NA",
            language="English", release_year=1998, cover_image_url=OOT,
        )
        nes = CatalogItem(
            id=_id(), catalog_id=cat.id, title="The Legend of Zelda", region="NA",
            cover_image_url=None, images=[{"url": BOX, "type": "box_front"}],
        )
        coll = Collection(id=_id(), name="Zelda", collection_type="mixed")
        db.add_all([oot, nes, coll])
        await db.flush()
        db.add(CollectionCatalog(collection_id=coll.id, catalog_id=cat.id, is_primary=True))
        copy = CollectionItem(
            id=_id(), collection_id=coll.id, catalog_item_id=oot.id, condition="good"
        )
        db.add(copy)
        await db.flush()
        db.add(CollectionItemMembership(collection_id=coll.id, collection_item_id=copy.id))
        w1 = WishlistItem(id=_id(), collection_id=coll.id, catalog_item_id=oot.id)
        w2 = WishlistItem(id=_id(), collection_id=coll.id, catalog_item_id=nes.id)
        db.add_all([w1, w2])
        db.add(CatalogImage(url_hash=url_hash(OOT), source_url=OOT, status=STATUS_DONE))
        await db.commit()
        out.collection, out.catalog, out.oot, out.nes = coll.id, cat.id, oot.id, nes.id
        out.copy, out.wish_oot, out.wish_nes = copy.id, w1.id, w2.id
    app.dependency_overrides[get_db] = _override_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        out.client = client
        yield out
    app.dependency_overrides.pop(get_db, None)
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


LOCAL_OOT = local_url_for(url_hash(OOT))


def _assert_origin(origin: dict) -> None:
    assert origin["category"] == "Videojuegos"
    assert origin["sub_category"] == "Nintendo 64"
    assert origin["platform"] == "Nintendo 64"
    assert origin["catalog_name"] == "N64 Games"
    assert origin["region"] == "NA"


class TestWishlistCovers:
    async def test_get_wishlist_item_returns_local_cover_and_origin(self, env: Env) -> None:
        r = await env.client.get(f"/api/wishlist/{env.wish_oot}")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["catalog_cover_image_url"] == LOCAL_OOT
        assert body["catalog_cover_fallback_url"] == OOT
        _assert_origin(body["origin"])
        assert body["origin"]["year"] == 1998

    async def test_list_wishlist_resolves_every_card(self, env: Env) -> None:
        r = await env.client.get("/api/wishlist", params={"collection_id": env.collection})
        assert r.status_code == 200, r.text
        by_id = {i["id"]: i for i in r.json()}
        assert by_id[env.wish_oot]["catalog_cover_image_url"] == LOCAL_OOT
        # No cover: falls back to the (not yet mirrored) box_front image.
        assert by_id[env.wish_nes]["catalog_cover_image_url"] == BOX
        _assert_origin(by_id[env.wish_nes]["origin"])

    async def test_list_wishlist_queues_unmirrored_images(self, env: Env) -> None:
        await env.client.get("/api/wishlist")
        async with _Session() as db:
            status = (
                await db.execute(
                    select(CatalogImage.status).where(CatalogImage.url_hash == url_hash(BOX))
                )
            ).scalar_one()
        assert status == STATUS_PENDING


class TestCollectionItemCovers:
    async def test_get_collection_item_returns_local_cover_and_origin(self, env: Env) -> None:
        r = await env.client.get(f"/api/items/{env.copy}")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["catalog_cover_image_url"] == LOCAL_OOT
        _assert_origin(body["origin"])

    async def test_list_collection_items_returns_origin(self, env: Env) -> None:
        r = await env.client.get(f"/api/collections/{env.collection}/items")
        assert r.status_code == 200, r.text
        (item,) = r.json()
        assert item["catalog_cover_image_url"] == LOCAL_OOT
        _assert_origin(item["origin"])


class TestOtherListings:
    async def test_my_items_search_returns_local_cover_and_origin(self, env: Env) -> None:
        r = await env.client.get("/api/my-items/search")
        assert r.status_code == 200, r.text
        (item,) = r.json()["items"]
        assert item["cover_image_url"] == LOCAL_OOT
        assert item["cover_fallback_url"] == OOT
        _assert_origin(item["origin"])

    async def test_shelf_returns_local_cover(self, env: Env) -> None:
        r = await env.client.get(f"/api/collections/{env.collection}/shelf")
        assert r.status_code == 200, r.text
        (item,) = r.json()["items"]
        assert item["cover_url"] == LOCAL_OOT

    async def test_gaps_missing_uses_box_front_when_cover_is_null(self, env: Env) -> None:
        r = await env.client.get(
            f"/api/collections/{env.collection}/gaps/catalogs/{env.catalog}/missing"
        )
        assert r.status_code == 200, r.text
        (item,) = r.json()["items"]
        assert item["id"] == env.nes
        assert item["cover_url"] == BOX
