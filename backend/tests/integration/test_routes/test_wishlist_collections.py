"""One wishlist entry sought for N collections (registered once)."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.dependencies import get_db
from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection
from api.models.wishlist import WishlistItem
from core.bootstrap import WISHLIST_LINK_BACKFILL
from main import app

_engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)


async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as session:
        yield session


@pytest.fixture(autouse=True)
async def _setup_db():
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


@pytest.fixture()
async def client() -> AsyncGenerator[AsyncClient, None]:
    app.dependency_overrides[get_db] = _override_get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


@pytest.fixture()
async def db() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as session:
        yield session


@pytest.fixture()
async def world(db: AsyncSession) -> dict[str, str]:
    """Two mixed collections and one catalog item."""
    main = MainCategory(id=str(uuid4()), name="M", slug="m")
    db.add(main)
    await db.flush()
    sub = SubCategory(id=str(uuid4()), main_category_id=main.id, name="S", slug="s")
    db.add(sub)
    await db.flush()
    catalog = Catalog(id=str(uuid4()), sub_category_id=sub.id, name="C")
    db.add(catalog)
    await db.flush()
    item = CatalogItem(id=str(uuid4()), catalog_id=catalog.id, title="Zelda")
    col_a = Collection(id=str(uuid4()), name="A", collection_type="mixed")
    col_b = Collection(id=str(uuid4()), name="B", collection_type="mixed")
    db.add_all([item, col_a, col_b])
    await db.commit()
    return {"item": item.id, "a": col_a.id, "b": col_b.id}


async def _create(client: AsyncClient, world: dict[str, str], **extra: object) -> dict:
    payload = {"collection_id": world["a"], "catalog_item_id": world["item"], **extra}
    response = await client.post("/api/wishlist", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


class TestWishlistCollectionLinks:
    async def test_create_with_extra_collections_returns_all_as_chips(
        self, client: AsyncClient, world: dict[str, str]
    ) -> None:
        body = await _create(client, world, collection_ids=[world["b"]])
        assert set(body["collection_ids"]) == {world["a"], world["b"]}
        assert {c["name"] for c in body["collections"]} == {"A", "B"}
        assert body["collections"][0]["id"] == world["a"]

    async def test_create_same_catalog_item_again_registers_once(
        self, client: AsyncClient, world: dict[str, str]
    ) -> None:
        first = await _create(client, world)
        second = await client.post(
            "/api/wishlist",
            json={"collection_id": world["b"], "catalog_item_id": world["item"]},
        )
        assert second.json()["id"] == first["id"]
        assert set(second.json()["collection_ids"]) == {world["a"], world["b"]}
        listing = (await client.get("/api/wishlist")).json()
        assert len(listing) == 1

    async def test_list_filter_by_either_collection_returns_the_entry(
        self, client: AsyncClient, world: dict[str, str]
    ) -> None:
        created = await _create(client, world, collection_ids=[world["b"]])
        for key in ("a", "b"):
            rows = (await client.get(f"/api/wishlist?collection_id={world[key]}")).json()
            assert [r["id"] for r in rows] == [created["id"]]

    async def test_update_collection_ids_replaces_links_and_moves_primary(
        self, client: AsyncClient, world: dict[str, str]
    ) -> None:
        created = await _create(client, world)
        response = await client.put(
            f"/api/wishlist/{created['id']}", json={"collection_ids": [world["b"]]}
        )
        assert response.status_code == 200
        assert response.json()["collection_ids"] == [world["b"]]
        assert response.json()["collection_id"] == world["b"]
        rows = (await client.get(f"/api/wishlist?collection_id={world['a']}")).json()
        assert rows == []

    async def test_update_with_empty_collection_ids_returns_422(
        self, client: AsyncClient, world: dict[str, str]
    ) -> None:
        created = await _create(client, world)
        response = await client.put(
            f"/api/wishlist/{created['id']}", json={"collection_ids": []}
        )
        assert response.status_code == 422

    async def test_create_with_unknown_collection_returns_404(
        self, client: AsyncClient, world: dict[str, str]
    ) -> None:
        response = await client.post(
            "/api/wishlist",
            json={
                "collection_id": world["a"],
                "catalog_item_id": world["item"],
                "collection_ids": [str(uuid4())],
            },
        )
        assert response.status_code == 404

    async def test_acquire_and_add_into_chosen_collection(
        self, client: AsyncClient, world: dict[str, str]
    ) -> None:
        created = await _create(client, world, collection_ids=[world["b"]])
        response = await client.post(
            f"/api/wishlist/{created['id']}/acquire-and-add",
            json={
                "collection_id": world["b"],
                "collection_item": {
                    "catalog_item_id": world["item"],
                    "condition": "good",
                },
            },
        )
        assert response.status_code == 200, response.text
        assert response.json()["is_acquired"] is True
        copies = (await client.get(f"/api/collections/{world['b']}/items")).json()
        assert len(copies) == 1
        assert (await client.get(f"/api/collections/{world['a']}/items")).json() == []

    async def test_acquire_and_add_into_foreign_collection_returns_422(
        self, client: AsyncClient, world: dict[str, str]
    ) -> None:
        created = await _create(client, world)
        response = await client.post(
            f"/api/wishlist/{created['id']}/acquire-and-add",
            json={
                "collection_id": world["b"],
                "collection_item": {
                    "catalog_item_id": world["item"],
                    "condition": "good",
                },
            },
        )
        assert response.status_code == 422


class TestWishlistLinkBackfill:
    async def test_backfill_links_legacy_entries_once(
        self, db: AsyncSession, world: dict[str, str]
    ) -> None:
        entry = WishlistItem(
            id=str(uuid4()), collection_id=world["a"], catalog_item_id=world["item"]
        )
        db.add(entry)
        await db.commit()
        for _ in range(2):  # idempotent
            await db.execute(text(WISHLIST_LINK_BACKFILL))
            await db.commit()
        rows = (
            await db.execute(
                text("SELECT collection_id FROM wishlist_item_collections")
            )
        ).all()
        assert len(rows) == 1
