"""USD/ARS exchange rates: fetch, store, convert and analyse price moves."""

from __future__ import annotations

import asyncio
import json
import logging
import urllib.request
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.app_setting import AppSetting
from api.models.fx import FxManualRate, FxRate
from core.exceptions import ToolUnavailableError, ValidationError
from core.offline import ensure_online

logger = logging.getLogger(__name__)

RATE_TYPES = ("oficial", "blue", "bolsa", "contadoconliqui", "mayorista", "tarjeta", "cripto")
HISTORY_TYPES = ("oficial", "blue", "bolsa", "contadoconliqui")
LATEST_URL = "https://dolarapi.com/v1/dolares"
HISTORY_URL = "https://api.argentinadatos.com/v1/cotizaciones/dolares/{casa}"
SETTINGS_KEY = "fx"
PROVIDER_DOLARAPI = "dolarapi"
PROVIDER_OFF = "off"
PROVIDERS = (PROVIDER_OFF, PROVIDER_DOLARAPI)
PIVOT = "USD"
DEFAULT_SETTINGS = {
    "rate_type": "blue",
    "side": "sell",
    "display": "both",
    "base_currency": "USD",  # currency totals are expressed in
    "online_provider": PROVIDER_OFF,  # online sources are opt-in
    # Currency a bare "$" in a shop price stands for; "" = automatic (see currency_resolution).
    "dollar_sign_currency": "",
}
# Tolerance (percent) under which a move is considered flat.
FLAT_PCT = 2.0

JsonFetcher = Callable[[str], Any]


def http_json(url: str) -> Any:
    """Fetch JSON over https from a fixed allow-list of hosts."""
    if not url.startswith(("https://dolarapi.com/", "https://api.argentinadatos.com/")):
        raise ValueError(f"host not allowed: {url}")
    req = urllib.request.Request(url, headers={"User-Agent": "hoard/1.0"})  # noqa: S310
    with urllib.request.urlopen(req, timeout=30) as resp:  # noqa: S310
        return json.loads(resp.read(20_000_000))


def _dec(value: Any) -> Decimal | None:
    return None if value is None else Decimal(str(value))


