"""One price entry per watch and day, even when the price does not change.

A day is a calendar day in ``PRICE_TIMEZONE`` (not UTC). Days without a successful
reading are stored as ``no_reading`` with no price: prices are never invented.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta, timezone, tzinfo
from decimal import Decimal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.price_watch import PriceDailyEntry, PriceObservation, PriceWatch
from core.config import get_settings

STATUS_FIRST = "first"
STATUS_CHANGED = "changed"
STATUS_UNCHANGED = "unchanged"
STATUS_NO_READING = "no_reading"
STATUS_ERROR = "error"
READ_STATUSES = {STATUS_FIRST, STATUS_CHANGED, STATUS_UNCHANGED}
MAX_BACKFILL_DAYS = 3650
FALLBACK_OFFSET_HOURS = -3  # used only when the tz database is missing


def _zone() -> tzinfo:
    name = get_settings().PRICE_TIMEZONE
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        return timezone(timedelta(hours=FALLBACK_OFFSET_HOURS))


def local_day(moment: datetime) -> date:
    """Calendar day of a naive-UTC timestamp in the configured timezone."""
    return moment.replace(tzinfo=UTC).astimezone(_zone()).date()


def _same_prices(row: PriceDailyEntry, price: Decimal | None, extra: dict | None) -> bool:
    return row.price == price and (row.extra_prices or None) == (extra or None)


class PriceDailyService:
    def __init__(self, session: AsyncSession) -> None:
        self._s = session

    async def _row(self, watch_id: str, day: date) -> PriceDailyEntry | None:
        return (
            await self._s.execute(
                select(PriceDailyEntry).where(
                    PriceDailyEntry.watch_id == watch_id, PriceDailyEntry.day == day
                )
            )
        ).scalar_one_or_none()

    async def _previous_read(self, watch_id: str, day: date) -> PriceDailyEntry | None:
        return (
            await self._s.execute(
                select(PriceDailyEntry)
                .where(
                    PriceDailyEntry.watch_id == watch_id,
                    PriceDailyEntry.day < day,
                    PriceDailyEntry.status.in_(READ_STATUSES),
                )
                .order_by(PriceDailyEntry.day.desc())
                .limit(1)
            )
        ).scalar_one_or_none()

    async def record(self, watch: PriceWatch, obs: PriceObservation) -> PriceDailyEntry:
        """Upsert today's entry from an observation (idempotent per day)."""
        day = local_day(obs.observed_at)
        await self.backfill(watch.id, day - timedelta(days=1))
        row = await self._row(watch.id, day)
        if row is None:
            row = PriceDailyEntry(watch_id=watch.id, day=day, status=STATUS_NO_READING)
            self._s.add(row)
        has_price = obs.ok and (obs.price is not None or bool(obs.extra_prices))
        if has_price:
            previous = await self._previous_read(watch.id, day)
            if previous is not None and previous.currency != obs.currency:
                previous = None  # a different currency starts a new series
            if previous is None:
                row.status = STATUS_FIRST
            elif _same_prices(previous, obs.price, obs.extra_prices):
                row.status = STATUS_UNCHANGED
            else:
                row.status = STATUS_CHANGED
            row.price, row.currency = obs.price, obs.currency
            row.price_usd, row.price_ars = obs.price_usd, obs.price_ars
            row.in_stock, row.extra_prices = obs.in_stock, obs.extra_prices
            row.stock_status, row.stock_quantity = obs.stock_status, obs.stock_quantity
            row.reads_count = (row.reads_count or 0) + 1
            row.last_read_at, row.error = obs.observed_at, None
        elif row.status not in READ_STATUSES:
            row.status = STATUS_ERROR if not obs.ok else STATUS_NO_READING
            row.error = obs.error
        await self._s.flush()
        return row

    async def _first_day(self, watch_id: str) -> date | None:
        first = (
            await self._s.execute(
                select(PriceDailyEntry.day)
                .where(PriceDailyEntry.watch_id == watch_id)
                .order_by(PriceDailyEntry.day)
                .limit(1)
            )
        ).scalar_one_or_none()
        if first is not None:
            return first
        seen = (
            await self._s.execute(
                select(PriceObservation.observed_at)
                .where(PriceObservation.watch_id == watch_id)
                .order_by(PriceObservation.observed_at)
                .limit(1)
            )
        ).scalar_one_or_none()
        return local_day(seen) if seen else None

    async def backfill(self, watch_id: str, until: date) -> int:
        """Insert ``no_reading`` rows for days without an entry up to ``until``."""
        first = await self._first_day(watch_id)
        if first is None or until < first:
            return 0
        first = max(first, until - timedelta(days=MAX_BACKFILL_DAYS))
        have = set(
            (
                await self._s.execute(
                    select(PriceDailyEntry.day).where(
                        PriceDailyEntry.watch_id == watch_id,
                        PriceDailyEntry.day >= first,
                        PriceDailyEntry.day <= until,
                    )
                )
            ).scalars()
        )
        added = 0
        day = first
        while day <= until:
            if day not in have:
                self._s.add(PriceDailyEntry(watch_id=watch_id, day=day, status=STATUS_NO_READING))
                added += 1
            day += timedelta(days=1)
        if added:
            await self._s.flush()
        return added

    async def seed_from_observations(self, watch_id: str) -> None:
        """Build entries for history that predates the daily table (no entries yet)."""
        if await self._first_day_entry(watch_id) is not None:
            return
        observations = (
            await self._s.execute(
                select(PriceObservation)
                .where(PriceObservation.watch_id == watch_id)
                .order_by(PriceObservation.observed_at)
            )
        ).scalars()
        watch = await self._s.get(PriceWatch, watch_id)
        for obs in observations:
            if watch is not None:
                await self.record(watch, obs)

    async def _first_day_entry(self, watch_id: str) -> date | None:
        return (
            await self._s.execute(
                select(PriceDailyEntry.day).where(PriceDailyEntry.watch_id == watch_id).limit(1)
            )
        ).scalar_one_or_none()

    async def list(self, watch_id: str, days: int = 365) -> list[PriceDailyEntry]:
        await self.seed_from_observations(watch_id)
        today = local_day(datetime.now(UTC).replace(tzinfo=None))
        await self.backfill(watch_id, today - timedelta(days=1))
        await self._s.commit()
        since = today - timedelta(days=days)
        rows = await self._s.execute(
            select(PriceDailyEntry)
            .where(PriceDailyEntry.watch_id == watch_id, PriceDailyEntry.day >= since)
            .order_by(PriceDailyEntry.day)
        )
        return list(rows.scalars())
