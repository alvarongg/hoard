"""PriceCharting "precio global" for wishlisted catalog items.

The server never fetches PriceCharting (Cloudflare JS challenge). The browser
extension reads the page from the user's own browser and posts observations to
a watch with ``source = "pricecharting"``. This service owns the watch life
cycle (created when an item enters a wishlist, disabled when it leaves every
wishlist), the observation side effects (price history, item link) and the
read model for the UI card.
"""

from __future__ import annotations

import re
import unicodedata
import urllib.parse
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import Catalog, CatalogItem
from api.models.collection import CollectionItem
from api.models.price_history import CatalogPriceHistory
from api.models.price_watch import PriceObservation, PriceWatch
from api.models.wishlist import WishlistItem
from api.services.catalog_search_service import invalidate_cache
from api.services.price_parse import domain_of
from api.services.pricecharting_url import normalize_pricecharting_url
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
NAME_MATCH_MIN_RATIO = 0.5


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


def _tokens(text: str) -> set[str]:
    folded = unicodedata.normalize("NFKD", text.lower())
    folded = "".join(c for c in folded if not unicodedata.combining(c))
    return {t for t in re.findall(r"[a-z0-9]+", folded) if len(t) > 2}


def name_mismatch(title: str, page_name: str | None) -> bool:
    """True when the product page read by the extension does not look like the item."""
    wanted, got = _tokens(title), _tokens(page_name or "")
    if not wanted or not got:
        return False
    return len(wanted & got) / len(wanted) < NAME_MATCH_MIN_RATIO


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class PriceChartingService:
    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    # -- watch life cycle ------------------------------------------------

    async def _platform(self, item: CatalogItem) -> str | None:
        catalog = await self._db.get(Catalog, item.catalog_id)
        return (catalog.platform if catalog else None) or None

    @staticmethod
    def _effective(
        item: CatalogItem,
        wishlist_item: WishlistItem | None = None,
        collection_item: CollectionItem | None = None,
    ) -> tuple[str | None, str | None]:
        """URL and origin by precedence: collection > wishlist > catalog."""
        if collection_item is not None and collection_item.pricecharting_url:
            return collection_item.pricecharting_url, "collection"
        if wishlist_item is not None and wishlist_item.pricecharting_url:
            return wishlist_item.pricecharting_url, "wishlist"
        if item.pricecharting_url:
            return item.pricecharting_url, "catalog_manual"
        link = item_link(item)
        if link and is_pricecharting_url(link["url"]):
            return link["url"], "catalog"
        return None, None

    async def _watch_url(
        self, item: CatalogItem, wishlist_item: WishlistItem | None = None
    ) -> str:
        url, _ = self._effective(item, wishlist_item)
        return url or search_url(item.title, await self._platform(item))

    # -- manual URL override ---------------------------------------------

    async def _load_target(
        self, kind: str, target_id: str
    ) -> tuple[Any, CatalogItem, WishlistItem | None, CollectionItem | None]:
        if kind == "catalog":
            item = await self._db.get(CatalogItem, target_id)
            holder: Any = item
            wishlist_item = collection_item = None
        elif kind == "wishlist":
            wishlist_item = await self._db.get(WishlistItem, target_id)
            holder = wishlist_item
            item = await self._db.get(CatalogItem, wishlist_item.catalog_item_id) \
                if wishlist_item else None
            collection_item = None
        else:
            collection_item = await self._db.get(CollectionItem, target_id)
            holder = collection_item
            item = await self._db.get(CatalogItem, collection_item.catalog_item_id) \
                if collection_item else None
            wishlist_item = None
        if holder is None or item is None:
            raise NotFoundError(f"{kind} item '{target_id}' not found")
        return holder, item, wishlist_item, collection_item

    async def target_state(self, kind: str, target_id: str) -> dict[str, Any]:
        """Effective URL, origin, search URL and what the extension last read."""
        holder, item, wi, ci = await self._load_target(kind, target_id)
        url, origin = self._effective(item, wi, ci)
        out: dict[str, Any] = {
            "kind": kind,
            "target_id": target_id,
            "own_url": holder.pricecharting_url,
            "catalog_url": self._effective(item)[0],
            "url": url,
            "origin": origin,
            "search_url": search_url(item.title, await self._platform(item)),
            "page_name": None,
            "name_mismatch": False,
            "state": "none",
        }
        watch = await self._find_watch(wi.id) if wi is not None else None
        if watch is not None:
            out["page_name"] = watch.last_name
            out["name_mismatch"] = name_mismatch(item.title, watch.last_name)
            out["state"] = (
                "pending" if watch.last_checked_at is None
                or (watch.url_changed_at and watch.last_checked_at < watch.url_changed_at)
                else ("verifying" if _VERIFY_MARK in (watch.last_error or "").lower()
                      else "error" if watch.last_status == "error" else "ok")
            )
        return out

    async def set_url(self, kind: str, target_id: str, raw: str | None) -> dict[str, Any]:
        """Set (or clear) the manual URL of a catalog / wishlist / collection item."""
        url = normalize_pricecharting_url(raw)
        holder, item, wi, _ = await self._load_target(kind, target_id)
        holder.pricecharting_url = url
        if kind == "catalog":
            invalidate_cache()
        await self._db.flush()
        await self._refresh_watches(kind, item, wi)
        await self._db.commit()
        return await self.target_state(kind, target_id)

    async def _refresh_watches(
        self, kind: str, item: CatalogItem, wi: WishlistItem | None
    ) -> None:
        """Point the affected watches at the new URL and ask for a fresh reading."""
        if kind == "collection":
            return
        if kind == "wishlist" and wi is not None:
            entries = [wi]
        else:
            entries = list(
                (await self._db.execute(
                    select(WishlistItem).where(WishlistItem.catalog_item_id == item.id)
                )).scalars()
            )
        for entry in entries:
            watch = await self._find_watch(entry.id)
            if watch is None:
                continue
            url = await self._watch_url(item, entry)
            if url == watch.url:
                continue
            watch.url = url
            watch.domain = domain_of(url)
            watch.url_changed_at = _now()
            watch.check_requested_at = _now()
            watch.last_checked_at = None
            watch.last_status = None
            watch.last_error = None
            watch.last_name = None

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
        url = await self._watch_url(item, wishlist_item)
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
        manual = bool(wi.pricecharting_url or item.pricecharting_url)
        if resolved and is_pricecharting_url(resolved) and not manual:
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
            "search_url": search_url(item.title, await self._platform(item)),
            "url": self._effective(item)[0],
            "origin": self._effective(item)[1],
            "page_name": None,
            "name_mismatch": False,
            "url_changed_at": None,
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
        cutoff = watch.url_changed_at if watch is not None else None
        if watch is not None:
            out["page_name"] = watch.last_name
            out["name_mismatch"] = name_mismatch(item.title, watch.last_name)
            out["url_changed_at"] = cutoff
            conds = [PriceObservation.watch_id == watch.id, PriceObservation.ok.is_(True)]
            if cutoff is not None:
                conds.append(PriceObservation.observed_at >= cutoff)
            obs = (
                await self._db.execute(
                    select(PriceObservation)
                    .where(*conds)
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
            {
                "date": h.price_date,
                "condition": h.condition,
                "price": float(h.price),
                "previous_url": bool(
                    watch is not None and h.source_url and h.source_url != watch.url
                    and cutoff is not None and h.price_date < cutoff.date()
                ),
            }
            for h in hist
        ]
        return out
