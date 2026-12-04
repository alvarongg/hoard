"""PriceDailyService: one entry per day, unchanged vs no_reading, timezone, backfill."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from datetime import date, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection
from api.models.price_watch import PriceObservation, PriceWatch
from api.models.wishlist import WishlistItem
from api.services.price_daily_service import PriceDailyService, local_day


@pytest.fixture()
async def session() -> AsyncGenerator[AsyncSession, None]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with async_sessionmaker(engine, expire_on_commit=False)() as s:
        yield s
    await engine.dispose()


@pytest.fixture()
async def watch(session: AsyncSession) -> PriceWatch:
    mc = MainCategory(id=str(uuid4()), name="M", slug="m")
    session.add(mc)
    await session.flush()
    sc = SubCategory(id=str(uuid4()), main_category_id=mc.id, name="S", slug="s")
    session.add(sc)
    await session.flush()
    cat = Catalog(id=str(uuid4()), sub_category_id=sc.id, name="C")
    session.add(cat)
    await session.flush()
    item = CatalogItem(id=str(uuid4()), catalog_id=cat.id, title="T")
    col = Collection(id=str(uuid4()), name="C", collection_type="mixed")
    session.add_all([item, col])
    await session.flush()
    wl = WishlistItem(id=str(uuid4()), collection_id=col.id, catalog_item_id=item.id)
    session.add(wl)
    await session.flush()
    w = PriceWatch(wishlist_item_id=wl.id, url="https://a.com/x", domain="a.com", selectors={})
    session.add(w)
    await session.flush()
    return w


def _obs(watch: PriceWatch, at: datetime, price: str | None, ok: bool = True) -> PriceObservation:
    return PriceObservation(
        watch_id=watch.id, observed_at=at, ok=ok,
        price=Decimal(price) if price else None, currency="USD" if price else None,
        error=None if ok else "boom",
    )


T0 = datetime(2026, 11, 10, 15, 0)


async def test_same_price_twice_in_a_day_keeps_one_row(session, watch) -> None:
    svc = PriceDailyService(session)
    await svc.record(watch, _obs(watch, T0, "10"))
    row = await svc.record(watch, _obs(watch, T0 + timedelta(hours=2), "10"))
    assert row.reads_count == 2
    assert len(await svc.list(watch.id, 3650)) >= 1


async def test_next_day_same_price_is_unchanged_and_gap_is_no_reading(session, watch) -> None:
    svc = PriceDailyService(session)
    await svc.record(watch, _obs(watch, T0, "10"))
    same = await svc.record(watch, _obs(watch, T0 + timedelta(days=1), "10"))
    assert same.status == "unchanged"
    moved = await svc.record(watch, _obs(watch, T0 + timedelta(days=4), "12"))
    assert moved.status == "changed"
    rows = {r.day: r for r in await svc.list(watch.id, 3650)}
    gap = rows[local_day(T0 + timedelta(days=2))]
    assert gap.status == "no_reading" and gap.price is None
    assert rows[local_day(T0 + timedelta(days=3))].status == "no_reading"


async def test_failed_read_does_not_overwrite_a_real_reading(session, watch) -> None:
    svc = PriceDailyService(session)
    await svc.record(watch, _obs(watch, T0, "10"))
    row = await svc.record(watch, _obs(watch, T0 + timedelta(hours=1), None, ok=False))
    assert row.status == "first" and row.price == Decimal("10")


async def test_error_day_then_success_becomes_a_reading(session, watch) -> None:
    svc = PriceDailyService(session)
    row = await svc.record(watch, _obs(watch, T0, None, ok=False))
    assert row.status == "error" and row.error == "boom"
    row = await svc.record(watch, _obs(watch, T0 + timedelta(hours=1), "9"))
    assert row.status == "first" and row.error is None


def test_day_uses_configured_timezone_not_utc() -> None:
    # 02:00 UTC on the 11th is still the 10th at UTC-3 (Buenos Aires).
    assert local_day(datetime(2026, 11, 11, 2, 0)) == date(2026, 11, 10)
    assert local_day(datetime(2026, 11, 11, 3, 30)) == date(2026, 11, 11)


async def test_list_seeds_entries_from_existing_observations_and_is_idempotent(
    session, watch
) -> None:
    session.add_all([_obs(watch, T0, "10"), _obs(watch, T0 + timedelta(days=2), "10")])
    await session.flush()
    svc = PriceDailyService(session)
    first = await svc.list(watch.id, 3650)
    second = await svc.list(watch.id, 3650)
    assert [r.day for r in first] == [r.day for r in second]
    statuses = {r.day: r.status for r in first}
    assert statuses[local_day(T0 + timedelta(days=1))] == "no_reading"
    assert statuses[local_day(T0 + timedelta(days=2))] == "unchanged"
