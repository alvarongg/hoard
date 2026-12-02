"""Collection creation against a REAL PostgreSQL (opt-in: HOARD_TEST_DATABASE_URL).

SQLite cannot reproduce every database-side rule; production loads
``database/schema.sql`` and then ``ensure_schema``. Point the variable at such a
database and run ``pytest -m postgres``.
"""

from __future__ import annotations

from collections.abc import AsyncGenerator
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from api.dependencies import get_db
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection
from core.bootstrap import ensure_schema
from core.database import get_async_session
from main import app
from tests.conftest import HOARD_TEST_DATABASE_URL

pytestmark = pytest.mark.postgres


@pytest.fixture()
async def pg_factory() -> AsyncGenerator[async_sessionmaker[AsyncSession], None]:
    if HOARD_TEST_DATABASE_URL is None:
        pytest.skip("HOARD_TEST_DATABASE_URL is not set")
    engine = create_async_engine(HOARD_TEST_DATABASE_URL, poolclass=NullPool)
    await ensure_schema(engine)
    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    yield factory
    await engine.dispose()


@pytest.fixture()
async def world(pg_factory: async_sessionmaker[AsyncSession]) -> dict[str, str]:
    """Two sub-categories of one category, one of another, a catalog item in 'b'."""
    tag = uuid4().hex[:8]
    async with pg_factory() as db:
        games = MainCategory(name=f"G-{tag}", slug=f"g-{tag}")
        music = MainCategory(name=f"M-{tag}", slug=f"m-{tag}")
        db.add_all([games, music])
        await db.flush()
        a = SubCategory(main_category_id=games.id, name="A", slug="a")
        b = SubCategory(main_category_id=games.id, name="B", slug="b")
        v = SubCategory(main_category_id=music.id, name="V", slug="v")
        db.add_all([a, b, v])
        await db.flush()
        catalog = Catalog(sub_category_id=b.id, name=f"Cat-{tag}")
        db.add(catalog)
        await db.flush()
        item = CatalogItem(catalog_id=catalog.id, title="Item B")
        vinyl_catalog = Catalog(sub_category_id=v.id, name=f"Vinyl-{tag}")
        db.add_all([item, vinyl_catalog])
        await db.flush()
        item_v = CatalogItem(catalog_id=vinyl_catalog.id, title="Item V")
        db.add(item_v)
        await db.commit()
        return {
            "tag": tag, "a": str(a.id), "b": str(b.id), "v": str(v.id), "item_b": str(item.id),
            "item_v": str(item_v.id),
        }


@pytest.fixture()
async def client(
    pg_factory: async_sessionmaker[AsyncSession],
) -> AsyncGenerator[AsyncClient, None]:
    async def _session() -> AsyncGenerator[AsyncSession, None]:
        # A request-scoped engine: asyncpg connections must never outlive the event loop.
        engine = create_async_engine(str(HOARD_TEST_DATABASE_URL), poolclass=NullPool)
        try:
            async with async_sessionmaker(engine, expire_on_commit=False)() as session:
                yield session
        finally:
            await engine.dispose()

    app.dependency_overrides[get_async_session] = _session
    app.dependency_overrides[get_db] = _session
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as ac:
        yield ac
    app.dependency_overrides.pop(get_async_session, None)
    app.dependency_overrides.pop(get_db, None)


async def test_check_constraint_exists_in_database(
    pg_factory: async_sessionmaker[AsyncSession],
) -> None:
    async with pg_factory() as db:
        found = await db.execute(
            text("SELECT 1 FROM pg_constraint WHERE conname = 'check_single_category_restriction'")
        )
        assert found.first() is not None


async def test_create_single_category_one_sub_returns_201(
    client: AsyncClient, world: dict[str, str]
) -> None:
    response = await client.post("/api/collections", json={
        "name": f"Pokemon-{world['tag']}", "collection_type": "single_category",
        "sub_category_ids": [world["a"]],
    })
    assert response.status_code == 201, response.text
    assert response.json()["restricted_to_sub_category_id"] == world["a"]


