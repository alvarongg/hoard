"""Extension -> catalog item pictures: upload, validation, dedupe, permissions."""

from __future__ import annotations

import io
import os
from collections.abc import AsyncGenerator
from pathlib import Path
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from PIL import Image
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.auth import get_current_user
from api.dependencies import get_db
from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection
from api.models.user import ApiToken, User
from api.models.wishlist import WishlistItem
from core.config import Settings, get_settings
from core.database import get_async_session
from core.security import hash_api_token, new_api_token
from main import app
from tests.catalog_v2 import png_bytes

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)


async def _override() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as s:
        yield s


@pytest.fixture()
def upload_dir(tmp_path: Path) -> Path:
    return tmp_path / "uploads"


@pytest.fixture()
async def ids() -> AsyncGenerator[dict, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with _Session() as s:
        mc = MainCategory(id=str(uuid4()), name="M", slug="m")
        s.add(mc)
        await s.flush()
        sc = SubCategory(id=str(uuid4()), main_category_id=mc.id, name="S", slug="s")
        s.add(sc)
        await s.flush()
        cat = Catalog(id=str(uuid4()), sub_category_id=sc.id, name="NES")
        s.add(cat)
        await s.flush()
        item = CatalogItem(id=str(uuid4()), catalog_id=cat.id, title="Zelda II")
        col = Collection(id=str(uuid4()), name="C", collection_type="single_category")
        s.add_all([item, col])
        await s.flush()
        wl = WishlistItem(id=str(uuid4()), collection_id=col.id, catalog_item_id=item.id)
        s.add(wl)
        await s.commit()
        yield {"wl": wl.id, "item": item.id, "col": col.id}
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


@pytest.fixture()
async def client(ids: dict, upload_dir: Path) -> AsyncGenerator[AsyncClient, None]:
    app.dependency_overrides[get_async_session] = _override
    app.dependency_overrides[get_db] = _override
    app.dependency_overrides[get_settings] = lambda: Settings(
        UPLOAD_DIR=str(upload_dir), EXTENSION_IMAGE_MAX_MB=1
    )
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


def _post(client: AsyncClient, wl: str, data: bytes, name: str = "a.png", **form: str):
    return client.post(
        f"/api/extension/wishlist/{wl}/images",
        files={"file": (name, data, "image/png")},
        data=form,
    )


async def test_upload_stores_unassigned_image_with_thumbnail(
    client: AsyncClient, ids: dict, upload_dir: Path
) -> None:
    r = await _post(
        client, ids["wl"], png_bytes((10, 20, 30)),
        origin_url="https://shop.example/img/big.png", page_url="https://shop.example/p/1",
    )
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["type"] == "unassigned" and body["manual"] is True
    assert body["source"] == "extension"
    assert body["origin_url"] == "https://shop.example/img/big.png"
    assert body["page_url"] == "https://shop.example/p/1"
    assert body["url"].startswith("/uploads/catalog/") and body["thumb_url"].endswith("_t.webp")
    with Image.open(upload_dir / body["url"].removeprefix("/uploads/")) as full:
        assert full.format == "WEBP" and max(full.size) == 800
    with Image.open(upload_dir / body["thumb_url"].removeprefix("/uploads/")) as thumb:
        assert max(thumb.size) <= 240


async def test_upload_does_not_become_cover_and_is_counted_in_wishlist(
    client: AsyncClient, ids: dict
) -> None:
    await _post(client, ids["wl"], png_bytes((1, 2, 3)))
    item = (await client.get(f"/api/catalog-items/{ids['item']}")).json()
    assert item["cover_image_url"] is None
    assert [i["type"] for i in item["images"]] == ["unassigned"]
    listed = (await client.get("/api/wishlist")).json()
    assert listed[0]["pending_images"] == 1


async def test_upload_same_image_twice_returns_409(client: AsyncClient, ids: dict) -> None:
    data = png_bytes((50, 60, 70))
    assert (await _post(client, ids["wl"], data)).status_code == 201
    again = await _post(client, ids["wl"], data)
    assert again.status_code == 409
    item = (await client.get(f"/api/catalog-items/{ids['item']}")).json()
    assert len(item["images"]) == 1


async def test_upload_rejects_non_image_bytes_even_with_image_mime(
    client: AsyncClient, ids: dict
) -> None:
    r = await _post(client, ids["wl"], b"<svg xmlns='http://www.w3.org/2000/svg'/>", "x.png")
    assert r.status_code == 422
    r = await _post(client, ids["wl"], b"")
    assert r.status_code == 422


async def test_upload_rejects_too_small_and_unsupported_format(
    client: AsyncClient, ids: dict
) -> None:
    assert (await _post(client, ids["wl"], png_bytes((0, 0, 0), (10, 10)))).status_code == 422
    out = io.BytesIO()
    Image.new("RGB", (100, 100), (9, 9, 9)).save(out, format="TIFF")
    assert (await _post(client, ids["wl"], out.getvalue())).status_code == 422


async def test_upload_rejects_file_over_configured_limit(client: AsyncClient, ids: dict) -> None:
    noise = Image.frombytes("RGB", (700, 700), os.urandom(700 * 700 * 3))
    out = io.BytesIO()
    noise.save(out, format="PNG")
    assert len(out.getvalue()) > 1024 * 1024
    assert (await _post(client, ids["wl"], out.getvalue())).status_code == 422


async def test_upload_unknown_wishlist_item_returns_404(client: AsyncClient) -> None:
    assert (await _post(client, str(uuid4()), png_bytes())).status_code == 404


async def test_classifying_keeps_provenance_and_sets_cover(client: AsyncClient, ids: dict) -> None:
    up = (await _post(client, ids["wl"], png_bytes((5, 5, 5)), origin_url="https://a.b/i.png")).json()
    r = await client.put(
        f"/api/catalog-items/{ids['item']}/images",
        json={"images": [{"url": up["url"], "type": "cartridge", "manual": True}]},
    )
    assert r.status_code == 200
    image = r.json()["images"][0]
    assert image["type"] == "cartridge" and image["origin_url"] == "https://a.b/i.png"
    assert r.json()["cover_image_url"] == up["url"]
    assert (await client.get("/api/wishlist")).json()[0]["pending_images"] == 0


async def test_replace_images_never_makes_unassigned_the_cover(
    client: AsyncClient, ids: dict
) -> None:
    up = (await _post(client, ids["wl"], png_bytes((7, 7, 7)))).json()
    r = await client.put(
        f"/api/catalog-items/{ids['item']}/images",
        json={"images": [{"url": up["url"], "type": "unassigned", "manual": True}]},
    )
    assert r.status_code == 200 and r.json()["cover_image_url"] is None


async def test_extension_token_can_upload_but_only_through_extension_path(
    client: AsyncClient, ids: dict
) -> None:
    app.dependency_overrides.pop(get_current_user, None)  # use the real auth flow
    plain, _, prefix = new_api_token()
    async with _Session() as s:
        user = User(username="u", password_hash="x", role="user", is_active=True)
        s.add(user)
        await s.flush()
        s.add(ApiToken(user_id=user.id, name="chrome", token_hash=hash_api_token(plain),
                       token_prefix=prefix, scope="extension"))
        await s.commit()
    headers = {"Authorization": f"Bearer {plain}"}
    ok = await client.post(
        f"/api/extension/wishlist/{ids['wl']}/images",
        files={"file": ("a.png", png_bytes((3, 3, 3)), "image/png")}, headers=headers,
    )
    assert ok.status_code == 201 and ok.json()["contributed_by"]
    # an extension token cannot classify/delete (admin API outside /api/extension)
    denied = await client.put(
        f"/api/catalog-items/{ids['item']}/images", json={"images": []}, headers=headers
    )
    assert denied.status_code == 403
    anon = await client.post(
        f"/api/extension/wishlist/{ids['wl']}/images",
        files={"file": ("a.png", png_bytes((4, 4, 4)), "image/png")},
    )
    assert anon.status_code == 401


async def test_image_targets_search_filter_and_pending_count(
    client: AsyncClient, ids: dict
) -> None:
    await _post(client, ids["wl"], png_bytes((8, 8, 8)))
    found = (await client.get("/api/extension/image-targets?q=zel")).json()
    assert found == [{"id": ids["wl"], "title": "Zelda II", "pending_images": 1}]
    assert (await client.get("/api/extension/image-targets?q=mario")).json() == []
    by_col = (await client.get(f"/api/extension/image-targets?collection_id={ids['col']}")).json()
    assert [t["id"] for t in by_col] == [ids["wl"]]
    other = (await client.get(f"/api/extension/image-targets?collection_id={uuid4()}")).json()
    assert other == []


async def test_image_collections_lists_collections_with_open_wishlist(
    client: AsyncClient, ids: dict
) -> None:
    cols = (await client.get("/api/extension/image-collections")).json()
    assert cols == [{"id": ids["col"], "name": "C"}]


async def test_catalog_search_card_ignores_unassigned_cover_and_counts_pending(
    client: AsyncClient, ids: dict
) -> None:
    from api.services.catalog_search_service import invalidate_cache

    await _post(client, ids["wl"], png_bytes((11, 12, 13)))
    invalidate_cache()
    cards = (await client.get("/api/catalog-search/items?q=Zelda")).json()["items"]
    card = next(c for c in cards if c["id"] == ids["item"])
    assert card["pending_images"] == 1
    assert card["cover_url"] is None and card["image_count"] == 0


async def test_insert_is_an_assignable_part(client: AsyncClient, ids: dict) -> None:
    up = (await _post(client, ids["wl"], png_bytes((21, 22, 23)))).json()
    r = await client.put(
        f"/api/catalog-items/{ids['item']}/images",
        json={"images": [{"url": up["url"], "type": "insert", "manual": True}]},
    )
    assert r.status_code == 200 and r.json()["images"][0]["type"] == "insert"
