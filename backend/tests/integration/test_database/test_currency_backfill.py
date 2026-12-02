"""Background currency backfill: fills derived columns once, never touches price/price_text."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from datetime import date, datetime
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection
from api.models.fx import FxRate
from api.models.price_watch import PriceDailyEntry, PriceObservation, PriceWatch
from api.models.wishlist import WishlistItem
from core.currency_backfill import run_currency_backfill

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)


@asynccontextmanager
async def _factory() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as s:
        yield s


async def _watch(s: AsyncSession, wl: str, override: str | None, url: str) -> PriceWatch:
    watch = PriceWatch(
        wishlist_item_id=wl, url=url, domain="x.mitiendanube.com", selectors={},
        currency_override=override, last_price=Decimal("95000"),
    )
    s.add(watch)
    await s.flush()
    now = datetime(2026, 12, 2, 12, 0)
    s.add(PriceObservation(
        watch_id=watch.id, observed_at=now, ok=True, price_text="$95.000,00",
        price=Decimal("95000"),
    ))
    s.add(PriceDailyEntry(
        watch_id=watch.id, day=date(2026, 12, 2), status="first", price=Decimal("95000"),
    ))
    return watch


@pytest.fixture()
async def seeded() -> AsyncGenerator[dict, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with _Session() as s:
        mc = MainCategory(id=str(uuid4()), name="M", slug="m")
        s.add(mc)
        await s.flush()
        sc = SubCategory(id=str(uuid4()), main_category_id=mc.id, name="S", slug="s")
        s.add(sc)
        await s.flush()
        cat = Catalog(id=str(uuid4()), sub_category_id=sc.id, name="C")
        s.add(cat)
        await s.flush()
        item = CatalogItem(id=str(uuid4()), catalog_id=cat.id, title="Zelda")
        col = Collection(id=str(uuid4()), name="C", collection_type="mixed")
        s.add_all([item, col])
        await s.flush()
        wl = WishlistItem(id=str(uuid4()), collection_id=col.id, catalog_item_id=item.id)
        s.add_all([wl, FxRate(rate_date=date(2026, 12, 1), rate_type="blue", buy=1000, sell=1000)])
        await s.flush()
        plain = await _watch(s, wl.id, None, "https://a.mitiendanube.com/1")
        forced = await _watch(s, wl.id, "CLP", "https://a.mitiendanube.com/2")
        await s.commit()
        yield {"plain": plain.id, "forced": forced.id}
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


async def _obs(watch_id: str) -> PriceObservation:
    async with _Session() as s:
        return (
            await s.execute(select(PriceObservation).where(PriceObservation.watch_id == watch_id))
        ).scalar_one()


async def test_backfill_resolves_ambiguous_dollar_and_converts(seeded) -> None:
    totals = await run_currency_backfill(_factory)
    assert totals["watches"] == 1 and totals["observations"] == 1 and totals["daily"] == 1
    obs = await _obs(seeded["plain"])
    assert (obs.currency, obs.currency_source) == ("ARS", "assumed")
    assert obs.price_usd == Decimal("95.00") and obs.price == Decimal("95000.00")
    assert obs.price_text == "$95.000,00"
    async with _Session() as s:
        day = (
            await s.execute(select(PriceDailyEntry).where(PriceDailyEntry.watch_id == seeded["plain"]))
        ).scalar_one()
    assert day.currency == "ARS" and day.price_usd == Decimal("95.00")
    async with _Session() as s:
        watch = await s.get(PriceWatch, seeded["plain"])
    assert watch is not None and watch.last_currency == "ARS"  # shown on the watch card


async def test_backfill_is_idempotent_and_skips_watches_with_override(seeded) -> None:
    await run_currency_backfill(_factory)
    again = await run_currency_backfill(_factory)
    assert again == {"watches": 0, "observations": 0, "daily": 0}
    assert (await _obs(seeded["forced"])).currency is None  # user override is never guessed over
