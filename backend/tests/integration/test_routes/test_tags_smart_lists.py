"""Integration tests for item tags and smart lists."""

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
from api.models.collection import Collection
from api.models.image import ItemImage
from api.models.user import User
from api.schemas.smart_list import normalize_tags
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
async def world() -> dict[str, list[str] | str]:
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
        cats = [
            CatalogItem(id=str(uuid4()), catalog_id=catalog.id, title=t)
            for t in ("Alpha", "Beta", "Gamma")
        ]
        db.add_all(cats)
        await db.commit()
        return {"collection": col.id, "catalog_items": [c.id for c in cats]}


async def _add(client: AsyncClient, world, index: int, **extra) -> str:
    resp = await client.post(
        f"/api/collections/{world['collection']}/items",
        json={"catalog_item_id": world["catalog_items"][index], "condition": "good", **extra},
    )
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


class TestNormalizeTags:
    def test_trims_and_dedupes_case_insensitively(self) -> None:
        assert normalize_tags([" Rare ", "rare", "", "Boxed"]) == ["Rare", "Boxed"]

    def test_none_stays_none(self) -> None:
        assert normalize_tags(None) is None

    def test_caps_length_and_count(self) -> None:
        tags = normalize_tags([f"t{i}" for i in range(40)] + ["x" * 99])
        assert len(tags) == 20
        assert normalize_tags(["x" * 99]) == ["x" * 30]


class TestItemTags:
    async def test_tags_are_saved_normalized_and_returned(
        self, client: AsyncClient, world
    ) -> None:
        item_id = await _add(client, world, 0, tags=[" Rare", "rare", "Boxed"])
        assert (await client.get(f"/api/items/{item_id}")).json()["tags"] == ["Rare", "Boxed"]

    async def test_update_replaces_tags(self, client: AsyncClient, world) -> None:
        item_id = await _add(client, world, 0, tags=["a"])
        resp = await client.put(f"/api/items/{item_id}", json={"tags": ["b", "c"]})
        assert resp.json()["tags"] == ["b", "c"]

    async def test_tag_index_counts_across_items(self, client: AsyncClient, world) -> None:
        await _add(client, world, 0, tags=["rare", "boxed"])
        await _add(client, world, 1, tags=["Rare"])
        assert (await client.get("/api/tags")).json() == [
            {"tag": "rare", "count": 2},
            {"tag": "boxed", "count": 1},
        ]

    async def test_search_filters_by_every_tag(self, client: AsyncClient, world) -> None:
        a = await _add(client, world, 0, tags=["rare", "boxed"])
        await _add(client, world, 1, tags=["rare"])
        resp = await client.get("/api/my-items/search?tag=rare&tag=BOXED")
        assert [i["id"] for i in resp.json()["items"]] == [a]
        assert resp.json()["items"][0]["tags"] == ["rare", "boxed"]


class TestSmartLists:
    async def test_no_photo_no_price_list_matches_only_bare_items(
        self, client: AsyncClient, world
    ) -> None:
        bare = await _add(client, world, 0)
        priced = await _add(client, world, 1, purchase_price="10")
        photo = await _add(client, world, 2)
        async with _Session() as db:
            db.add(
                ItemImage(
                    collection_item_id=photo, file_path="x.jpg", file_name="x.jpg",
                    is_primary=True,
                )
            )
            await db.commit()
        created = await client.post(
            "/api/smart-lists",
            json={"name": "Sin foto ni precio",
                  "definition": {"has_photos": False, "has_price": False}},
        )
        assert created.status_code == 201
        run = await client.get(f"/api/smart-lists/{created.json()['id']}/items")
        ids = {i["id"] for i in run.json()["items"]}
        assert ids == {bare}
        assert priced not in ids and photo not in ids

    async def test_list_is_scoped_to_its_owner(self, client: AsyncClient) -> None:
        created = await client.post(
            "/api/smart-lists", json={"name": "Mine", "definition": {"tags": ["x"]}}
        )
        other = User(
            id="00000000-0000-0000-0000-000000000002", username="o", password_hash="x",
            role="user", is_active=True, must_change_password=False,
        )
        app.dependency_overrides[get_current_user] = lambda: other
        assert (await client.get("/api/smart-lists")).json() == []
        resp = await client.get(f"/api/smart-lists/{created.json()['id']}/items")
        assert resp.status_code == 404

    async def test_duplicate_name_is_rejected(self, client: AsyncClient) -> None:
        body = {"name": "Dup", "definition": {}}
        await client.post("/api/smart-lists", json=body)
        resp = await client.post("/api/smart-lists", json={**body, "name": "dup"})
        assert resp.status_code == 409

    async def test_update_and_delete(self, client: AsyncClient) -> None:
        created = (
            await client.post("/api/smart-lists", json={"name": "A", "definition": {}})
        ).json()
        updated = await client.put(
            f"/api/smart-lists/{created['id']}",
            json={"name": "B", "definition": {"to_improve": True}},
        )
        assert updated.json()["name"] == "B"
        assert updated.json()["definition"]["to_improve"] is True
        assert (await client.delete(f"/api/smart-lists/{created['id']}")).status_code == 204
        assert (await client.get("/api/smart-lists")).json() == []

    async def test_unknown_sort_falls_back_to_recent(self, client: AsyncClient, world) -> None:
        await _add(client, world, 0)
        created = (
            await client.post(
                "/api/smart-lists", json={"name": "S", "definition": {"sort": "bogus"}}
            )
        ).json()
        run = await client.get(f"/api/smart-lists/{created['id']}/items")
        assert run.status_code == 200 and run.json()["total"] == 1
