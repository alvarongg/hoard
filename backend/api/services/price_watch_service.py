"""Price watches: creation, due-scheduling, observations and move analysis."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.app_setting import AppSetting
from api.models.catalog import CatalogItem
from api.models.price_watch import (
    PriceDailyEntry,
    PriceObservation,
    PriceWatch,
    PriceWatchConfigVersion,
)
from api.models.wishlist import WishlistItem
from api.schemas.price_watch import ObservationIn, ParsePreviewRequest, WatchCreate, WatchUpdate
from api.services.currency_recalc_service import (
    MODE_ALL,
    CurrencyRecalcService,
    FxContext,
    fill_observation_fx,
)
from api.services.currency_resolution import ASSUMED_SOURCES, resolve_currency
from api.services.fx_service import FxService, analyze_move
from api.services.price_comparison import WatchComparisonService, suggest_condition
from api.services.price_daily_service import PriceDailyService, local_day
from api.services.price_parse import default_currency_for, domain_of, parse_price
from api.services.stock_parse import STATUS_UNKNOWN, StockReading, read_stock
from core.exceptions import NotFoundError, ValidationError

EXTENSION_SEEN_KEY = "extension_last_seen"
EXTENSION_CYCLE_MINUTES = 5
ERROR_RETRY_MINUTES = 30
# Config fields archived in the history; the first group changes what a reading means.
READING_FIELDS = ("url", "selectors", "currency_hint", "currency_override", "number_format")
OTHER_CONFIG_FIELDS = (
    "interval_minutes", "enabled", "label", "item_condition", "item_completeness",
)
CONFIG_FIELDS = READING_FIELDS + OTHER_CONFIG_FIELDS
# Changing only these keeps the stored readings: the currency columns are recalculated.
MIN_READINGS = 2
CURRENCY_ONLY_FIELDS = {"currency_hint", "currency_override"}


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
        self.session = session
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
            existing.currency_override = data.currency_override or existing.currency_override
            existing.label = data.label or existing.label
            existing.number_format = data.number_format
            existing.item_condition = data.item_condition or existing.item_condition
            existing.item_completeness = data.item_completeness or existing.item_completeness
            watch = existing
        else:
            watch = PriceWatch(
                wishlist_item_id=data.wishlist_item_id,
                url=data.url,
                domain=domain,
                selectors=data.selectors,
                interval_minutes=data.interval_minutes,
                currency_hint=data.currency_hint or default_currency_for(domain),
                currency_override=data.currency_override,
                number_format=data.number_format,
                label=data.label,
                source=data.source,
                item_condition=data.item_condition,
                item_completeness=data.item_completeness,
                config_version=1,
                created_by=user_id,
            )
            self._s.add(watch)
            await self._s.flush()
            self._archive(watch, 1, list(CONFIG_FIELDS), user_id)
        await self._s.commit()
        await self._s.refresh(watch)
        return watch

    def _config_of(self, watch: PriceWatch) -> dict[str, Any]:
        return {name: getattr(watch, name) for name in CONFIG_FIELDS}

    def _archive(
        self, watch: PriceWatch, version: int, changed: list[str], user_id: str | None
    ) -> None:
        self._s.add(
            PriceWatchConfigVersion(
                watch_id=watch.id,
                version=version,
                config=self._config_of(watch),
                changed_fields=changed,
                changed_by=user_id,
            )
        )

    async def _url_in_use(self, watch: PriceWatch, url: str) -> bool:
        other = (
            await self._s.execute(
                select(PriceWatch.id).where(
                    PriceWatch.wishlist_item_id == watch.wishlist_item_id,
                    PriceWatch.url == url,
                    PriceWatch.id != watch.id,
                )
            )
        ).first()
        return other is not None

    def _invalidate_readings(self, watch: PriceWatch, now: datetime) -> None:
        """Old readings were made with another configuration: hide them and re-read now."""
        watch.readings_valid_from = now
        watch.last_checked_at = None
        watch.last_status = None
        watch.last_error = None
        watch.last_price = None
        watch.last_currency = None
        watch.last_in_stock = None
        watch.last_stock_status = None
        watch.last_stock_quantity = None
        watch.last_stock_source = None
        watch.last_stock_reason = None
        watch.prev_stock_status = None
        watch.stock_changed_at = None
        watch.check_requested_at = now

    async def update(
        self, watch_id: str, data: WatchUpdate, user_id: str | None = None
    ) -> PriceWatch:
        watch = await self.get(watch_id)
        values = data.model_dump(exclude_unset=True)
        if values.get("url") is None:
            values.pop("url", None)
        if values.get("number_format") is None:
            values.pop("number_format", None)
        if "currency_override" in values:
            values["currency_override"] = values["currency_override"] or None
        if "label" in values:
            values["label"] = (values["label"] or "").strip() or None
        for field in ("item_condition", "item_completeness"):
            if field in values:
                values[field] = values[field] or None
        if "url" in values and values["url"] != watch.url:
            if await self._url_in_use(watch, values["url"]):
                raise ValidationError("Another watch of this item already uses that url")
        before = self._config_of(watch)
        for key, value in values.items():
            setattr(watch, key, value)
        if "url" in values:
            watch.domain = domain_of(watch.url) or watch.domain
        changed = [k for k in CONFIG_FIELDS if self._config_of(watch)[k] != before[k]]
        if changed:
            now = _now()
            watch.config_version = (watch.config_version or 1) + 1
            if "url" in changed:
                watch.url_changed_at = now
            meaning = set(changed) & set(READING_FIELDS)
            if meaning - CURRENCY_ONLY_FIELDS:
                self._invalidate_readings(watch, now)
            self._archive(watch, watch.config_version, changed, user_id)
            await self._s.flush()
            if meaning and meaning <= CURRENCY_ONLY_FIELDS:
                await CurrencyRecalcService(self._s).recompute_watch(watch.id, MODE_ALL)
        await self._s.commit()
        await self._s.refresh(watch)
        return watch

    async def config_history(self, watch_id: str) -> list[PriceWatchConfigVersion]:
        await self.get(watch_id)
        rows = await self._s.execute(
            select(PriceWatchConfigVersion)
            .where(PriceWatchConfigVersion.watch_id == watch_id)
            .order_by(PriceWatchConfigVersion.version.desc())
        )
        return list(rows.scalars())

    @staticmethod
    def preview(
        body: ParsePreviewRequest, fx_settings: dict[str, str] | None = None
    ) -> dict[str, Any]:
        """How a price/stock text read from a page is interpreted (nothing is stored)."""
        parsed = parse_price(body.price_text, None, body.number_format, None)
        stock = read_stock(body.stock_text, body.stock_pattern)
        cfg = fx_settings or {}
        resolved = resolve_currency(
            body.price_text,
            override=body.currency_override,
            hint=body.currency_hint,
            configured_dollar=cfg.get("dollar_sign_currency") or None,
            base_currency=cfg.get("base_currency"),
        )
        unambiguous = resolve_currency(body.price_text)
        return {
            "price": float(parsed[0]) if parsed else None,
            "currency": resolved.code if parsed else None,
            "currency_source": resolved.source if parsed else None,
            "currency_assumed": resolved.assumed,
            "detected_currency": unambiguous.code,
            "stock": _stock_dict(stock),
        }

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
        parsed = (
            parse_price(price_text, None, watch.number_format or "auto", None)
            if data.ok
            else None
        )
        obs.config_version = watch.config_version
        stock = read_stock(data.stock_text, (watch.selectors or {}).get("stock_pattern"))
        self._apply_stock(obs, stock)
        if data.ok and parsed is None and price_text is not None:
            obs.ok, obs.error = False, "Could not read a price from the selected text"
        if parsed:
            ctx = await FxContext.load(self._s)
            resolved = ctx.resolve(price_text, watch, structured=data.price_currency)
            obs.price = parsed[0]
            obs.currency, obs.currency_source = resolved.code, resolved.source
            await fill_observation_fx(ctx, obs)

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
        self._track_stock(watch, stock, now)
        if is_pc and obs.ok:
            from api.services.pricecharting_service import PriceChartingService

            await PriceChartingService(self._s).after_observation(watch, obs)
        await PriceDailyService(self._s).record(watch, obs)
        await self._s.commit()
        await self._s.refresh(obs)
        return obs

    @staticmethod
    def _apply_stock(obs: PriceObservation, stock: StockReading) -> None:
        obs.in_stock = stock.in_stock
        if stock.status == STATUS_UNKNOWN:
            return
        obs.stock_status, obs.stock_quantity = stock.status, stock.quantity
        obs.stock_source, obs.stock_reason = stock.source, (stock.reason or "")[:100] or None

    @staticmethod
    def _track_stock(watch: PriceWatch, stock: StockReading, now: datetime) -> None:
        """Remember the latest known stock and when it changed (for the alerts)."""
        if stock.status == STATUS_UNKNOWN:
            return
        if stock.status != watch.last_stock_status:
            watch.prev_stock_status = watch.last_stock_status
            watch.stock_changed_at = now
        watch.last_stock_status = stock.status
        watch.last_stock_quantity = stock.quantity
        watch.last_stock_source = stock.source
        watch.last_stock_reason = (stock.reason or "")[:100] or None
        watch.last_in_stock = stock.in_stock

    async def observations(
        self, watch_id: str, days: int = 365, include_stale: bool = False
    ) -> list[PriceObservation]:
        """Readings in time order; stale ones (older configuration) only on request."""
        since = _now() - timedelta(days=days)
        watch = await self.get(watch_id)
        cutoff = watch.readings_valid_from
        rows = await self._s.execute(
            select(PriceObservation)
            .where(PriceObservation.watch_id == watch_id, PriceObservation.observed_at >= since)
            .order_by(PriceObservation.observed_at)
        )
        result = []
        for obs in rows.scalars():
            obs.stale = bool(cutoff and obs.observed_at < cutoff)  # type: ignore[attr-defined]
            if include_stale or not obs.stale:  # type: ignore[attr-defined]
                result.append(obs)
        return result

    async def analysis(self, watch_id: str, days: int = 365) -> dict[str, Any]:
        obs = [o for o in await self.observations(watch_id, days) if o.ok and o.price is not None]
        currency = obs[-1].currency if obs else None
        same = [o for o in obs if o.currency == currency]  # never mix currencies in a series
        priced = [o for o in same if o.price_usd is not None and o.price_ars is not None]
        if len(priced) < 2:
            return {
                "points": len(priced),
                "verdict": "insufficient_data",
                "currency": currency,
                "reason": _insufficient_reason(obs, same, priced, currency),
                "readings": len(obs),
            }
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
            "currency": currency,
            "excluded_other_currency": len(obs) - len(same),
            "min_usd": float(min(o.price_usd for o in priced)),
            "max_usd": float(max(o.price_usd for o in priced)),
            **result,
        }

    async def serialize(self, watch: PriceWatch) -> dict[str, Any]:
        data = {c.name: getattr(watch, c.name) for c in watch.__table__.columns}
        data["item_title"] = await self._item_title(watch.wishlist_item_id)
        currency, source = await self._last_read_currency(watch.id)
        if data["last_currency"] is None:
            data["last_currency"] = currency  # watches read before the currency was resolved
        data["last_currency_source"] = source
        data["currency_assumed"] = source in ASSUMED_SOURCES
        data["due"] = is_due(watch)
        data["scan_state"] = scan_state(watch)
        data["next_check_at"] = next_check_at(watch)
        data["condition_suggestion"] = suggest_condition(watch.label, watch.last_name)
        data["comparison"] = await WatchComparisonService(self._s).compare(watch)
        return data

    async def _last_read_currency(self, watch_id: str) -> tuple[str | None, str | None]:
        """Currency and how it was decided, from the latest good reading."""
        row = (
            await self._s.execute(
                select(PriceObservation.currency, PriceObservation.currency_source)
                .where(
                    PriceObservation.watch_id == watch_id,
                    PriceObservation.ok.is_(True),
                    PriceObservation.price.is_not(None),
                )
                .order_by(PriceObservation.observed_at.desc())
                .limit(1)
            )
        ).first()
        return (row[0], row[1]) if row else (None, None)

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

    async def daily(
        self, watch_id: str, days: int = 365, include_stale: bool = False
    ) -> list[PriceDailyEntry]:
        watch = await self.get(watch_id)
        rows = await PriceDailyService(self._s).list(watch_id, days)
        cutoff = watch.readings_valid_from
        first_valid = local_day(cutoff) if cutoff else None
        for row in rows:
            row.stale = bool(first_valid and row.day < first_valid)  # type: ignore[attr-defined]
        return rows if include_stale else [r for r in rows if not r.stale]  # type: ignore[attr-defined]


def _insufficient_reason(
    obs: list[PriceObservation],
    same: list[PriceObservation],
    priced: list[PriceObservation],
    currency: str | None,
) -> str:
    """Why a verdict cannot be given: no_currency | no_fx_rate | few_readings."""
    if obs and currency is None:
        return "no_currency"
    if len(same) >= MIN_READINGS and len(priced) < MIN_READINGS:
        return "no_fx_rate"
    if same and not priced:
        return "no_fx_rate"
    return "few_readings"


def _stock_dict(stock: StockReading) -> dict[str, Any]:
    return {
        "status": stock.status,
        "quantity": stock.quantity,
        "source": stock.source,
        "reason": stock.reason,
        "in_stock": stock.in_stock,
    }
