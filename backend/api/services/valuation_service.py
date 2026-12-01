"""Value of owned copies, shared by the collection search and the dashboard.

The value of a copy in USD is, in order:

1. the latest PriceCharting price for the state of its parts (sealed -> new,
   CIB -> cib, loose -> loose, ...), read from ``catalog_price_history``;
2. the latest price observed by any watch of the same catalog item;
3. what was paid.

Everything is preloaded in a handful of queries so a page of results costs the
same as a single item.
"""

from __future__ import annotations

from bisect import bisect_right
from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.collection import CollectionItem
from api.models.fx import FxManualRate, FxRate
from api.models.price_history import CatalogPriceHistory
from api.models.price_watch import PriceObservation, PriceWatch
from api.models.wishlist import WishlistItem
from api.services.fx_service import FxService
from api.services.pricecharting_service import SOURCE_LABEL

#: PriceCharting conditions to try, per parts summary code (first hit wins).
CONDITION_CHAIN: dict[str, tuple[str, ...]] = {
    "sealed": ("new", "cib", "loose"),
    "cib": ("cib", "loose"),
    "complete_no_manual": ("loose", "cib"),
    "box_only": ("box_only", "loose"),
    "manual_only": ("manual_only", "loose"),
    "loose": ("loose",),
}
DEFAULT_CHAIN = ("loose", "cib")
_CHUNK = 400


def _chunks(values: list[str], size: int = _CHUNK):
    for i in range(0, len(values), size):
        yield values[i : i + size]


def condition_chain(item: CollectionItem) -> tuple[str, ...]:
    code = (item.parts_summary or {}).get("code") if item.parts_summary else None
    chain = CONDITION_CHAIN.get(code or "", DEFAULT_CHAIN)
    if item.is_graded:
        return ("graded", *chain)
    return chain


def as_date(value: Any) -> date | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def acquired_on(item: CollectionItem) -> date | None:
    return as_date(item.acquisition_date) or as_date(item.purchase_date) or as_date(item.created_at)


@dataclass
class ItemValue:
    usd: float | None
    source: str  # "pricecharting" | "imported" | "observed" | "paid" | "none"