class FxService:
    def __init__(self, session: AsyncSession, fetch: JsonFetcher = http_json) -> None:
        self._s = session
        self._fetch = fetch
        self._override: dict[str, str] | None = None

    # ---------------- settings ----------------
    async def get_settings(self) -> dict[str, str]:
        row = await self._s.get(AppSetting, SETTINGS_KEY)
        return {**DEFAULT_SETTINGS, **((row.value or {}) if row else {})}

    async def update_settings(self, values: dict[str, str]) -> dict[str, str]:
        current = await self.get_settings()
        merged = {**current, **{k: v for k, v in values.items() if k in DEFAULT_SETTINGS}}
        merged["base_currency"] = _currency(merged["base_currency"])
        merged["dollar_sign_currency"] = (
            _currency(merged["dollar_sign_currency"]) if merged["dollar_sign_currency"] else ""
        )
        if merged["online_provider"] not in PROVIDERS:
            raise ValidationError(f"Unknown provider '{merged['online_provider']}'")
        row = await self._s.get(AppSetting, SETTINGS_KEY)
        if row is None:
            self._s.add(AppSetting(key=SETTINGS_KEY, value=merged))
        else:
            row.value = merged
        await self._s.commit()
        return merged

    # ---------------- storage ----------------
    async def _upsert(
        self, rate_date: date, rate_type: str, buy: Any, sell: Any, source: str
    ) -> bool:
        row = (
            await self._s.execute(
                select(FxRate).where(
                    FxRate.rate_date == rate_date, FxRate.rate_type == rate_type
                )
            )
        ).scalar_one_or_none()
        if row is None:
            self._s.add(
                FxRate(
                    rate_date=rate_date,
                    rate_type=rate_type,
                    buy=_dec(buy),
                    sell=_dec(sell),
                    source=source,
                )
            )
            return True
        row.buy, row.sell, row.source = _dec(buy), _dec(sell), source
        return False

    async def online_enabled(self) -> bool:
        """True when an online provider is switched on and OFFLINE_MODE is off."""
        from core.offline import is_offline

        cfg = await self.get_settings()
        return cfg["online_provider"] != PROVIDER_OFF and not is_offline()

    async def refresh_online(self, backfill: bool = False) -> dict[str, int]:
        """Refresh from the enabled online provider (opt-in; blocked by OFFLINE_MODE)."""
        ensure_online("fx-provider")
        if (await self.get_settings())["online_provider"] == PROVIDER_OFF:
            raise ToolUnavailableError("The online exchange-rate provider is switched off")
        updated = await self.refresh_latest()
        added = await self.backfill() if backfill else 0
        return {"updated": updated, "backfilled": added}

    async def refresh_latest(self) -> int:
        """Store today's rates from dolarapi. Returns the number of rows touched."""
        ensure_online("fx-provider")
        data = await asyncio.to_thread(self._fetch, LATEST_URL)
        touched = 0
        for item in data:
            casa = item.get("casa")
            if casa not in RATE_TYPES:
                continue
            stamp = item.get("fechaActualizacion") or datetime.now(UTC).isoformat()
            day = datetime.fromisoformat(stamp.replace("Z", "+00:00")).date()
            await self._upsert(day, casa, item.get("compra"), item.get("venta"), "dolarapi")
            touched += 1
        await self._s.commit()
        return touched

    async def backfill(
        self, types: tuple[str, ...] = HISTORY_TYPES, since: date | None = None
    ) -> int:
        """Insert missing historical days (never overwrites existing rows)."""
        ensure_online("fx-provider")
        added = 0
        for casa in types:
            data = await asyncio.to_thread(self._fetch, HISTORY_URL.format(casa=casa))
            existing = set(
                (
                    await self._s.execute(
                        select(FxRate.rate_date).where(FxRate.rate_type == casa)
                    )
                ).scalars()
            )
            for item in data:
                day = date.fromisoformat(item["fecha"])
                if (since and day < since) or day in existing:
                    continue
                self._s.add(
                    FxRate(
                        rate_date=day,
                        rate_type=casa,
                        buy=_dec(item.get("compra")),
                        sell=_dec(item.get("venta")),
                        source="argentinadatos",
                    )
                )
                added += 1
        await self._s.commit()
        return added

    async def needs_backfill(self) -> bool:
        first = (await self._s.execute(select(FxRate.id).limit(1))).first()
        return first is None

    # ---------------- queries ----------------
    async def latest(self) -> dict[str, dict[str, Any]]:
        out: dict[str, dict[str, Any]] = {}
        for rt in RATE_TYPES:
            row = (
                await self._s.execute(
                    select(FxRate)
                    .where(FxRate.rate_type == rt)
                    .order_by(FxRate.rate_date.desc())
                    .limit(1)
                )
            ).scalar_one_or_none()
            if row:
                out[rt] = {
                    "buy": float(row.buy) if row.buy is not None else None,
                    "sell": float(row.sell) if row.sell is not None else None,
                    "date": row.rate_date.isoformat(),
                }
        return out

    async def series(self, rate_type: str, since: date) -> list[dict[str, Any]]:
        rows = await self._s.execute(
            select(FxRate)
            .where(FxRate.rate_type == rate_type, FxRate.rate_date >= since)
            .order_by(FxRate.rate_date)
        )
        return [
            {
                "date": r.rate_date.isoformat(),
                "buy": float(r.buy) if r.buy is not None else None,
                "sell": float(r.sell) if r.sell is not None else None,
            }
            for r in rows.scalars()
        ]

    async def rate_on(self, day: date, rate_type: str, side: str = "sell") -> Decimal | None:
        """Rate of ``day``, or the closest earlier day, else the closest later one."""
        col = FxRate.sell if side == "sell" else FxRate.buy
        for cmp, order in ((FxRate.rate_date <= day, FxRate.rate_date.desc()),
                           (FxRate.rate_date > day, FxRate.rate_date.asc())):
            value = (
                await self._s.execute(
                    select(col)
                    .where(FxRate.rate_type == rate_type, cmp, col.is_not(None))
                    .order_by(order)
                    .limit(1)
                )
            ).scalar_one_or_none()
            if value is not None:
                return Decimal(value)
        return None

    # ---------------- manual rates (any currency pair) ----------------
    async def add_manual_rate(
        self, rate_date: date, base: str, quote: str, rate: Decimal, source: str | None = None
    ) -> FxManualRate:
        """Store (or replace) a hand-entered rate: 1 ``base`` = ``rate`` ``quote``."""
        base, quote = _currency(base), _currency(quote)
        if base == quote:
            raise ValidationError("Base and quote currencies must differ")
        if rate <= 0:
            raise ValidationError("Rate must be greater than zero")
        row = (
            await self._s.execute(
                select(FxManualRate).where(
                    FxManualRate.rate_date == rate_date,
                    FxManualRate.base == base,
                    FxManualRate.quote == quote,
                )
            )
        ).scalar_one_or_none()
        if row is None:
            row = FxManualRate(rate_date=rate_date, base=base, quote=quote, rate=rate)
            self._s.add(row)
        row.rate, row.source = rate, (source or None)
        await self._s.commit()
        await self._s.refresh(row)
        return row

    async def list_manual_rates(self, limit: int = 500) -> list[FxManualRate]:
        rows = await self._s.execute(
            select(FxManualRate)
            .order_by(FxManualRate.rate_date.desc(), FxManualRate.base, FxManualRate.quote)
            .limit(limit)
        )
        return list(rows.scalars())

    async def delete_manual_rate(self, rate_id: str) -> None:
        row = await self._s.get(FxManualRate, rate_id)
        if row is None:
            from core.exceptions import NotFoundError

            raise NotFoundError(f"Manual rate '{rate_id}' not found")
        await self._s.delete(row)
        await self._s.commit()

    async def currencies(self) -> list[str]:
        """Currencies that can be converted: pivot, base, ARS and every manual pair."""
        found = {PIVOT, (await self.get_settings())["base_currency"]}
        if await self.latest():
            found.add("ARS")
        for base, quote in (
            await self._s.execute(select(FxManualRate.base, FxManualRate.quote).distinct())
        ).all():
            found.update((base, quote))
        return sorted(found)

    async def _manual_leg(self, src: str, dst: str, day: date) -> Decimal | None:
        """Manual rate src->dst of ``day`` (closest earlier, else closest later), or inverse."""
        for a, b, invert in ((src, dst, False), (dst, src, True)):
            for cmp, order in (
                (FxManualRate.rate_date <= day, FxManualRate.rate_date.desc()),
                (FxManualRate.rate_date > day, FxManualRate.rate_date.asc()),
            ):
                value = (
                    await self._s.execute(
                        select(FxManualRate.rate)
                        .where(FxManualRate.base == a, FxManualRate.quote == b, cmp)
                        .order_by(order)
                        .limit(1)
                    )
                ).scalar_one_or_none()
                if value is not None:
                    return Decimal(1) / Decimal(value) if invert else Decimal(value)
        return None

    async def _leg(self, src: str, dst: str, day: date) -> Decimal | None:
        manual = await self._manual_leg(src, dst, day)
        if manual is not None or {src, dst} != {"USD", "ARS"}:
            return manual
        cfg = await self.get_settings()
        pick = self._override or cfg
        ars_per_usd = await self.rate_on(day, pick["rate_type"], pick["side"])
        if ars_per_usd is None:
            return None
        return ars_per_usd if src == "USD" else Decimal(1) / ars_per_usd

    async def rate_between(self, src: str, dst: str, day: date) -> Decimal | None:
        """Units of ``dst`` per 1 ``src`` on ``day``; crosses through USD when needed."""
        src, dst = src.upper(), dst.upper()
        if src == dst:
            return Decimal(1)
        direct = await self._leg(src, dst, day)
        if direct is not None or PIVOT in (src, dst):
            return direct
        first, second = await self._leg(src, PIVOT, day), await self._leg(PIVOT, dst, day)
        return None if first is None or second is None else first * second

    async def convert(
        self, amount: Decimal, currency: str, day: date, rate_type: str, side: str = "sell"
    ) -> dict[str, Any]:
        """Return the amount in USD, ARS and the configured base currency on ``day``.

        ``rate_type``/``side`` select the USD/ARS series when no manual USD/ARS rate exists.
        """
        currency = currency.upper()
        cfg = await self.get_settings()
        prev = {k: cfg[k] for k in ("rate_type", "side")}
        cfg_override = {"rate_type": rate_type, "side": side}
        if prev != cfg_override:
            self._override = cfg_override
        try:
            rate = await self._leg("USD", "ARS", day)
            to_usd = await self.rate_between(currency, "USD", day)
            to_ars = await self.rate_between(currency, "ARS", day)
            to_base = await self.rate_between(currency, cfg["base_currency"], day)
        finally:
            self._override = None
        return {
            "usd": float(amount * to_usd) if to_usd is not None else None,
            "ars": float(amount * to_ars) if to_ars is not None else None,
            "base": float(amount * to_base) if to_base is not None else None,
            "base_currency": cfg["base_currency"],
            "rate": float(rate) if rate else None,
            "rate_type": rate_type,
            "side": side,
        }


