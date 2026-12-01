"""Catalog format v2 import: new fields, idempotency, preserved manual edits."""

from __future__ import annotations

from collections.abc import AsyncGenerator

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.schemas.catalog import CatalogItemUpdate
from api.services.catalog_import_service import CatalogImportService
from api.services.catalog_service import CatalogService
from tests.catalog_v2 import envelope


@pytest.fixture()
async def db() -> AsyncGenerator[AsyncSession, None]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)() as s:
        yield s
    await engine.dispose()


async def _item(db: AsyncSession, ext: str) -> CatalogItem:
    rows = (await db.execute(select(CatalogItem))).scalars().all()
    return next(i for i in rows if i.custom_fields.get("external_id") == ext)


async def test_v2_fields_are_stored(db: AsyncSession) -> None:
    comps = [{"key": "cartridge", "name_es": "Cartucho", "role": "primary", "default": True}]
    result = await CatalogImportService(db).execute(
        envelope(components=comps), is_official=True
    )
    assert result.created_count == 4
    catalog = (await db.execute(select(Catalog))).scalar_one()
    assert (catalog.kind, catalog.brand, catalog.platform, catalog.media) == (
        "videogame", "Nintendo", "Game Boy", "cartridge",
    )
    assert catalog.components[0]["key"] == "cartridge"
    assert catalog.total_items == 4
    tetris = await _item(db, "gb:1")
    assert tetris.release_year == 1989
    assert [i["type"] for i in tetris.images] == ["box_front", "box_back"]
    assert tetris.cover_image_url == "https://img.example.test/tetris-na.png"


async def test_country_and_year_from_date(db: AsyncSession) -> None:
    items = [{"external_id": "b:1", "title": "Dune", "country": "ES", "release_date": "1965-08-01"}]
    await CatalogImportService(db).execute(
        envelope(items=items, kind="book", sub_category="Novelas", category="Libros",
                 platform=None, media=None),
    )
    book = await _item(db, "b:1")
    assert book.country == "ES" and book.release_year == 1965


async def test_reimport_is_idempotent(db: AsyncSession) -> None:
    svc = CatalogImportService(db)
    await svc.execute(envelope(), is_official=True)
    again = await svc.execute(envelope(), is_official=True)
    assert (again.created_count, again.updated_count, again.skipped_count) == (0, 0, 4)


async def test_manual_edits_survive_reimport(db: AsyncSession) -> None:
    await CatalogImportService(db).execute(envelope(), is_official=True)
    tetris = await _item(db, "gb:1")
    service = CatalogService(db, "/tmp/unused")
    await service.update_item(
        tetris.id,
        CatalogItemUpdate(
            title="Tetris (corrected)", publisher="Edited Pub",
            custom_fields={"platform": "Game Boy", "genre": "Edited genre"},
        ),
    )
    await db.refresh(tetris)
    edited = set(tetris.custom_fields["edited_fields"])
    assert {"title", "publisher", "custom_fields.genre"} <= edited

    # catalog changes every field upstream
    items = [
        {"external_id": "gb:1", "title": "Tetris", "publisher": "Upstream Pub", "region": "JP",
         "release_year": 1989, "custom_fields": {"platform": "Game Boy", "genre": "Upstream"}},
    ]
    await CatalogImportService(db).execute(envelope(items=items), is_official=True)
    tetris = await _item(db, "gb:1")
    assert tetris.title == "Tetris (corrected)"
    assert tetris.publisher == "Edited Pub"
    assert tetris.custom_fields["genre"] == "Edited genre"
    assert tetris.region == "JP"  # untouched field still follows the catalog
    assert "edited_fields" in tetris.custom_fields


async def test_manual_photos_survive_and_edited_images_are_frozen(db: AsyncSession) -> None:
    await CatalogImportService(db).execute(envelope(), is_official=True)
    tetris = await _item(db, "gb:1")
    manual = {"url": "/uploads/catalog/ab/abcd.webp", "type": "photo", "manual": True}
    tetris.images = [*tetris.images, manual]
    await db.commit()

    new_images = [{"url": "https://img.example.test/new.png", "type": "box_front"}]
    items = [{"external_id": "gb:1", "title": "Tetris", "region": "NA", "images": new_images,
              "release_year": 1989, "language": "En", "publisher": "Nintendo",
              "developer": "Bullet-Proof Software", "related_items_group":
              tetris.related_items_group,
              "custom_fields": {"platform": "Game Boy", "genre": "Puzzle"}}]
    await CatalogImportService(db).execute(envelope(items=items), is_official=True)
    tetris = await _item(db, "gb:1")
    assert [i["url"] for i in tetris.images] == [
        "https://img.example.test/new.png", "/uploads/catalog/ab/abcd.webp",
    ]

    # admin reorders -> official photo list frozen
    await CatalogService(db, "/tmp/unused").replace_images(
        tetris.id,
        [__import__("api.schemas.catalog", fromlist=["CatalogImageIn"]).CatalogImageIn(
            url="/uploads/catalog/ab/abcd.webp", type="photo", manual=True)],
    )
    items[0]["images"] = [{"url": "https://img.example.test/other.png", "type": "box_front"}]
    await CatalogImportService(db).execute(envelope(items=items), is_official=True)
    tetris = await _item(db, "gb:1")
    assert [i["url"] for i in tetris.images] == ["/uploads/catalog/ab/abcd.webp"]
    assert tetris.cover_image_url == "/uploads/catalog/ab/abcd.webp"


async def test_v1_files_still_import(db: AsyncSession) -> None:
    import json

    payload = json.loads(envelope())
    payload["schema_version"] = "1.0"
    del payload["catalog"]["kind"]
    result = await CatalogImportService(db).execute(json.dumps(payload).encode())
    assert result.created_count == 4


async def test_manual_uploads_keep_10mb_limit_official_allows_64(db: AsyncSession) -> None:
    from core.exceptions import ValidationError

    big = envelope() + b" " * (11 * 1024 * 1024)
    with pytest.raises(ValidationError, match="10 MB"):
        await CatalogImportService(db).preview(big)
    plan = await CatalogImportService(db).preview(big, max_size=64 * 1024 * 1024)
    assert plan.to_create == 4
