"""Background variant_key backfill: non-blocking startup, per-batch commits, fallback."""

from __future__ import annotations

from collections.abc import AsyncGenerator

import pytest
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.models.base import Base
from api.models.catalog import CatalogItem
from api.services.catalog_import_service import CatalogImportService
from api.services.catalog_search_service import (
    CatalogSearchService,
    SearchParams,
    invalidate_cache,
)
from core.bootstrap import ensure_schema
from core.variant_backfill import run_variant_backfill, start_background_backfill
from tests.catalog_v2 import envelope

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)

ITEMS = [
    {"external_id": str(i), "title": "Tetris", "region": region,
     "custom_fields": {"platform": "Game Boy"}}
    for i, region in enumerate(("NA", "PAL", "JP"), start=1)
] + [{"external_id": "9", "title": "Solo", "region": "NA",
      "custom_fields": {"platform": "Game Boy"}}]


@pytest.fixture()
async def db() -> AsyncGenerator[AsyncSession, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    invalidate_cache()
    async with _Session() as s:
        await CatalogImportService(s).execute(envelope(items=ITEMS), is_official=True)
        await s.execute(update(CatalogItem).values(variant_key=None))
        await s.commit()
        yield s
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


async def _missing(db: AsyncSession) -> int:
    stmt = select(func.count()).where(CatalogItem.variant_key.is_(None))
    return (await db.execute(stmt)).scalar_one()


async def test_ensure_schema_does_not_backfill_variant_keys(db: AsyncSession) -> None:
    await ensure_schema(_engine)
    assert await _missing(db) == 4


async def test_grouped_search_without_keys_falls_back_to_one_group_per_item(
    db: AsyncSession,
) -> None:
    data = await CatalogSearchService(db, "/tmp/unused").search(
        SearchParams(group_variants=True)
    )
    assert data["total"] == 4


async def test_run_variant_backfill_fills_in_batches_and_is_idempotent(db: AsyncSession) -> None:
    assert await run_variant_backfill(_engine, batch_size=1) == 4
    assert await run_variant_backfill(_engine, batch_size=1) == 0
    assert await _missing(db) == 0
    invalidate_cache()
    data = await CatalogSearchService(db, "/tmp/unused").search(
        SearchParams(group_variants=True)
    )
    assert data["total"] == 2


async def test_start_background_backfill_returns_task_that_completes(db: AsyncSession) -> None:
    task = start_background_backfill(_engine)
    await task
    assert await _missing(db) == 0
