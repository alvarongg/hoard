"""PriceCharting "precio global" for wishlisted catalog items.

The server never fetches PriceCharting (Cloudflare JS challenge). The browser
extension reads the page from the user's own browser and posts observations to
a watch with ``source = "pricecharting"``. This service owns the watch life
cycle (created when an item enters a wishlist, disabled when it leaves every
wishlist), the observation side effects (price history, item link) and the
read model for the UI card.
"""

from __future__ import annotations

import urllib.parse
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import Catalog, CatalogItem
from api.models.price_history import CatalogPriceHistory
from api.models.price_watch import PriceObservation, PriceWatch
from api.models.wishlist import WishlistItem
from api.services.catalog_search_service import invalidate_cache
from api.services.price_parse import domain_of
from core.exceptions import NotFoundError
from core.offline import is_offline

SOURCE = "pricecharting"
SITE = "pricecharting"
SOURCE_LABEL = "PriceCharting"
INTERVAL_MINUTES = 24 * 60
CONDITION_KEYS = ("loose", "cib", "new", "graded", "box_only", "manual_only")

PRESET_SELECTORS: dict[str, Any] = {
    "name": {"css": "h1#product_name"},
    "price": {"css": "#complete_price .price"},
    "extra": {
        "loose": {"css": "#used_price .price"},
        "cib": {"css": "#complete_price .price"},
        "new": {"css": "#new_price .price"},
        "graded": {"css": "#graded_price .price"},
        "box_only": {"css": "#box_only_price .price"},
        "manual_only": {"css": "#manual_only_price .price"},
    },
    "adapter": "pricecharting",
}

_VERIFY_MARK = "verificación"


def search_url(title: str, platform: str | None = None) -> str:
    q = " ".join(x for x in (title, platform) if x)
    return (
        "https://www.pricecharting.com/search-products?type=prices&q="
        + urllib.parse.quote_plus(q)
    )


def is_pricecharting_url(url: str | None) -> bool:
    d = domain_of(url or "")
    return d == "pricecharting.com" or d.endswith(".pricecharting.com")


