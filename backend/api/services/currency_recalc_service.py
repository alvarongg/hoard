"""(Re)derive currency and FX columns of stored price readings.

``price`` and ``price_text`` are never touched: only ``currency``, ``currency_source``,
``price_usd``, ``price_ars``, ``fx_rate`` and ``fx_type`` (observations) and
``currency``, ``price_usd``, ``price_ars`` (daily entries). Safe to run any number
of times (idempotent). Runs per batch so transactions stay short.
"""

from __future__ import annotations

import logging
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.price_watch import PriceDailyEntry, PriceObservation, PriceWatch
from api.services.currency_resolution import (
    ASSUMED_SOURCES,
    ResolvedCurrency,
    resolve_currency,
)
from api.services.fx_service import FxService
from api.services.price_daily_service import local_day

BATCH_SIZE = 200
MODE_MISSING = "missing"  # only readings whose currency was never resolved
MODE_ASSUMED = "assumed"  # missing + readings that were a guess (setting/assumed)
MODE_ALL = "all"  # every reading (override / hint / format changed)
_log = logging.getLogger(__name__)


def _money(value: float | None) -> Decimal | None:
    return None if value is None else Decimal(str(round(value, 2)))


class FxContext:
    """FX settings and the converter, loaded once per run."""

    def __init__(self, fx: FxService, settings: dict[str, str]) -> None:
        self.fx, self.settings = fx, settings

    @classmethod
    async def load(cls, session: AsyncSession) -> FxContext:
        fx = FxService(session)
        return cls(fx, await fx.get_settings())

    def resolve(
        self, text: str | None, watch: PriceWatch, *, structured: str | None = None
    ) -> ResolvedCurrency:
        is_pc = watch.source == "pricecharting"
        return resolve_currency(
            text,
            override=None if is_pc else watch.currency_override,
            structured_currency=structured,
            hint="USD" if is_pc else watch.currency_hint,
            configured_dollar=self.settings.get("dollar_sign_currency") or None,
            base_currency=self.settings.get("base_currency"),
            domain=watch.domain,
        )

    async def convert(self, amount: Decimal, currency: str, day: Any) -> dict[str, Any]:
        return await self.fx.convert(
            amount, currency, day, self.settings["rate_type"], self.settings["side"]
        )


async def fill_observation_fx(ctx: FxContext, obs: PriceObservation) -> None:
    """Set the USD/ARS/rate columns of ``obs`` from its price and resolved currency."""
    obs.price_usd = obs.price_ars = obs.fx_rate = obs.fx_type = None
    if obs.price is None or not obs.currency:
        return
    conv = await ctx.convert(obs.price, obs.currency, obs.observed_at.date())
    obs.price_usd, obs.price_ars = _money(conv["usd"]), _money(conv["ars"])
    obs.fx_rate = None if conv["rate"] is None else Decimal(str(conv["rate"]))
    obs.fx_type = ctx.settings["rate_type"]


def _wanted(obs: PriceObservation, watch: PriceWatch, mode: str) -> bool:
    if obs.price is None or not obs.ok:
        return False
    if mode == MODE_ALL:
        return True
    if watch.currency_override:
        return False
    if obs.currency is None:
        return True
    return mode == MODE_ASSUMED and obs.currency_source in ASSUMED_SOURCES


