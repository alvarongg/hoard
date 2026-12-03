"""Lowest sighted price of each wishlist item (card / list view), computed in batch.

A "sighting" is the latest reading of a shop watch (PriceCharting's own watch is a
reference, not a sighting). Prices are compared in USD with the app's FxService, which
only uses stored and manual rates (never the internet, so OFFLINE_MODE is respected).
When no rate exists the original price is kept and nothing is invented. An item with no
shop sighting but a PriceCharting price gets ``pricecharting_reference`` instead.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.price_history import CatalogPriceHistory
from api.models.price_watch import PriceObservation, PriceWatch
from api.models.wishlist import WishlistItem
from api.services.currency_resolution import ASSUMED_SOURCES
from api.services.fx_service import FxService
from api.services.price_comparison import (
    PRICE_USD,
    WatchComparisonService,
    compare_prices,
    price_charting_key,
)
from api.services.pricecharting_service import SOURCE_LABEL
from api.services.wishlist_offers import OUT_OF_STOCK

# Which PriceCharting price to show when it is the only reference (most informative first).
REFERENCE_KEY_ORDER = ("cib", "loose", "new", "graded", "box_only", "manual_only")


def _today() -> date:
    return datetime.now(UTC).date()


def _sort_key(entry: dict[str, Any]) -> tuple[int, int, float, float]:
    usd = entry["price_usd"]
    return (
        int(entry["stock"] == OUT_OF_STOCK),
        int(usd is None),
        usd if usd is not None else 0.0,
        entry["price"],
    )


class LowestSightingDecorator:
    def __init__(self, db: AsyncSession) -> None:
        self._db = db
        self._fx = FxService(db)
        self._rates: dict[tuple[str, date], Any] = {}

    async def _to_usd(self, price: float, currency: str | None, day: date) -> float | None:
        if not currency:
            return None
        if currency.upper() == PRICE_USD:
            return price
        cache_key = (currency.upper(), day)
        if cache_key not in self._rates:
            self._rates[cache_key] = await self._fx.rate_between(currency, PRICE_USD, day)
        rate = self._rates[cache_key]
        return round(price * float(rate), 2) if rate is not None else None

    async def _watches(self, item_ids: list[str]) -> dict[str, list[tuple[PriceWatch, str | None]]]:
        """Enabled shop watches with a reading, plus how the reading's currency was decided."""
        latest = (
            select(PriceObservation.watch_id, func.max(PriceObservation.observed_at).label("at"))
            .where(PriceObservation.ok.is_(True), PriceObservation.price.is_not(None))
            .group_by(PriceObservation.watch_id)
            .subquery()
        )
        rows = await self._db.execute(
            select(PriceWatch, PriceObservation.currency_source)
            .outerjoin(latest, latest.c.watch_id == PriceWatch.id)
            .outerjoin(
                PriceObservation,
                (PriceObservation.watch_id == latest.c.watch_id)
                & (PriceObservation.observed_at == latest.c.at),
            )
            .where(
                PriceWatch.wishlist_item_id.in_(item_ids),
                PriceWatch.enabled.is_(True),
                PriceWatch.source.is_(None),
                PriceWatch.last_price.is_not(None),
                PriceWatch.last_status == "ok",
            )
        )
        grouped: dict[str, list[tuple[PriceWatch, str | None]]] = defaultdict(list)
        for watch, source in rows.all():
            grouped[str(watch.wishlist_item_id)].append((watch, source))
        return grouped

    async def _references(self, catalog_ids: list[str]) -> dict[str, dict[str, Any]]:
        """Newest PriceCharting row per (catalog item, condition key)."""
        rows = await self._db.execute(
            select(CatalogPriceHistory)
            .where(
                CatalogPriceHistory.catalog_item_id.in_(catalog_ids),
                CatalogPriceHistory.source == SOURCE_LABEL,
            )
            .order_by(CatalogPriceHistory.price_date.desc())
        )
        refs: dict[str, dict[str, Any]] = defaultdict(dict)
        for row in rows.scalars():
            refs[str(row.catalog_item_id)].setdefault(row.condition, row)
        return refs

    async def _entry(
        self, watch: PriceWatch, source: str | None, refs: dict[str, Any], tolerance: float
    ) -> dict[str, Any]:
        read_at = watch.last_checked_at
        day = read_at.date() if read_at else _today()
        price = float(watch.last_price)
        usd = await self._to_usd(price, watch.last_currency, day)
        entry: dict[str, Any] = {
            "price": price, "currency": watch.last_currency, "price_usd": usd,
            "currency_assumed": source in ASSUMED_SOURCES,
            "condition": watch.item_condition, "completeness": watch.item_completeness,
            "stock": watch.last_stock_status, "stock_quantity": watch.last_stock_quantity,
            "watch_id": watch.id, "store": watch.label or watch.domain, "domain": watch.domain,
            "url": watch.url, "read_at": read_at, "comparison": None,
        }
        ref = refs.get(price_charting_key(watch.item_condition, watch.item_completeness) or "")
        if ref is not None and usd is not None:
            cmp = compare_prices(usd, float(ref.price), tolerance)
            entry["comparison"] = {"pct": cmp["pct"], "verdict": cmp["verdict"]}
        return entry

    @staticmethod
    def _reference_of(refs: dict[str, Any]) -> dict[str, Any] | None:
        for key in REFERENCE_KEY_ORDER:
            row = refs.get(key)
            if row is not None:
                return {
                    "price": float(row.price), "currency": row.currency or PRICE_USD,
                    "condition": key, "read_at": row.price_date, "url": row.source_url,
                }
        return None

    async def decorate(self, items: list[WishlistItem]) -> None:
        for item in items:
            item.lowest_sighting = None  # type: ignore[attr-defined]
            item.pricecharting_reference = None  # type: ignore[attr-defined]
        if not items:
            return
        ids = [str(i.id) for i in items]
        watches = await self._watches(ids)
        refs = await self._references(list({str(i.catalog_item_id) for i in items}))
        tolerance = await WatchComparisonService(self._db).get_tolerance()
        for item in items:
            item_refs = refs.get(str(item.catalog_item_id), {})
            entries = [
                await self._entry(w, src, item_refs, tolerance)
                for w, src in watches.get(str(item.id), [])
            ]
            if entries:
                item.lowest_sighting = min(entries, key=_sort_key)  # type: ignore[attr-defined]
            else:
                item.pricecharting_reference = self._reference_of(item_refs)  # type: ignore[attr-defined]


async def decorate_lowest_sightings(db: AsyncSession, items: list[WishlistItem]) -> None:
    """Attach ``lowest_sighting`` / ``pricecharting_reference`` to every item (3 queries)."""
    await LowestSightingDecorator(db).decorate(items)
