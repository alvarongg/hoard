"""Integration tests: barcode lookup, scanner quick-add and importers."""

from __future__ import annotations

from collections.abc import AsyncGenerator

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.dependencies import get_db
from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection, CollectionItem
from core.barcode_backfill import backfill_catalog_barcodes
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


async def _seed(**item_fields: object) -> tuple[str, str, str]:
    async with _Session() as s:
        main = MainCategory(name="Juegos", slug="juegos")
        s.add(main)
        await s.flush()
        sub = SubCategory(main_category_id=main.id, name="NES", slug="nes")
        s.add(sub)
        await s.flush()
        catalog = Catalog(sub_category_id=sub.id, name="NES Games")
        collection = Collection(name="Mi NES", collection_type="mixed")
        s.add_all([catalog, collection])
        await s.flush()
        item = CatalogItem(catalog_id=catalog.id, title="Super Mario Bros", **item_fields)
        s.add(item)
        await s.commit()
        return collection.id, catalog.id, item.id


class TestLookupByCode:
    async def test_lookup_with_matching_barcode_returns_item(self, client: AsyncClient) -> None:
        _, _, item_id = await _seed(barcode="0045496830434")
        resp = await client.get("/api/lookup", params={"code": "045496830434"})
        body = resp.json()
        assert resp.status_code == 200
        assert body["valid"] is True
        assert body["code"] == "0045496830434"
        assert [m["catalog_item_id"] for m in body["matches"]] == [item_id]
        assert body["matches"][0]["catalog_name"] == "NES Games"

    async def test_lookup_matches_legacy_upc_column(self, client: AsyncClient) -> None:
        await _seed(upc="045496830434")
        resp = await client.get("/api/lookup", params={"code": "0045496830434"})
        assert len(resp.json()["matches"]) == 1

    async def test_lookup_unknown_code_returns_empty_matches(self, client: AsyncClient) -> None:
        await _seed(barcode="0045496830434")
        resp = await client.get("/api/lookup", params={"code": "4902370500085"})
        assert resp.json()["matches"] == []
        assert resp.json()["valid"] is True

    async def test_lookup_garbage_code_is_reported_invalid(self, client: AsyncClient) -> None:
        resp = await client.get("/api/lookup", params={"code": "hola"})
        assert resp.status_code == 200
        assert resp.json() == {"code": None, "valid": False, "matches": [], "owned_item_ids": []}

    async def test_lookup_without_code_returns_422(self, client: AsyncClient) -> None:
        assert (await client.get("/api/lookup")).status_code == 422

    async def test_lookup_reports_owned_copies(self, client: AsyncClient) -> None:
        collection_id, _, item_id = await _seed(barcode="0045496830434")
        async with _Session() as s:
            s.add(CollectionItem(
                collection_id=collection_id, catalog_item_id=item_id,
                condition="good", barcode="0045496830434",
            ))
            await s.commit()
        body = (await client.get("/api/lookup", params={"code": "0045496830434"})).json()
        assert body["matches"][0]["owned_count"] == 1
        assert len(body["owned_item_ids"]) == 1


class TestLookupByTitle:
    async def test_title_search_matches_any_word(self, client: AsyncClient) -> None:
        _, _, item_id = await _seed()
        resp = await client.get("/api/lookup/title", params={"q": "mario kart"})
        assert [m["catalog_item_id"] for m in resp.json()] == [item_id]

    async def test_title_search_ignores_short_words(self, client: AsyncClient) -> None:
        await _seed()
        resp = await client.get("/api/lookup/title", params={"q": "de la"})
        assert resp.json() == []


