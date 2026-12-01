"""Integration tests for the change history (audit log)."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.auth import get_current_user
from api.dependencies import get_db
from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection, CollectionItem
from api.models.user import User
from api.services.audit_service import diff, snapshot
from core.audit_context import Actor, get_actor, set_actor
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
    set_actor(None)


@pytest.fixture()
async def client() -> AsyncGenerator[AsyncClient, None]:
    app.dependency_overrides[get_db] = _override_get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


@pytest.fixture()
async def copy_id() -> str:
    async with _Session() as db:
        main = MainCategory(id=str(uuid4()), name="M", slug="m")
        db.add(main)
        await db.flush()
        sub = SubCategory(id=str(uuid4()), main_category_id=main.id, name="S", slug="s")
        db.add(sub)
        await db.flush()
        catalog = Catalog(id=str(uuid4()), sub_category_id=sub.id, name="C")
        col = Collection(id=str(uuid4()), name="Col", collection_type="mixed")
        db.add_all([catalog, col])
        await db.flush()
        cat_item = CatalogItem(id=str(uuid4()), catalog_id=catalog.id, title="Zelda")
        db.add(cat_item)
        await db.flush()
        item = CollectionItem(
            id=str(uuid4()), collection_id=col.id, catalog_item_id=cat_item.id, condition="good"
        )
        db.add(item)
        await db.commit()
        return item.id


class TestHelpers:
    def test_diff_returns_only_changed_fields(self) -> None:
        assert diff({"a": 1, "b": 2}, {"a": 1, "b": 3}) == {"b": (2, 3)}

    def test_diff_with_no_changes_is_empty(self) -> None:
        assert diff({"a": 1}, {"a": 1}) == {}

    def test_snapshot_skips_timestamps(self) -> None:
        item = CollectionItem(id="x", collection_id="c", catalog_item_id="i", condition="good")
        snap = snapshot(item)
        assert snap["condition"] == "good"
        assert "updated_at" not in snap and "deleted_at" not in snap

    def test_actor_roundtrip(self) -> None:
        set_actor(Actor("u1", "ana"))
        assert get_actor() == Actor("u1", "ana")


class TestItemHistory:
    async def test_update_records_one_row_per_changed_field(
        self, client: AsyncClient, copy_id: str
    ) -> None:
        set_actor(Actor("00000000-0000-0000-0000-000000000009", "ana"))
        resp = await client.put(
            f"/api/items/{copy_id}", json={"condition": "mint", "notes": "boxed"}
        )
        assert resp.status_code == 200
        rows = (await client.get(f"/api/audit?entity_id={copy_id}")).json()
        by_field = {r["field"]: r for r in rows}
        assert set(by_field) == {"condition", "notes"}
        assert by_field["condition"]["old_value"] == "good"
        assert by_field["condition"]["new_value"] == "mint"
        assert by_field["condition"]["actor_name"] == "ana"
        assert by_field["condition"]["action"] == "updated"

    async def test_unchanged_update_records_nothing(
        self, client: AsyncClient, copy_id: str
    ) -> None:
        await client.put(f"/api/items/{copy_id}", json={"condition": "good"})
        assert (await client.get(f"/api/audit?entity_id={copy_id}")).json() == []

    async def test_delete_and_restore_are_recorded(
        self, client: AsyncClient, copy_id: str
    ) -> None:
        await client.delete(f"/api/items/{copy_id}")
        await client.post(f"/api/trash/collection_item/{copy_id}/restore")
        rows = (await client.get(f"/api/audit?entity_id={copy_id}")).json()
        assert {r["action"] for r in rows} == {"deleted", "restored"}
        assert all(r["entity_label"] == "Zelda" for r in rows)

    async def test_purge_is_recorded(self, client: AsyncClient, copy_id: str) -> None:
        await client.delete(f"/api/items/{copy_id}")
        await client.delete(f"/api/trash/collection_item/{copy_id}")
        rows = (await client.get(f"/api/audit?entity_id={copy_id}")).json()
        assert "purged" in {r["action"] for r in rows}


class TestAdminLog:
    async def test_global_log_lists_every_item(self, client: AsyncClient, copy_id: str) -> None:
        await client.put(f"/api/items/{copy_id}", json={"condition": "fair"})
        rows = (await client.get("/api/audit?entity_type=collection_item")).json()
        assert len(rows) == 1

    async def test_actor_filter(self, client: AsyncClient, copy_id: str) -> None:
        set_actor(Actor("00000000-0000-0000-0000-000000000009", "ana"))
        await client.put(f"/api/items/{copy_id}", json={"condition": "fair"})
        assert len((await client.get("/api/audit?actor=ana")).json()) == 1
        assert (await client.get("/api/audit?actor=bob")).json() == []

    async def test_global_log_is_forbidden_for_regular_users(
        self, client: AsyncClient, copy_id: str
    ) -> None:
        user = User(
            id="00000000-0000-0000-0000-000000000002", username="u", password_hash="x",
            role="user", is_active=True, must_change_password=False,
        )
        app.dependency_overrides[get_current_user] = lambda: user
        assert (await client.get("/api/audit")).status_code == 403
        assert (await client.get(f"/api/audit?entity_id={copy_id}")).status_code == 200
