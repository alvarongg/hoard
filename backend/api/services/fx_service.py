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
from api.models.fx import FxRate

logger = logging.getLogger(__name__)

RATE_TYPES = ("oficial", "blue", "bolsa", "contadoconliqui", "mayorista", "tarjeta", "cripto")
HISTORY_TYPES = ("oficial", "blue", "bolsa", "contadoconliqui")
LATEST_URL = "https://dolarapi.com/v1/dolares"
HISTORY_URL = "https://api.argentinadatos.com/v1/cotizaciones/dolares/{casa}"
SETTINGS_KEY = "fx"
DEFAULT_SETTINGS = {"rate_type": "blue", "side": "sell", "display": "both"}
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

    # ---------------- settings ----------------
    async def get_settings(self) -> dict[str, str]:
        row = await self._s.get(AppSetting, SETTINGS_KEY)
        return {**DEFAULT_SETTINGS, **((row.value or {}) if row else {})}

    async def update_settings(self, values: dict[str, str]) -> dict[str, str]:
        current = await self.get_settings()
        merged = {**current, **{k: v for k, v in values.items() if k in DEFAULT_SETTINGS}}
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

    async def refresh_latest(self) -> int:
        """Store today's rates from dolarapi. Returns the number of rows touched."""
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

    async def convert(
        self, amount: Decimal, currency: str, day: date, rate_type: str, side: str = "sell"
    ) -> dict[str, Any]:
        """Return the amount in USD and ARS using the rate of ``day``."""
        currency = currency.upper()
        rate = await self.rate_on(day, rate_type, side)
        out: dict[str, Any] = {
            "usd": None, "ars": None, "rate": float(rate) if rate else None,
            "rate_type": rate_type, "side": side,
        }
        if currency == "USD":
            out["usd"] = float(amount)
            out["ars"] = float(amount * rate) if rate else None
        elif currency == "ARS" and rate:
            out["ars"] = float(amount)
            out["usd"] = float(amount / rate)
        return out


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