async def test_create_single_category_several_subs_returns_201(
    client: AsyncClient, world: dict[str, str]
) -> None:
    response = await client.post("/api/collections", json={
        "name": f"Multi-{world['tag']}", "collection_type": "single_category",
        "sub_category_ids": [world["b"], world["a"]],
    })
    assert response.status_code == 201, response.text
    assert set(response.json()["sub_category_ids"]) == {world["a"], world["b"]}


async def test_create_single_category_legacy_restricted_id_returns_201(
    client: AsyncClient, world: dict[str, str]
) -> None:
    response = await client.post("/api/collections", json={
        "name": f"Legacy-{world['tag']}", "collection_type": "single_category",
        "restricted_to_sub_category_id": world["a"],
    })
    assert response.status_code == 201, response.text


@pytest.mark.parametrize("kind", ["multi_category", "mixed"])
async def test_create_other_types_return_201(
    client: AsyncClient, world: dict[str, str], kind: str
) -> None:
    response = await client.post("/api/collections", json={
        "name": f"{kind}-{world['tag']}", "collection_type": kind, "theme": "Zelda",
    })
    assert response.status_code == 201, response.text


async def test_create_with_invalid_sub_categories_returns_422_not_500(
    client: AsyncClient, world: dict[str, str]
) -> None:
    unknown = await client.post("/api/collections", json={
        "name": f"U-{world['tag']}", "collection_type": "single_category",
        "sub_category_ids": [str(uuid4())],
    })
    mixed_categories = await client.post("/api/collections", json={
        "name": f"X-{world['tag']}", "collection_type": "single_category",
        "sub_category_ids": [world["a"], world["v"]],
    })
    missing = await client.post("/api/collections", json={
        "name": f"N-{world['tag']}", "collection_type": "single_category",
    })
    assert (unknown.status_code, mixed_categories.status_code, missing.status_code) == (
        422, 422, 422,
    )


async def test_add_item_of_other_sub_category_same_category_adds_it(
    client: AsyncClient, world: dict[str, str]
) -> None:
    created = await client.post("/api/collections", json={
        "name": f"OnlyA-{world['tag']}", "collection_type": "single_category",
        "sub_category_ids": [world["a"]],
    })
    response = await client.post(
        f"/api/collections/{created.json()['id']}/items",
        json={"catalog_item_id": world["item_b"], "condition": "good"},
    )
    assert response.status_code == 201, response.text
    assert response.json()["auto_assigned"][0]["sub_category_ids"] == [world["b"]]


async def test_add_item_of_other_category_returns_422_with_message(
    client: AsyncClient, world: dict[str, str]
) -> None:
    created = await client.post("/api/collections", json={
        "name": f"OnlyA2-{world['tag']}", "collection_type": "single_category",
        "sub_category_ids": [world["a"]],
    })
    response = await client.post(
        f"/api/collections/{created.json()['id']}/items",
        json={"catalog_item_id": world["item_v"], "condition": "good"},
    )
    assert response.status_code == 422
    assert "otra categoría" in response.json()["detail"]


async def test_add_item_inside_sub_categories_returns_201(
    client: AsyncClient, world: dict[str, str]
) -> None:
    created = await client.post("/api/collections", json={
        "name": f"OnlyB-{world['tag']}", "collection_type": "single_category",
        "sub_category_ids": [world["b"]],
    })
    response = await client.post(
        f"/api/collections/{created.json()['id']}/items",
        json={"catalog_item_id": world["item_b"], "condition": "good"},
    )
    assert response.status_code == 201, response.text


async def test_update_sub_categories_keeps_constraint(
    client: AsyncClient, world: dict[str, str], pg_factory: async_sessionmaker[AsyncSession]
) -> None:
    created = await client.post("/api/collections", json={
        "name": f"Upd-{world['tag']}", "collection_type": "single_category",
        "sub_category_ids": [world["a"]],
    })
    response = await client.put(
        f"/api/collections/{created.json()['id']}", json={"sub_category_ids": [world["b"], world["a"]]}
    )
    assert response.status_code == 200, response.text
    async with pg_factory() as db:
        row = (await db.execute(
            select(Collection).where(Collection.id == created.json()["id"])
        )).scalar_one()
        assert str(row.restricted_to_sub_category_id) == world["b"]
