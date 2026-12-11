"""Integration tests: GET /api/lookup/values and ISO validation on write routes."""

from __future__ import annotations

from collections.abc import AsyncGenerator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.dependencies import get_db
from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection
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


async def _seed_catalog() -> str:
    async with _Session() as s:
        main = MainCategory(name="Juegos", slug="juegos")
        s.add(main)
        await s.flush()
        sub = SubCategory(main_category_id=main.id, name="NES", slug="nes")
        s.add(sub)
        await s.flush()
        catalog = Catalog(sub_category_id=sub.id, name="NES Games")
        s.add(catalog)
        await s.flush()
        for title, publisher in [
            ("A", "Nintendo"), ("B", "Nintendo"), ("C", "Nippon"), ("D", "Sega"), ("E", None),
            ("F", " "),
        ]:
            s.add(CatalogItem(catalog_id=catalog.id, title=title, publisher=publisher))
        s.add(Collection(name="Zelda", collection_type="mixed", theme="Zelda"))
        await s.commit()
        return catalog.id


class TestLookupValues:
    async def test_values_return_distinct_counts_most_used_first(self, client: AsyncClient) -> None:
        await _seed_catalog()
        response = await client.get("/api/lookup/values", params={"field": "publisher"})
        assert response.status_code == 200
        assert response.json()[0] == {"value": "Nintendo", "count": 2}
        assert {row["value"] for row in response.json()} == {"Nintendo", "Nippon", "Sega"}

    async def test_prefix_filter_is_case_insensitive(self, client: AsyncClient) -> None:
        await _seed_catalog()
        response = await client.get("/api/lookup/values", params={"field": "publisher", "q": "ni"})
        assert [r["value"] for r in response.json()] == ["Nintendo", "Nippon"]

    async def test_like_wildcards_in_query_are_literal(self, client: AsyncClient) -> None:
        await _seed_catalog()
        response = await client.get("/api/lookup/values", params={"field": "publisher", "q": "%"})
        assert response.json() == []

    async def test_limit_is_applied(self, client: AsyncClient) -> None:
        await _seed_catalog()
        response = await client.get("/api/lookup/values", params={"field": "publisher", "limit": 1})
        assert len(response.json()) == 1

    async def test_collection_theme_field_works(self, client: AsyncClient) -> None:
        await _seed_catalog()
        response = await client.get("/api/lookup/values", params={"field": "collection_theme"})
        assert response.json() == [{"value": "Zelda", "count": 1}]

    async def test_brand_field_is_listed(self, client: AsyncClient) -> None:
        catalog_id = await _seed_catalog()
        async with _Session() as s:
            s.add(CatalogItem(catalog_id=catalog_id, title="H", brand="Hot Wheels"))
            await s.commit()
        response = await client.get("/api/lookup/values", params={"field": "brand"})
        assert response.json() == [{"value": "Hot Wheels", "count": 1}]

    async def test_unknown_field_is_rejected(self, client: AsyncClient) -> None:
        response = await client.get("/api/lookup/values", params={"field": "password_hash"})
        assert response.status_code == 422

    async def test_limit_above_maximum_is_rejected(self, client: AsyncClient) -> None:
        response = await client.get(
            "/api/lookup/values", params={"field": "publisher", "limit": 500}
        )
        assert response.status_code == 422


class TestIsoValidationRoutes:
    async def test_create_supplier_with_bad_country_returns_422(self, client: AsyncClient) -> None:
        response = await client.post("/api/suppliers", json={"name": "S", "country": "XX"})
        assert response.status_code == 422

    async def test_create_supplier_upper_cases_country(self, client: AsyncClient) -> None:
        response = await client.post("/api/suppliers", json={"name": "S", "country": "ar"})
        assert response.status_code == 201
        assert response.json()["country"] == "AR"

    async def test_create_catalog_item_normalizes_region_and_language(
        self, client: AsyncClient
    ) -> None:
        catalog_id = await _seed_catalog()
        response = await client.post(
            f"/api/catalogs/{catalog_id}/items",
            json={"catalog_id": catalog_id, "title": "Z", "region": "pal/na", "language": "es,en"},
        )
        assert response.status_code == 201
        assert response.json()["region"] == "NA/PAL"
        assert response.json()["language"] == "Es,En"

    async def test_create_catalog_item_with_bad_region_returns_422(
        self, client: AsyncClient
    ) -> None:
        catalog_id = await _seed_catalog()
        response = await client.post(
            f"/api/catalogs/{catalog_id}/items",
            json={"catalog_id": catalog_id, "title": "Z", "region": "MARS"},
        )
        assert response.status_code == 422