class TestScannerQuickAdd:
    async def _associate(self, client: AsyncClient, collection_id: str, catalog_id: str) -> None:
        await client.post(
            f"/api/collections/{collection_id}/catalogs", json={"catalog_id": catalog_id}
        )

    async def test_quick_add_with_proposed_item_reuses_it(self, client: AsyncClient) -> None:
        collection_id, catalog_id, item_id = await _seed()
        await self._associate(client, collection_id, catalog_id)
        resp = await client.post(
            f"/api/collections/{collection_id}/items/quick",
            json={
                "catalog_id": catalog_id, "title": "Super Mario Bros",
                "catalog_item_id": item_id, "barcode": "045496830434",
                "collection_item": {"catalog_item_id": "x", "condition": "good"},
            },
        )
        assert resp.status_code == 201
        assert resp.json()["catalog_item_id"] == item_id
        assert resp.json()["barcode"] == "0045496830434"
        async with _Session() as s:
            item = await s.get(CatalogItem, item_id)
            assert item is not None
            assert item.barcode == "0045496830434"

    async def test_quick_add_new_item_stores_barcode_on_catalog_item(
        self, client: AsyncClient
    ) -> None:
        collection_id, catalog_id, _ = await _seed()
        await self._associate(client, collection_id, catalog_id)
        resp = await client.post(
            f"/api/collections/{collection_id}/items/quick",
            json={
                "catalog_id": catalog_id, "title": "Nuevo", "barcode": "4902370500085",
                "collection_item": {"catalog_item_id": "x", "condition": "good"},
            },
        )
        assert resp.status_code == 201
        found = (await client.get("/api/lookup", params={"code": "4902370500085"})).json()
        assert [m["title"] for m in found["matches"]] == ["Nuevo"]

    async def test_quick_add_with_item_from_other_catalog_returns_404(
        self, client: AsyncClient
    ) -> None:
        collection_id, catalog_id, _ = await _seed()
        await self._associate(client, collection_id, catalog_id)
        resp = await client.post(
            f"/api/collections/{collection_id}/items/quick",
            json={
                "catalog_id": catalog_id, "title": "x",
                "catalog_item_id": "00000000-0000-0000-0000-000000000000",
                "collection_item": {"catalog_item_id": "x", "condition": "good"},
            },
        )
        assert resp.status_code == 404

    async def test_invalid_barcode_returns_422(self, client: AsyncClient) -> None:
        collection_id, catalog_id, _ = await _seed()
        resp = await client.post(
            f"/api/collections/{collection_id}/items/quick",
            json={
                "catalog_id": catalog_id, "title": "x", "barcode": "no-es-codigo",
                "collection_item": {"catalog_item_id": "x", "condition": "good"},
            },
        )
        assert resp.status_code == 422


class TestCatalogItemBarcodeField:
    async def test_create_catalog_item_normalizes_barcode(self, client: AsyncClient) -> None:
        _, catalog_id, _ = await _seed()
        resp = await client.post(
            f"/api/catalogs/{catalog_id}/items",
            json={"catalog_id": catalog_id, "title": "Libro", "barcode": "0-306-40615-2"},
        )
        assert resp.status_code == 201
        assert resp.json()["barcode"] == "9780306406157"


class TestBackfill:
    async def test_backfill_fills_barcode_from_legacy_codes(self) -> None:
        _, _, item_id = await _seed(ean="4902370500085")
        async with _engine.begin() as conn:
            updated = await conn.run_sync(backfill_catalog_barcodes)
            again = await conn.run_sync(backfill_catalog_barcodes)
            value = (
                await conn.execute(
                    text("SELECT barcode FROM catalog_items WHERE id = :i"), {"i": item_id}
                )
            ).scalar_one()
        assert (updated, again, value) == (1, 0, "4902370500085")


class TestAutoAssociation:
    async def test_proposed_item_links_its_catalog_to_the_collection(
        self, client: AsyncClient
    ) -> None:
        collection_id, catalog_id, item_id = await _seed()
        resp = await client.post(
            f"/api/collections/{collection_id}/items/quick",
            json={
                "catalog_id": catalog_id, "title": "Super Mario Bros",
                "catalog_item_id": item_id,
                "collection_item": {"catalog_item_id": "x", "condition": "good"},
            },
        )
        assert resp.status_code == 201
        linked = await client.get(f"/api/collections/{collection_id}/catalogs")
        assert [c["id"] for c in linked.json()] == [catalog_id]
