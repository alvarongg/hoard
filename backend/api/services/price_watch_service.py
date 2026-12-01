"""Price watches: creation, due-scheduling, observations and move analysis."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.app_setting import AppSetting
from api.models.catalog import CatalogItem
from api.models.price_watch import PriceDailyEntry, PriceObservation, PriceWatch
from api.models.wishlist import WishlistItem
from api.schemas.price_watch import ObservationIn, WatchCreate, WatchUpdate
from api.services.fx_service import FxService, analyze_move
from api.services.price_daily_service import PriceDailyService
from api.services.price_parse import default_currency_for, domain_of, parse_price, parse_stock
from core.exceptions import NotFoundError, ValidationError

EXTENSION_SEEN_KEY = "extension_last_seen"
EXTENSION_CYCLE_MINUTES = 5
ERROR_RETRY_MINUTES = 30


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def next_check_at(watch: PriceWatch, now: datetime | None = None) -> datetime | None:
    """When the extension should read this watch next (None: unknown/paused)."""
    if not watch.enabled or watch.last_checked_at is None:
        return None
    wait = watch.interval_minutes
    if watch.last_status == "error":
        wait = min(wait, ERROR_RETRY_MINUTES)
    due_at = watch.last_checked_at + timedelta(minutes=wait)
    if watch.check_requested_at and watch.check_requested_at > watch.last_checked_at:
        return watch.check_requested_at
    return due_at


def scan_state(watch: PriceWatch, now: datetime | None = None) -> str:
    """paused | pending (never read) | error | due | ok."""
    if not watch.enabled:
        return "paused"
    if watch.last_checked_at is None:
        return "pending"
    if watch.last_status == "error":
        return "error"
    return "due" if is_due(watch, now) else "ok"


def is_due(watch: PriceWatch, now: datetime | None = None) -> bool:
    now = now or _now()
    if not watch.enabled:
        return False
    if watch.last_checked_at is None:
        return True
    if watch.check_requested_at and watch.check_requested_at > watch.last_checked_at:
        return True
    # A failed read is retried sooner (the cause is often fixable: permission, login).
    wait = watch.interval_minutes
    if watch.last_status == "error":
        wait = min(wait, ERROR_RETRY_MINUTES)
    return now - watch.last_checked_at >= timedelta(minutes=wait)


class PriceWatchService:
    def __init__(self, session: AsyncSession) -> None:
        self._s = session
        self._fx = FxService(session)

    async def _item_title(self, wishlist_item_id: str) -> str | None:
        return (
            await self._s.execute(
                select(CatalogItem.title)
                .join(WishlistItem, WishlistItem.catalog_item_id == CatalogItem.id)
                .where(WishlistItem.id == wishlist_item_id)
            )
        ).scalar_one_or_none()

    async def candidates(self, q: str | None, limit: int = 30) -> list[dict[str, Any]]:
        stmt = (
            select(
                WishlistItem.id, CatalogItem.title, WishlistItem.max_price, WishlistItem.currency
            )
            .join(CatalogItem, WishlistItem.catalog_item_id == CatalogItem.id)
            .where(WishlistItem.is_active.is_(True), WishlistItem.is_acquired.is_(False))
            .order_by(CatalogItem.title)
            .limit(limit)
        )
        if q:
            stmt = stmt.where(CatalogItem.title.ilike(f"%{q}%"))
        rows = await self._s.execute(stmt)
        return [
            {"id": r[0], "title": r[1], "max_price": r[2], "currency": r[3]} for r in rows.all()
        ]

    async def get(self, watch_id: str) -> PriceWatch:
        watch = await self._s.get(PriceWatch, watch_id)
        if watch is None:
            raise NotFoundError(f"PriceWatch {watch_id} not found")
        return watch

    async def create(self, data: WatchCreate, user_id: str | None) -> PriceWatch:
        if await self._item_title(data.wishlist_item_id) is None:
            raise NotFoundError(f"WishlistItem {data.wishlist_item_id} not found")
        domain = domain_of(data.url)
        if not domain:
            raise ValidationError("Invalid url")
        existing = (
            await self._s.execute(
                select(PriceWatch).where(
                    PriceWatch.wishlist_item_id == data.wishlist_item_id,
                    PriceWatch.url == data.url,
                )
            )
        ).scalar_one_or_none()
        if existing:
            existing.selectors = data.selectors
            existing.interval_minutes = data.interval_minutes
            existing.enabled = True
            existing.currency_hint = data.currency_hint or existing.currency_hint
            existing.source = data.source or existing.source
            watch = existing
        else:
            watch = PriceWatch(
                wishlist_item_id=data.wishlist_item_id,
                url=data.url,
                domain=domain,
                selectors=data.selectors,
                interval_minutes=data.interval_minutes,
                currency_hint=data.currency_hint or default_currency_for(domain),
                source=data.source,
                created_by=user_id,
            )
            self._s.add(watch)
        await self._s.commit()
        await self._s.refresh(watch)
        return watch

    async def update(self, watch_id: str, data: WatchUpdate) -> PriceWatch:
        watch = await self.get(watch_id)
        for key, value in data.model_dump(exclude_unset=True).items():
            setattr(watch, key, value)
        await self._s.commit()
        await self._s.refresh(watch)
        return watch

    async def delete(self, watch_id: str) -> None:
        await self._s.delete(await self.get(watch_id))
        await self._s.commit()

    async def request_check(self, watch_id: str) -> PriceWatch:
        watch = await self.get(watch_id)
        watch.check_requested_at = _now()
        await self._s.commit()
        await self._s.refresh(watch)
        return watch

    async def list(self, wishlist_item_id: str | None = None, only_enabled: bool = False):
        stmt = select(PriceWatch).order_by(PriceWatch.created_at.desc())
        if wishlist_item_id:
            stmt = stmt.where(PriceWatch.wishlist_item_id == wishlist_item_id)
        if only_enabled:
            stmt = stmt.where(PriceWatch.enabled.is_(True))
        return list((await self._s.execute(stmt)).scalars())

    async def record(self, watch_id: str, data: ObservationIn) -> PriceObservation:
        watch = await self.get(watch_id)
        now = _now()
        is_pc = watch.source == "pricecharting"
        extra_prices: dict[str, float | None] | None = None
        price_text = data.price_text or data.structured_price_text or data.picked_price_text
        if is_pc and data.ok and data.extra_texts:
            extra_prices = {}
            for key, text in data.extra_texts.items():
                got = parse_price(text, "USD")
                extra_prices[key] = float(got[0]) if got else None
            if not price_text:
                main_key = "cib" if extra_prices.get("cib") is not None else "loose"
                if extra_prices.get(main_key) is not None:
                    price_text = data.extra_texts[main_key]
        obs = PriceObservation(
            watch_id=watch.id,
            observed_at=now,
            ok=data.ok,
            error=data.error,
            name_text=data.name_text,
            price_text=price_text,
            stock_text=data.stock_text,
            structured_price_text=data.structured_price_text,
            picked_price_text=data.picked_price_text,
            extra_texts=data.extra_texts,
            extra_prices=extra_prices,
            resolved_url=data.resolved_url,
        )
        hint = "USD" if is_pc else watch.currency_hint
        parsed = parse_price(price_text, hint) if data.ok else None
        if data.ok and parsed is None and price_text is not None:
            obs.ok, obs.error = False, "Could not read a price from the selected text"
        if parsed:
            obs.price, obs.currency = parsed[0], parsed[1]
            obs.in_stock = parse_stock(data.stock_text)
            if obs.currency:
                cfg = await self._fx.get_settings()
                conv = await self._fx.convert(
                    parsed[0], obs.currency, now.date(), cfg["rate_type"], cfg["side"]
                )
                if conv["usd"] is not None:
                    obs.price_usd = Decimal(str(round(conv["usd"], 2)))
                if conv["ars"] is not None:
                    obs.price_ars = Decimal(str(round(conv["ars"], 2)))
                if conv["rate"] is not None:
                    obs.fx_rate = Decimal(str(conv["rate"]))
                obs.fx_type = cfg["rate_type"]
        elif data.ok:
            obs.in_stock = parse_stock(data.stock_text)

        self._s.add(obs)
        await self._s.flush()
        watch.last_checked_at = now
        watch.last_status = "ok" if obs.ok else "error"
        watch.last_error = obs.error
        if obs.ok:
            watch.last_name = data.name_text or watch.last_name
            watch.last_price = obs.price
            watch.last_currency = obs.currency
            watch.last_in_stock = obs.in_stock
        if is_pc and obs.ok:
            from api.services.pricecharting_service import PriceChartingService

            await PriceChartingService(self._s).after_observation(watch, obs)
        await PriceDailyService(self._s).record(watch, obs)
        await self._s.commit()
        await self._s.refresh(obs)
        return obs

    async def observations(self, watch_id: str, days: int = 365) -> list[PriceObservation]:
        since = _now() - timedelta(days=days)
        rows = await self._s.execute(
            select(PriceObservation)
            .where(PriceObservation.watch_id == watch_id, PriceObservation.observed_at >= since)
            .order_by(PriceObservation.observed_at)
        )
        return list(rows.scalars())

    async def analysis(self, watch_id: str, days: int = 365) -> dict[str, Any]:
        obs = [o for o in await self.observations(watch_id, days) if o.ok and o.price is not None]
        priced = [o for o in obs if o.price_usd is not None and o.price_ars is not None]
        if len(priced) < 2:
            return {"points": len(priced), "verdict": "insufficient_data"}
        first, last = priced[0], priced[-1]
        result = analyze_move(
            {"usd": float(first.price_usd), "ars": float(first.price_ars)},
            {"usd": float(last.price_usd), "ars": float(last.price_ars)},
        )
        return {
            "points": len(priced),
            "from": first.observed_at.isoformat(),
            "to": last.observed_at.isoformat(),
            "first": {"usd": float(first.price_usd), "ars": float(first.price_ars)},
            "last": {"usd": float(last.price_usd), "ars": float(last.price_ars)},
            "min_usd": float(min(o.price_usd for o in priced)),
            "max_usd": float(max(o.price_usd for o in priced)),
            **result,
        }

    async def serialize(self, watch: PriceWatch) -> dict[str, Any]:
        data = {c.name: getattr(watch, c.name) for c in watch.__table__.columns}
        data["item_title"] = await self._item_title(watch.wishlist_item_id)
        data["due"] = is_due(watch)
        data["scan_state"] = scan_state(watch)
        data["next_check_at"] = next_check_at(watch)
        return data

    async def touch_extension(self) -> None:
        """Remember that the extension just called the API (shown as 'last seen' in the app)."""
        row = await self._s.get(AppSetting, EXTENSION_SEEN_KEY)
        value = {"at": _now().isoformat()}
        if row is None:
            self._s.add(AppSetting(key=EXTENSION_SEEN_KEY, value=value))
        else:
            row.value = value
        await self._s.commit()

    async def extension_status(self) -> dict[str, Any]:
        row = await self._s.get(AppSetting, EXTENSION_SEEN_KEY)
        seen = row.value.get("at") if row and row.value else None
        age = None
        if seen:
            age = max(0, int((_now() - datetime.fromisoformat(seen)).total_seconds() // 60))
        return {
            "last_seen_at": seen,
            "age_minutes": age,
            "cycle_minutes": EXTENSION_CYCLE_MINUTES,
        }

    async def daily(self, watch_id: str, days: int = 365) -> list[PriceDailyEntry]:
        await self.get(watch_id)
        return await PriceDailyService(self._s).list(watch_id, days)