class CurrencyRecalcService:
    def __init__(self, session: AsyncSession) -> None:
        self._s = session

    async def watch_ids_needing_currency(self) -> list[str]:
        """Watches with at least one read price whose currency was never resolved."""
        rows = await self._s.execute(
            select(PriceObservation.watch_id)
            .join(PriceWatch, PriceWatch.id == PriceObservation.watch_id)
            .where(
                PriceWatch.currency_override.is_(None),
                PriceObservation.ok.is_(True),
                PriceObservation.price.is_not(None),
                PriceObservation.currency.is_(None),
            )
            .distinct()
        )
        stale_last = await self._s.execute(
            select(PriceWatch.id).where(
                PriceWatch.last_price.is_not(None),
                PriceWatch.last_currency.is_(None),
                select(PriceObservation.id)
                .where(
                    PriceObservation.watch_id == PriceWatch.id,
                    PriceObservation.currency.is_not(None),
                )
                .exists(),
            )
        )
        return sorted({str(r) for r in rows.scalars()} | {str(r) for r in stale_last.scalars()})

    async def watch_ids_with_assumptions(self) -> list[str]:
        rows = await self._s.execute(
            select(PriceObservation.watch_id)
            .where(PriceObservation.currency_source.in_(ASSUMED_SOURCES))
            .distinct()
        )
        return [str(r) for r in rows.scalars()]

    async def recompute_watch(self, watch_id: str, mode: str = MODE_MISSING) -> dict[str, int]:
        """Recompute the derived columns of one watch; returns row counts."""
        watch = await self._s.get(PriceWatch, watch_id)
        if watch is None:
            return {"observations": 0, "daily": 0}
        ctx = await FxContext.load(self._s)
        changed_obs = 0
        offset = 0
        while True:
            batch = list(
                (
                    await self._s.execute(
                        select(PriceObservation)
                        .where(PriceObservation.watch_id == watch_id)
                        .order_by(PriceObservation.observed_at, PriceObservation.id)
                        .offset(offset)
                        .limit(BATCH_SIZE)
                    )
                ).scalars()
            )
            if not batch:
                break
            offset += len(batch)
            for obs in batch:
                changed_obs += await self._recompute_observation(ctx, watch, obs, mode)
            await self._s.commit()
        changed_daily = await self._recompute_daily(ctx, watch, mode)
        await self._sync_last_currency(watch)
        await self._s.commit()
        return {"observations": changed_obs, "daily": changed_daily}

    async def _sync_last_currency(self, watch: PriceWatch) -> None:
        """Keep ``watch.last_currency`` equal to the currency of its latest good reading."""
        if watch.last_price is None:
            return
        latest = (
            await self._s.execute(
                select(PriceObservation.currency)
                .where(
                    PriceObservation.watch_id == watch.id,
                    PriceObservation.ok.is_(True),
                    PriceObservation.price.is_not(None),
                )
                .order_by(PriceObservation.observed_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        if latest is not None:
            watch.last_currency = latest

    async def _recompute_observation(
        self, ctx: FxContext, watch: PriceWatch, obs: PriceObservation, mode: str
    ) -> int:
        if not _wanted(obs, watch, mode):
            return 0
        text = obs.price_text or obs.structured_price_text or obs.picked_price_text
        resolved = ctx.resolve(text, watch, structured=None)
        before = (obs.currency, obs.currency_source, obs.price_usd, obs.price_ars, obs.fx_rate)
        obs.currency, obs.currency_source = resolved.code, resolved.source
        await fill_observation_fx(ctx, obs)
        after = (obs.currency, obs.currency_source, obs.price_usd, obs.price_ars, obs.fx_rate)
        return int(before != after)

    async def _recompute_daily(self, ctx: FxContext, watch: PriceWatch, mode: str) -> int:
        """Daily entries take the currency/amounts of their day's last good reading."""
        last_by_day: dict[Any, PriceObservation] = {}
        rows = await self._s.execute(
            select(PriceObservation)
            .where(
                PriceObservation.watch_id == watch.id,
                PriceObservation.ok.is_(True),
                PriceObservation.price.is_not(None),
            )
            .order_by(PriceObservation.observed_at)
        )
        for obs in rows.scalars():
            last_by_day[local_day(obs.observed_at)] = obs
        entries = (
            await self._s.execute(
                select(PriceDailyEntry).where(
                    PriceDailyEntry.watch_id == watch.id, PriceDailyEntry.price.is_not(None)
                )
            )
        ).scalars()
        changed = 0
        for entry in entries:
            obs = last_by_day.get(entry.day)
            if obs is None or (mode != MODE_ALL and entry.currency not in (None, obs.currency)):
                continue
            before = (entry.currency, entry.price_usd, entry.price_ars)
            entry.currency, entry.price_usd, entry.price_ars = (
                obs.currency, obs.price_usd, obs.price_ars,
            )
            changed += int(before != (entry.currency, entry.price_usd, entry.price_ars))
        return changed