def item_link(item: CatalogItem) -> dict | None:
    for link in item.external_links or []:
        if isinstance(link, dict) and link.get("site") == SITE and link.get("url"):
            return link
    return None


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class PriceChartingService:
    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    # -- watch life cycle ------------------------------------------------

    async def _watch_url(self, item: CatalogItem) -> str:
        link = item_link(item)
        if link and is_pricecharting_url(link["url"]):
            return link["url"]
        catalog = await self._db.get(Catalog, item.catalog_id)
        platform = (catalog.platform if catalog else None) or None
        return search_url(item.title, platform)

    async def _find_watch(self, wishlist_item_id: str) -> PriceWatch | None:
        return (
            await self._db.execute(
                select(PriceWatch).where(
                    PriceWatch.wishlist_item_id == wishlist_item_id,
                    PriceWatch.source == SOURCE,
                )
            )
        ).scalars().first()

    async def ensure_watch(self, wishlist_item: WishlistItem) -> PriceWatch:
        """Create (idempotent) or re-enable the PriceCharting watch of an entry."""
        item = await self._db.get(CatalogItem, wishlist_item.catalog_item_id)
        if item is None:
            raise NotFoundError("Catalog item not found")
        url = await self._watch_url(item)
        watch = await self._find_watch(wishlist_item.id)
        if watch is None:
            watch = PriceWatch(
                wishlist_item_id=wishlist_item.id,
                url=url,
                domain=domain_of(url),
                selectors=PRESET_SELECTORS,
                interval_minutes=INTERVAL_MINUTES,
                currency_hint="USD",
                source=SOURCE,
                enabled=True,
            )
            self._db.add(watch)
        else:
            watch.enabled = True
            watch.url = url
            watch.domain = domain_of(url)
            watch.selectors = PRESET_SELECTORS
            watch.interval_minutes = INTERVAL_MINUTES
        await self._db.flush()
        return watch

    async def sync_wishlist_item(self, wishlist_item: WishlistItem) -> None:
        """Enable the watch while the entry is wanted, disable it otherwise."""
        wanted = bool(wishlist_item.is_active) and not wishlist_item.is_acquired
        if wanted and is_offline():
            return  # global price lookups need the internet
        if wanted:
            await self.ensure_watch(wishlist_item)
            return
        watch = await self._find_watch(wishlist_item.id)
        if watch is not None:
            watch.enabled = False
        await self._db.flush()

    async def backfill(self) -> int:
        """Create watches for the wishlist entries that predate this feature."""
        if is_offline():
            return 0
        rows = (
            await self._db.execute(
                select(WishlistItem).where(
                    WishlistItem.is_active.is_(True), WishlistItem.is_acquired.is_(False)
                )
            )
        ).scalars().all()
        created = 0
        for wi in rows:
            if await self._find_watch(wi.id) is None:
                await self.ensure_watch(wi)
                created += 1
        await self._db.commit()
        return created

    # -- observation side effects ---------------------------------------

    async def after_observation(self, watch: PriceWatch, obs: PriceObservation) -> None:
        wi = await self._db.get(WishlistItem, watch.wishlist_item_id)
        if wi is None:
            return
        item = await self._db.get(CatalogItem, wi.catalog_item_id)
        if item is None:
            return
        resolved = obs.resolved_url
        if resolved and is_pricecharting_url(resolved):
            link = item_link(item)
            if link is None or link.get("url") != resolved or not link.get("verified"):
                links = [
                    dict(x) for x in (item.external_links or [])
                    if isinstance(x, dict) and x.get("site") != SITE
                ]
                links.append({"site": SITE, "url": resolved, "verified": True})
                item.external_links = links
                cf = dict(item.custom_fields or {})
                cf["edited_fields"] = sorted(
                    set(cf.get("edited_fields") or []) | {"external_links"}
                )
                item.custom_fields = cf
                invalidate_cache()
            watch.url = resolved
            watch.domain = domain_of(resolved)
        if not obs.extra_prices:
            return
        today = (obs.observed_at or _now()).date()
        await self._write_history(item.id, obs.extra_prices, today, resolved or watch.url)

    async def _write_history(
        self, item_id: str, prices: dict[str, float | None], day: date, url: str
    ) -> None:
        for key, value in prices.items():
            if key not in CONDITION_KEYS or value is None or value < 0 or value > 99_999_999:
                continue
            amount = Decimal(str(round(value, 2)))
            row = (
                await self._db.execute(
                    select(CatalogPriceHistory).where(
                        CatalogPriceHistory.catalog_item_id == item_id,
                        CatalogPriceHistory.condition == key,
                        CatalogPriceHistory.is_complete.is_(key in ("cib", "new", "graded")),
                        CatalogPriceHistory.price_date == day,
                        CatalogPriceHistory.source == SOURCE_LABEL,
                    )
                )
            ).scalars().first()
            if row is None:
                self._db.add(
                    CatalogPriceHistory(
                        catalog_item_id=item_id,
                        condition=key,
                        is_complete=key in ("cib", "new", "graded"),
                        price=amount,
                        currency="USD",
                        source=SOURCE_LABEL,
                        source_url=url[:500],
                        price_date=day,
                    )
                )
            else:
                row.price = amount
                row.source_url = url[:500]

    # -- read model --------------------------------------------------------

    async def global_price(self, catalog_item_id: str) -> dict[str, Any]:
        item = await self._db.get(CatalogItem, catalog_item_id)
        if item is None:
            raise NotFoundError(f"Catalog item '{catalog_item_id}' not found")
        link = item_link(item)
        entries = (
            await self._db.execute(
                select(WishlistItem).where(WishlistItem.catalog_item_id == catalog_item_id)
            )
        ).scalars().all()
        wanted = [w for w in entries if w.is_active and not w.is_acquired]
        watch: PriceWatch | None = None
        for w in wanted or entries:
            cand = await self._find_watch(w.id)
            if cand is not None and (watch is None or (cand.enabled and not watch.enabled)):
                watch = cand
        out: dict[str, Any] = {
            "catalog_item_id": catalog_item_id,
            "link": link,
            "search_url": search_url(item.title),
            "in_wishlist": bool(wanted),
            "watch_id": watch.id if watch else None,
            "watch_enabled": bool(watch and watch.enabled),
            "state": "none",
            "error": None,
            "last_checked_at": None,
            "latest": None,
            "history": [],
        }
        if watch is not None and out["in_wishlist"]:
            out["last_checked_at"] = watch.last_checked_at
            if watch.last_checked_at is None:
                out["state"] = "pending"
            elif watch.last_status == "error":
                out["error"] = watch.last_error
                out["state"] = (
                    "verifying" if _VERIFY_MARK in (watch.last_error or "").lower() else "error"
                )
            else:
                out["state"] = "ok"
        elif watch is not None:
            out["last_checked_at"] = watch.last_checked_at
        if watch is not None:
            obs = (
                await self._db.execute(
                    select(PriceObservation)
                    .where(PriceObservation.watch_id == watch.id, PriceObservation.ok.is_(True))
                    .order_by(PriceObservation.observed_at.desc())
                    .limit(1)
                )
            ).scalars().first()
            if obs is not None and obs.extra_prices:
                from api.services.fx_service import FxService

                fx = FxService(self._db)
                cfg = await fx.get_settings()
                ars_rate = await fx.convert(
                    Decimal(1), "USD", obs.observed_at.date(), cfg["rate_type"], cfg["side"]
                )
                out["latest"] = {
                    "observed_at": obs.observed_at,
                    "prices": obs.extra_prices,
                    "usd_to_ars": ars_rate.get("ars"),
                }
        hist = (
            await self._db.execute(
                select(CatalogPriceHistory)
                .where(
                    CatalogPriceHistory.catalog_item_id == catalog_item_id,
                    CatalogPriceHistory.source == SOURCE_LABEL,
                )
                .order_by(CatalogPriceHistory.price_date)
            )
        ).scalars().all()
        out["history"] = [
            {"date": h.price_date, "condition": h.condition, "price": float(h.price)}
            for h in hist
        ]
        return out
