"""Variant grouping: backfill, grouped search/facets/pagination, regional variants."""

from __future__ import annotations

from collections.abc import AsyncGenerator

import pytest
from sqlalchemy import select, text, update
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
from core.variant_backfill import backfill_variant_keys
from tests.catalog_v2 import envelope

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)


def _item(ext: str, title: str, region: str, language: str | None = None,
          variation: str | None = None) -> dict:
    return {"external_id": ext, "title": title, "region": region, "language": language,
            "variation": variation, "custom_fields": {"platform": "Game Boy"}}


ITEMS = [
    _item("1", "Tetris", "NA"), _item("2", "Tetris", "PAL", "En,Fr"), _item("3", "Tetris", "JP"),
    _item("4", "Tetris", "NA", variation="Rev 1"),
    _item("5", "Zelda", "NA"), _item("6", "Zelda", "JP", "Ja"),
    _item("7", "Solo Game", "PAL"),
]


@pytest.fixture()
async def db() -> AsyncGenerator[AsyncSession, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    invalidate_cache()
    async with _Session() as s:
        await CatalogImportService(s).execute(envelope(items=ITEMS), is_official=True)
        yield s
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


def _svc(db: AsyncSession) -> CatalogSearchService:
    return CatalogSearchService(db, "/tmp/unused")


async def test_import_assigns_variant_keys_grouping_regions(db: AsyncSession) -> None:
    rows = (await db.execute(select(CatalogItem.title, CatalogItem.variant_key))).all()
    assert all(r.variant_key for r in rows)
    assert len({r.variant_key for r in rows}) == 4  # Tetris, Tetris Rev 1, Zelda, Solo


async def test_ungrouped_search_returns_every_variant(db: AsyncSession) -> None:
    data = await _svc(db).search(SearchParams(limit=50))
    assert data["total"] == 7


async def test_grouped_search_returns_one_per_group_with_variants(db: AsyncSession) -> None:
    data = await _svc(db).search(SearchParams(group_variants=True, limit=50))
    assert data["total"] == 4 and len(data["items"]) == 4
    tetris = next(i for i in data["items"] if i["title"] == "Tetris" and not i["variation"])
    assert tetris["variant_count"] == 3 and tetris["region"] == "NA"
    assert {v["region"] for v in tetris["variants"]} == {"NA", "PAL", "JP"}


async def test_representative_follows_preferred_region_and_language(db: AsyncSession) -> None:
    by_region = await _svc(db).search(
        SearchParams(group_variants=True, prefer_region="jp", q="tetris", limit=50))
    assert [i["region"] for i in by_region["items"] if not i["variation"]] == ["JP"]
    by_lang = await _svc(db).search(
        SearchParams(group_variants=True, prefer_language="Fr", q="tetris", limit=50))
    assert [i["region"] for i in by_lang["items"] if not i["variation"]] == ["PAL"]


async def test_region_filter_keeps_group_and_highlights_that_variant(db: AsyncSession) -> None:
    p = SearchParams(group_variants=True, filters={"region": ["JP"]}, limit=50)
    data = await _svc(db).search(p)
    assert data["total"] == 2
    assert {i["region"] for i in data["items"]} == {"JP"}
    assert all(i["variant_count"] >= 2 for i in data["items"])


async def test_grouped_facet_counts_groups_not_items(db: AsyncSession) -> None:
    grouped = await _svc(db).search(SearchParams(group_variants=True, facets=("region",)))
    flat = await _svc(db).search(SearchParams(facets=("region",)))
    count = lambda d: {f["value"]: f["count"] for f in d["facets"]["region"]}  # noqa: E731
    assert count(flat)["NA"] == 3 and count(grouped)["NA"] == 3
    assert count(flat)["JP"] == 2 and count(grouped)["JP"] == 2
    assert count(grouped)["PAL"] == 2


async def test_pagination_has_no_duplicate_groups(db: AsyncSession) -> None:
    ids: list[str] = []
    for skip in (0, 2):
        page = await _svc(db).search(SearchParams(group_variants=True, skip=skip, limit=2))
        ids += [i["variant_key"] for i in page["items"]]
    assert len(ids) == len(set(ids)) == 4


async def test_relevance_sort_does_not_duplicate(db: AsyncSession) -> None:
    data = await _svc(db).search(SearchParams(q="tetris", group_variants=True, sort="relevance"))
    assert data["total"] == 2 and len(data["items"]) == 2


async def test_regional_variants_lists_siblings_and_differing_fields(db: AsyncSession) -> None:
    item = (await db.execute(
        select(CatalogItem).where(CatalogItem.title == "Zelda", CatalogItem.region == "NA")
    )).scalar_one()
    out = await _svc(db).regional_variants(item.id)
    assert {v["region"] for v in out["variants"]} == {"NA", "JP"}
    assert "region" in out["differing_fields"] and "language" in out["differing_fields"]
    assert [v["is_current"] for v in out["variants"]].count(True) == 1


async def test_backfill_is_idempotent_and_only_fills_missing(db: AsyncSession) -> None:
    await db.execute(update(CatalogItem).values(variant_key=None))
    await db.commit()
    async with _engine.begin() as conn:
        first = await conn.run_sync(lambda c: backfill_variant_keys(c, batch_size=2))
        second = await conn.run_sync(lambda c: backfill_variant_keys(c, batch_size=2))
    assert first == 7 and second == 0
    keys = (await db.execute(text("SELECT COUNT(DISTINCT variant_key) FROM catalog_items"))).scalar_one()
    assert keys == 4


async def test_editing_title_recomputes_key(db: AsyncSession) -> None:
    item = (await db.execute(select(CatalogItem).where(CatalogItem.title == "Solo Game"))).scalar_one()
    old = item.variant_key
    item.title = "Solo Game 2"
    await db.commit()
    assert item.variant_key != old
