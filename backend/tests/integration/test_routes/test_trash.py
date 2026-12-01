"""Integration tests for the trash (soft delete) flow."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from datetime import timedelta
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.dependencies import get_db
from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection, CollectionItem
from api.models.wishlist import WishlistItem
from api.services.trash_service import utcnow
from core.soft_delete import INCLUDE_DELETED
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
    """A collection holding one copy, one wishlist entry and a spare catalog item."""
    main = MainCategory(id=str(uuid4()), name="Main", slug="main")
    db.add(main)
    await db.flush()
    sub = SubCategory(id=str(uuid4()), main_category_id=main.id, name="Sub", slug="sub")
    db.add(sub)
    await db.flush()
    catalog = Catalog(id=str(uuid4()), sub_category_id=sub.id, name="Cat", total_items=2)
    collection = Collection(id=str(uuid4()), name="Col", collection_type="mixed")
    db.add_all([catalog, collection])
    await db.flush()
    owned = CatalogItem(id=str(uuid4()), catalog_id=catalog.id, title="Owned game")
    wanted = CatalogItem(id=str(uuid4()), catalog_id=catalog.id, title="Wanted game")
    db.add_all([owned, wanted])
    await db.flush()
    copy = CollectionItem(
        id=str(uuid4()), collection_id=collection.id, catalog_item_id=owned.id, condition="good"
    )
    wish = WishlistItem(
        id=str(uuid4()), collection_id=collection.id, catalog_item_id=wanted.id
    )
    db.add_all([copy, wish])
    await db.commit()
    return {
        "collection": collection.id, "catalog": catalog.id, "owned": owned.id,
        "wanted": wanted.id, "copy": copy.id, "wish": wish.id,
    }


class TestSoftDelete:
    async def test_delete_collection_item_hides_it_and_lists_it_in_trash(
        self, client: AsyncClient, world: dict[str, str]
    ) -> None:
        resp = await client.delete(f"/api/items/{world['copy']}")
        assert resp.status_code == 204
        assert (await client.get(f"/api/items/{world['copy']}")).status_code == 404
        listing = (await client.get(f"/api/collections/{world['collection']}/items")).json()
        assert listing == []
        trash = (await client.get("/api/trash")).json()
        assert [(e["entity_type"], e["label"]) for e in trash] == [
            ("collection_item", "Owned game")
        ]

    async def test_row_survives_in_database_with_deleted_at(
        self, client: AsyncClient, db: AsyncSession, world: dict[str, str]
    ) -> None:
        await client.delete(f"/api/items/{world['copy']}")
        row = (
            await db.execute(
                select(CollectionItem)
                .where(CollectionItem.id == world["copy"])
                .execution_options(**{INCLUDE_DELETED: True})
            )
        ).scalar_one()
        assert row.deleted_at is not None

    async def test_delete_wishlist_item_goes_to_trash(
        self, client: AsyncClient, world: dict[str, str]
    ) -> None:
        assert (await client.delete(f"/api/wishlist/{world['wish']}")).status_code == 204
        assert (await client.get(f"/api/wishlist/{world['wish']}")).status_code == 404
        trash = (await client.get("/api/trash?entity_type=wishlist_item")).json()
        assert len(trash) == 1 and trash[0]["label"] == "Wanted game"

    async def test_delete_catalog_item_in_use_is_rejected(
        self, client: AsyncClient, world: dict[str, str]
    ) -> None:
        resp = await client.delete(f"/api/catalog-items/{world['owned']}")
        assert resp.status_code == 422
        assert (await client.get("/api/trash")).json() == []

    async def test_delete_unused_catalog_item_updates_catalog_total(
        self, client: AsyncClient, db: AsyncSession, world: dict[str, str]
    ) -> None:
        await client.delete(f"/api/wishlist/{world['wish']}")
        assert (await client.delete(f"/api/catalog-items/{world['wanted']}")).status_code == 204
        catalog = await db.get(Catalog, world["catalog"])
        assert catalog.total_items == 1
        entries = (await client.get("/api/trash?entity_type=catalog_item")).json()
        assert entries[0]["label"] == "Wanted game"


class TestRestore:
    async def test_restore_brings_item_back(
        self, client: AsyncClient, world: dict[str, str]
    ) -> None:
        await client.delete(f"/api/items/{world['copy']}")
        resp = await client.post(f"/api/trash/collection_item/{world['copy']}/restore")
        assert resp.status_code == 200
        assert (await client.get(f"/api/items/{world['copy']}")).status_code == 200
        assert (await client.get("/api/trash")).json() == []

    async def test_restore_unknown_returns_404(self, client: AsyncClient) -> None:
        resp = await client.post(f"/api/trash/collection_item/{uuid4()}/restore")
        assert resp.status_code == 404

    async def test_restore_catalog_item_restores_total(
        self, client: AsyncClient, db: AsyncSession, world: dict[str, str]
    ) -> None:
        await client.delete(f"/api/wishlist/{world['wish']}")
        await client.delete(f"/api/catalog-items/{world['wanted']}")
        resp = await client.post(f"/api/trash/catalog_item/{world['wanted']}/restore")
        assert resp.status_code == 200
        db.expire_all()
        assert (await db.get(Catalog, world["catalog"])).total_items == 2

    async def test_restore_wishlist_with_trashed_catalog_item_is_rejected(
        self, client: AsyncClient, world: dict[str, str]
    ) -> None:
        await client.delete(f"/api/wishlist/{world['wish']}")
        await client.delete(f"/api/catalog-items/{world['wanted']}")
        resp = await client.post(f"/api/trash/wishlist_item/{world['wish']}/restore")
        assert resp.status_code == 422


class TestPurge:
    async def test_purge_one_removes_row_for_good(
        self, client: AsyncClient, db: AsyncSession, world: dict[str, str]
    ) -> None:
        await client.delete(f"/api/items/{world['copy']}")
        resp = await client.delete(f"/api/trash/collection_item/{world['copy']}")
        assert resp.status_code == 204
        gone = (
            await db.execute(
                select(CollectionItem)
                .where(CollectionItem.id == world["copy"])
                .execution_options(**{INCLUDE_DELETED: True})
            )
        ).scalar_one_or_none()
        assert gone is None

    async def test_purge_active_item_returns_404(
        self, client: AsyncClient, world: dict[str, str]
    ) -> None:
        resp = await client.delete(f"/api/trash/collection_item/{world['copy']}")
        assert resp.status_code == 404

    async def test_empty_trash_removes_everything(
        self, client: AsyncClient, world: dict[str, str]
    ) -> None:
        await client.delete(f"/api/items/{world['copy']}")
        await client.delete(f"/api/wishlist/{world['wish']}")
        resp = await client.delete("/api/trash")
        assert resp.json() == {"purged": 2}
        assert (await client.get("/api/trash")).json() == []

    async def test_purge_expired_only_removes_old_rows(
        self, client: AsyncClient, db: AsyncSession, world: dict[str, str]
    ) -> None:
        await client.delete(f"/api/items/{world['copy']}")
        await client.delete(f"/api/wishlist/{world['wish']}")
        old = (
            await db.execute(
                select(CollectionItem)
                .where(CollectionItem.id == world["copy"])
                .execution_options(**{INCLUDE_DELETED: True})
            )
        ).scalar_one()
        old.deleted_at = utcnow() - timedelta(days=40)
        await db.commit()
        resp = await client.post("/api/trash/purge-expired")
        assert resp.json() == {"purged": 1}
        remaining = (await client.get("/api/trash")).json()
        assert [e["entity_type"] for e in remaining] == ["wishlist_item"]

    async def test_purge_expired_with_zero_retention_keeps_everything(
        self, client: AsyncClient, world: dict[str, str]
    ) -> None:
        await client.put("/api/trash/settings", json={"retention_days": 0})
        await client.delete(f"/api/items/{world['copy']}")
        assert (await client.post("/api/trash/purge-expired")).json() == {"purged": 0}


class TestSettings:
    async def test_default_retention_is_30_days(self, client: AsyncClient) -> None:
        assert (await client.get("/api/trash/settings")).json() == {"retention_days": 30}

    async def test_update_retention_persists(self, client: AsyncClient) -> None:
        await client.put("/api/trash/settings", json={"retention_days": 7})
        assert (await client.get("/api/trash/settings")).json() == {"retention_days": 7}

    async def test_negative_retention_is_rejected(self, client: AsyncClient) -> None:
        resp = await client.put("/api/trash/settings", json={"retention_days": -1})
        assert resp.status_code == 422
