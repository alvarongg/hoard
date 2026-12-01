"""Barcode columns coming from CSV and JSON catalog imports."""

from __future__ import annotations

import json

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.services.catalog_import_service import CatalogImportService
from api.services.csv_import_service import CsvImportService


@pytest.fixture()
async def db_session() -> AsyncSession:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    async with factory() as session:
        yield session
    await engine.dispose()


async def _catalog(db: AsyncSession) -> Catalog:
    main = MainCategory(name="Libros", slug="libros")
    db.add(main)
    await db.flush()
    sub = SubCategory(main_category_id=main.id, name="Novelas", slug="novelas")
    db.add(sub)
    await db.flush()
    catalog = Catalog(sub_category_id=sub.id, name="Tolkien")
    db.add(catalog)
    await db.commit()
    return catalog


class TestCsvBarcodes:
    async def test_barcode_column_is_normalized(self, db_session: AsyncSession) -> None:
        catalog = await _catalog(db_session)
        csv_bytes = b"title,barcode\nLa Comunidad,0-306-40615-2\n"
        result = await CsvImportService(db_session).import_catalog_items(
            catalog.id, csv_bytes, "x.csv"
        )
        item = (await db_session.execute(select(CatalogItem))).scalar_one()
        assert result.created_count == 1
        assert item.barcode == "9780306406157"

    async def test_legacy_ean_column_fills_barcode(self, db_session: AsyncSession) -> None:
        catalog = await _catalog(db_session)
        await CsvImportService(db_session).import_catalog_items(
            catalog.id, b"title,ean\nX,4006381333931\n", "x.csv"
        )
        item = (await db_session.execute(select(CatalogItem))).scalar_one()
        assert (item.ean, item.barcode) == ("4006381333931", "4006381333931")

    async def test_invalid_barcode_row_is_reported(self, db_session: AsyncSession) -> None:
        catalog = await _catalog(db_session)
        result = await CsvImportService(db_session).import_catalog_items(
            catalog.id, b"title,barcode\nX,abc\n", "x.csv"
        )
        assert (result.created_count, result.error_count) == (0, 1)


class TestJsonBarcodes:
    @staticmethod
    def _envelope(item: dict) -> bytes:
        return json.dumps({
            "schema_version": "1.0", "entity_type": "catalog",
            "catalog": {
                "id": "t", "name": "Tolkien", "version": "1.0.0",
                "target_sub_category": {"category": "Libros", "sub_category": "Novelas"},
            },
            "items": [item],
        }).encode()

    async def test_payload_codes_are_imported(self, db_session: AsyncSession) -> None:
        await CatalogImportService(db_session).execute(
            self._envelope({"title": "Hobbit", "isbn": "0-306-40615-2"})
        )
        item = (await db_session.execute(select(CatalogItem))).scalar_one()
        assert (item.isbn, item.barcode) == ("0-306-40615-2", "9780306406157")

    async def test_payload_without_codes_leaves_barcode_empty(
        self, db_session: AsyncSession
    ) -> None:
        await CatalogImportService(db_session).execute(self._envelope({"title": "Sin codigo"}))
        item = (await db_session.execute(select(CatalogItem))).scalar_one()
        assert item.barcode is None
