"""Compare the price a shop shows with the PriceCharting price of the same condition.

The backend never reads PriceCharting: the reference is the latest
``CatalogPriceHistory`` row (source PriceCharting, USD) that the browser extension
stored for the item. The user states which state the item has *in that shop*
(``item_condition`` + ``item_completeness``); this module maps it to a PriceCharting
key and computes the difference. Nothing is invented: a missing reading, rate or
condition produces an explicit ``status`` instead of a number.
"""

from __future__ import annotations

import re
import unicodedata
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.app_setting import AppSetting
from api.models.price_history import CatalogPriceHistory
from api.models.price_watch import PriceObservation, PriceWatch
from api.models.wishlist import WishlistItem
from api.services.fx_service import FxService
from api.services.pricecharting_service import SOURCE_LABEL

CONDITIONS = ("sealed", "used", "graded")
COMPLETENESS = ("complete", "loose", "box_only", "manual_only")
SETTINGS_KEY = "watch_compare_settings"
DEFAULT_TOLERANCE_PCT = 5.0
MAX_TOLERANCE_PCT = 50.0
STALE_REFERENCE_DAYS = 30
PRICE_USD = "USD"

STATUS_OK = "ok"
STATUS_NO_CONDITION = "no_condition"
STATUS_NO_PRICE = "no_price"
STATUS_NO_REFERENCE = "no_reference"
STATUS_NO_FX = "no_fx"

VERDICT_MATCH = "match"
VERDICT_BELOW = "below"
VERDICT_ABOVE = "above"

_SEALED = re.compile(r"\b(sealed|sellado|nuevo|new|neuf|neu|scell[eé]|versiegelt|lacrado)\b")
_GRADED = re.compile(r"\b(graded|wata|vga|cgc|psa|bgs|gradeado|calificado)\b")
_NO_BOX = re.compile(
    r"\b(sin caja|no box|loose|suelto|cart(ucho|ridge)? only|solo cartucho|sans bo[iî]te|"
    r"ohne (ovp|box|verpackung)|sem caixa)\b"
)
_BOX_ONLY = re.compile(r"\b(box only|solo caja|only box|caja sola|bo[iî]te seule|nur (ovp|box))\b")
_MANUAL_ONLY = re.compile(
    r"\b(manual only|solo manual|only manual|manual solo|notice seule|nur anleitung)\b"
)
_COMPLETE = re.compile(
    r"\b(cib|complete|completo|con caja|complet|komplett|in box|with box|boxed|completo)\b"
)
_USED = re.compile(r"\b(usado|used|segunda mano|second hand|pre-?owned|occasion|gebraucht)\b")


def price_charting_key(condition: str | None, completeness: str | None) -> str | None:
    """Map the state in the shop to a PriceCharting price key (None: not enough data)."""
    if condition == "sealed":
        return "new"
    if condition == "graded":
        return "graded"
    if condition != "used":
        return None
    return {
        "complete": "cib",
        "loose": "loose",
        "box_only": "box_only",
        "manual_only": "manual_only",
    }.get(completeness or "")


def _fold(text: str) -> str:
    folded = unicodedata.normalize("NFKD", text.lower())
    return "".join(c for c in folded if not unicodedata.combining(c))


def suggest_condition(*texts: str | None) -> dict[str, str] | None:
    """Guess condition/completeness from shop text. Only a suggestion the user can edit."""
    text = _fold(" ".join(t for t in texts if t))
    if not text.strip():
        return None
    if _GRADED.search(text):
        return {"condition": "graded", "completeness": "complete"}
    if _BOX_ONLY.search(text):
        return {"condition": "used", "completeness": "box_only"}
    if _MANUAL_ONLY.search(text):
        return {"condition": "used", "completeness": "manual_only"}
    if _NO_BOX.search(text):
        return {"condition": "used", "completeness": "loose"}
    if _SEALED.search(text) and not _USED.search(text):
        return {"condition": "sealed", "completeness": "complete"}
    if _COMPLETE.search(text):
        return {"condition": "used", "completeness": "complete"}
    if _USED.search(text):
        return {"condition": "used", "completeness": "loose"}
    return None