def _currency(code: str) -> str:
    code = (code or "").strip().upper()
    if len(code) != 3 or not code.isalpha():
        raise ValidationError(f"Invalid currency code '{code}'")
    return code


# ---------------- price move analysis (pure) ----------------

def _pct(old: float, new: float) -> float | None:
    return None if not old else (new - old) / old * 100.0


def analyze_move(first: dict[str, float | None], last: dict[str, float | None]) -> dict[str, Any]:
    """Tell a real price move from an exchange-rate move.

    ``first``/``last`` carry ``usd`` and ``ars`` values of the same item.
    """
    pct_usd = _pct(first.get("usd") or 0, last.get("usd") or 0)
    pct_ars = _pct(first.get("ars") or 0, last.get("ars") or 0)
    if pct_usd is None or pct_ars is None:
        verdict = "unknown"
    elif abs(pct_usd) <= FLAT_PCT and abs(pct_ars) <= FLAT_PCT:
        verdict = "flat"
    elif pct_usd > FLAT_PCT and pct_ars > FLAT_PCT:
        verdict = "real_up"
    elif pct_usd < -FLAT_PCT and pct_ars < -FLAT_PCT:
        verdict = "real_down"
    elif pct_ars > FLAT_PCT and abs(pct_usd) <= FLAT_PCT:
        verdict = "fx_driven_up"      # price in pesos rose only because the dollar did
    elif pct_ars < -FLAT_PCT and abs(pct_usd) <= FLAT_PCT:
        verdict = "fx_driven_down"
    elif pct_usd > FLAT_PCT >= pct_ars:
        verdict = "real_up"           # dollar price rose even if pesos did not
    elif pct_usd < -FLAT_PCT <= pct_ars:
        verdict = "real_down"
    else:
        verdict = "mixed"
    return {"pct_usd": pct_usd, "pct_ars": pct_ars, "verdict": verdict}


def since_days(days: int) -> date:
    return datetime.now(UTC).date() - timedelta(days=days)