class Valuation:
    def __init__(
        self,
        rates: list[tuple[date, float]],
        pc: dict[tuple[str, str], list[tuple[date, float]]],
        observed: dict[str, list[tuple[date, float]]],
        cross: dict[str, list[tuple[date, float]]] | None = None,
        imported: dict[tuple[str, str], list[tuple[date, float]]] | None = None,
    ) -> None:
        # Manual rates: units of each currency per 1 USD, oldest first.
        self._cross = {
            k: ([d for d, _ in v], [x for _, x in v]) for k, v in (cross or {}).items()
        }
        if not rates and "ARS" in self._cross:  # no provider data: use the manual USD/ARS
            rates = list(zip(*self._cross["ARS"], strict=True))
        # Locally imported / manual prices of a catalog item, already in USD.
        self._imported = {
            k: ([d for d, _ in v], [x for _, x in v]) for k, v in (imported or {}).items()
        }
        self._rate_days = [d for d, _ in rates]
        self._rate_vals = [v for _, v in rates]
        self._pc = {k: ([d for d, _ in v], [x for _, x in v]) for k, v in pc.items()}
        self._observed = {k: ([d for d, _ in v], [x for _, x in v]) for k, v in observed.items()}
        self._paid_cache: dict[str, float | None] = {}

    # -- loading -----------------------------------------------------------

    @classmethod
    async def load(
        cls, db: AsyncSession, items: list[CollectionItem], history_days: int | None = None
    ) -> Valuation:
        fx = FxService(db)
        cfg = await fx.get_settings()
        col = FxRate.sell if cfg["side"] == "sell" else FxRate.buy
        rows = (
            await db.execute(
                select(FxRate.rate_date, col)
                .where(FxRate.rate_type == cfg["rate_type"], col.is_not(None))
                .order_by(FxRate.rate_date)
            )
        ).all()
        rates = [(d, float(v)) for d, v in rows]
        cross = await cls._load_cross(db)
        ids = sorted({i.catalog_item_id for i in items})
        pc: dict[tuple[str, str], list[tuple[date, float]]] = defaultdict(list)
        observed: dict[str, list[tuple[date, float]]] = defaultdict(list)
        since = datetime.now(UTC).replace(tzinfo=None) - timedelta(days=history_days or 365 * 3)
        for chunk in _chunks(ids):
            for cid, cond, day, price in (
                await db.execute(
                    select(
                        CatalogPriceHistory.catalog_item_id,
                        CatalogPriceHistory.condition,
                        CatalogPriceHistory.price_date,
                        CatalogPriceHistory.price,
                    )
                    .where(
                        CatalogPriceHistory.catalog_item_id.in_(chunk),
                        CatalogPriceHistory.source == SOURCE_LABEL,
                        CatalogPriceHistory.currency == "USD",
                    )
                    .order_by(CatalogPriceHistory.price_date)
                )
            ).all():
                pc[(cid, cond)].append((day, float(price)))
            for cid, at, usd in (
                await db.execute(
                    select(
                        WishlistItem.catalog_item_id,
                        PriceObservation.observed_at,
                        PriceObservation.price_usd,
                    )
                    .join(PriceWatch, PriceWatch.wishlist_item_id == WishlistItem.id)
                    .join(PriceObservation, PriceObservation.watch_id == PriceWatch.id)
                    .where(
                        WishlistItem.catalog_item_id.in_(chunk),
                        PriceObservation.ok.is_(True),
                        PriceObservation.price_usd.is_not(None),
                        PriceObservation.observed_at >= since,
                    )
                    .order_by(PriceObservation.observed_at)
                )
            ).all():
                observed[cid].append((at.date(), float(usd)))
        imported = await cls._load_imported(db, ids, cross)
        return cls(rates, dict(pc), dict(observed), cross, imported)

    @staticmethod
    async def _load_cross(db: AsyncSession) -> dict[str, list[tuple[date, float]]]:
        """Manual rates against USD as units of currency per 1 USD."""
        out: dict[str, list[tuple[date, float]]] = defaultdict(list)
        rows = (
            await db.execute(
                select(
                    FxManualRate.rate_date, FxManualRate.base,
                    FxManualRate.quote, FxManualRate.rate,
                )
                .order_by(FxManualRate.rate_date)
            )
        ).all()
        for day, base, quote, rate in rows:
            if float(rate) <= 0:
                continue
            if base == "USD":
                out[quote].append((day, float(rate)))
            elif quote == "USD":
                out[base].append((day, 1.0 / float(rate)))
        return dict(out)

    @staticmethod
    async def _load_imported(
        db: AsyncSession, ids: list[str], cross: dict[str, list[tuple[date, float]]]
    ) -> dict[tuple[str, str], list[tuple[date, float]]]:
        """Prices from files/manual entry (any source but PriceCharting), converted to USD."""
        probe = Valuation([], {}, {}, cross)
        out: dict[tuple[str, str], list[tuple[date, float]]] = defaultdict(list)
        for chunk in _chunks(ids):
            for cid, cond, day, price, cur in (
                await db.execute(
                    select(
                        CatalogPriceHistory.catalog_item_id,
                        CatalogPriceHistory.condition,
                        CatalogPriceHistory.price_date,
                        CatalogPriceHistory.price,
                        CatalogPriceHistory.currency,
                    )
                    .where(
                        CatalogPriceHistory.catalog_item_id.in_(chunk),
                        or_(
                            CatalogPriceHistory.source.is_(None),
                            CatalogPriceHistory.source != SOURCE_LABEL,
                        ),
                    )
                    .order_by(CatalogPriceHistory.price_date)
                )
            ).all():
                usd = probe.to_usd(price, cur, day)
                if usd is not None:
                    out[(cid, cond)].append((day, usd))
        return dict(out)

    # -- FX ----------------------------------------------------------------

    def rate(self, day: date | None) -> float | None:
        """ARS per USD on ``day`` (closest earlier day, else the first later one)."""
        if not self._rate_days:
            return None
        if day is None:
            return self._rate_vals[-1]
        pos = bisect_right(self._rate_days, day) - 1
        return self._rate_vals[max(pos, 0)]

    def ars(self, usd: float | None, day: date | None = None) -> float | None:
        rate = self.rate(day)
        return None if usd is None or rate is None else usd * rate

    def to_usd(
        self, amount: Decimal | float | None, currency: str, day: date | None
    ) -> float | None:
        if amount is None:
            return None
        value = float(amount)
        currency = (currency or "USD").upper()
        if currency == "USD":
            return value
        if currency == "ARS":
            rate = self.rate(day)
            return value / rate if rate else None
        series = self._cross.get(currency)
        if not series or not series[0]:
            return None
        if day is None:
            per_usd = series[1][-1]
        else:
            per_usd = series[1][max(bisect_right(series[0], day) - 1, 0)]
        return value / per_usd if per_usd else None

    # -- item values ---------------------------------------------------------

    def paid_usd(self, item: CollectionItem) -> float | None:
        if item.id not in self._paid_cache:
            day = as_date(item.purchase_date) or acquired_on(item)
            self._paid_cache[item.id] = self.to_usd(
                item.purchase_price, item.purchase_currency, day
            )
        return self._paid_cache[item.id]

    def value(self, item: CollectionItem, on: date | None = None) -> ItemValue:
        """Estimated USD value of a copy (as of ``on`` when given)."""
        for key in condition_chain(item):
            series = self._pc.get((item.catalog_item_id, key))
            got = self._latest(series, on)
            if got is not None:
                return ItemValue(got, "pricecharting")
        for key in (item.condition, *condition_chain(item)):
            got = self._latest(self._imported.get((item.catalog_item_id, key)), on)
            if got is not None:
                return ItemValue(got, "imported")
        got = self._latest(self._observed.get(item.catalog_item_id), on)
        if got is not None:
            return ItemValue(got, "observed")
        paid = self.paid_usd(item)
        if paid is not None and (on is None or (acquired_on(item) or on) <= on):
            return ItemValue(paid, "paid")
        return ItemValue(None, "none")

    @staticmethod
    def _latest(series: tuple[list[date], list[float]] | None, on: date | None) -> float | None:
        if not series or not series[0]:
            return None
        if on is None:
            return series[1][-1]
        pos = bisect_right(series[0], on) - 1
        return series[1][pos] if pos >= 0 else None

    def value_series(
        self, item: CollectionItem, days: int, today: date
    ) -> list[tuple[date, float]]:
        """PriceCharting (else observed) points of the item, oldest first, USD."""
        for key in condition_chain(item):
            got = self._pc.get((item.catalog_item_id, key))
            if got:
                pairs = list(zip(*got, strict=True))
                return [(d, v) for d, v in pairs if d >= today - timedelta(days=days)] or pairs[-1:]
        got = self._observed.get(item.catalog_item_id)
        pairs = list(zip(*got, strict=True)) if got else []
        return [(d, v) for d, v in pairs if d >= today - timedelta(days=days)]