def compare_prices(web_usd: float, reference_usd: float, tolerance_pct: float) -> dict[str, Any]:
    """Delta, % (relative to the reference) and verdict; positive % means above."""
    delta = web_usd - reference_usd
    pct = delta / reference_usd * 100.0 if reference_usd else None
    if pct is None:
        verdict = None
    elif abs(pct) <= tolerance_pct:
        verdict = VERDICT_MATCH
    else:
        verdict = VERDICT_BELOW if pct < 0 else VERDICT_ABOVE
    return {"delta_usd": round(delta, 2), "pct": None if pct is None else round(pct, 1),
            "verdict": verdict}


def _today() -> date:
    return datetime.now(UTC).date()


class WatchComparisonService:
    def __init__(self, session: AsyncSession) -> None:
        self._s = session

    async def get_tolerance(self) -> float:
        row = await self._s.get(AppSetting, SETTINGS_KEY)
        value = (row.value or {}).get("tolerance_pct") if row else None
        return float(value) if isinstance(value, int | float) else DEFAULT_TOLERANCE_PCT

    async def set_tolerance(self, tolerance_pct: float) -> float:
        row = await self._s.get(AppSetting, SETTINGS_KEY)
        value = {"tolerance_pct": float(tolerance_pct)}
        if row is None:
            self._s.add(AppSetting(key=SETTINGS_KEY, value=value))
        else:
            row.value = value
        await self._s.commit()
        return float(tolerance_pct)

    async def _latest_reading(self, watch: PriceWatch) -> PriceObservation | None:
        conds = [
            PriceObservation.watch_id == watch.id,
            PriceObservation.ok.is_(True),
            PriceObservation.price.is_not(None),
        ]
        if watch.readings_valid_from is not None:
            conds.append(PriceObservation.observed_at >= watch.readings_valid_from)
        return (
            await self._s.execute(
                select(PriceObservation).where(*conds)
                .order_by(PriceObservation.observed_at.desc()).limit(1)
            )
        ).scalars().first()

    async def _reference(self, wishlist_item_id: str, key: str) -> CatalogPriceHistory | None:
        wi = await self._s.get(WishlistItem, wishlist_item_id)
        if wi is None:
            return None
        return (
            await self._s.execute(
                select(CatalogPriceHistory).where(
                    CatalogPriceHistory.catalog_item_id == wi.catalog_item_id,
                    CatalogPriceHistory.condition == key,
                    CatalogPriceHistory.source == SOURCE_LABEL,
                ).order_by(CatalogPriceHistory.price_date.desc()).limit(1)
            )
        ).scalars().first()

    async def _web_price_usd(self, obs: PriceObservation) -> float | None:
        """Convert with the app's FX (manual rates first); never calls the internet."""
        rate = await FxService(self._s).rate_between(
            obs.currency or "", PRICE_USD, obs.observed_at.date()
        ) if obs.currency else None
        if rate is not None:
            return float(obs.price * rate)
        return float(obs.price_usd) if obs.price_usd is not None else None

    async def compare(self, watch: PriceWatch) -> dict[str, Any] | None:
        """Comparison read model of a shop watch (None for PriceCharting's own watch)."""
        if watch.source == "pricecharting":
            return None
        key = price_charting_key(watch.item_condition, watch.item_completeness)
        out: dict[str, Any] = {
            "status": STATUS_NO_CONDITION, "key": key, "tolerance_pct": await self.get_tolerance(),
            "reference_currency": PRICE_USD,
        }
        if key is None:
            return out
        obs = await self._latest_reading(watch)
        if obs is None:
            return {**out, "status": STATUS_NO_PRICE}
        out.update(
            web_price=float(obs.price), web_currency=obs.currency,
            currency_assumed=obs.currency_source in ("setting", "assumed"),
            web_observed_at=obs.observed_at,
        )
        ref = await self._reference(watch.wishlist_item_id, key)
        if ref is None:
            return {**out, "status": STATUS_NO_REFERENCE}
        age = (_today() - ref.price_date).days
        out.update(
            reference_price=float(Decimal(ref.price)), reference_date=ref.price_date,
            reference_age_days=age, reference_stale=age > STALE_REFERENCE_DAYS,
            reference_url=ref.source_url,
        )
        web_usd = await self._web_price_usd(obs)
        if web_usd is None:
            return {**out, "status": STATUS_NO_FX}
        out.update(web_price_usd=round(web_usd, 2), status=STATUS_OK)
        out.update(compare_prices(web_usd, float(ref.price), out["tolerance_pct"]))
        return out
