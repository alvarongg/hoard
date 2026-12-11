"""Exchange-rate endpoints (USD vs ARS)."""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.ext.asyncio import AsyncSession

from api.auth import require_admin
from api.schemas._types import CurrencyCode
from api.services.currency_recalc_service import MODE_ASSUMED, CurrencyRecalcService
from api.services.fx_service import PROVIDERS, RATE_TYPES, FxService, since_days
from core.currencies import normalize_currency
from core.database import get_async_session
from core.exceptions import DomainError
from core.offline import is_offline

router = APIRouter(prefix="/fx", tags=["fx"])


def get_fx_service(session: AsyncSession = Depends(get_async_session)) -> FxService:
    return FxService(session)


class FxSettings(BaseModel):
    rate_type: Literal[*RATE_TYPES] | None = None  # type: ignore[valid-type]
    side: Literal["buy", "sell"] | None = None
    display: Literal["usd", "ars", "both"] | None = None
    base_currency: CurrencyCode | None = Field(None, min_length=3, max_length=3)
    online_provider: Literal[*PROVIDERS] | None = None  # type: ignore[valid-type]
    # "" clears it (automatic); otherwise the ISO code a bare "$" stands for.
    dollar_sign_currency: str | None = Field(None, max_length=3)

    @field_validator("dollar_sign_currency")
    @classmethod
    def _check_dollar_currency(cls, value: str | None) -> str | None:
        return normalize_currency(value) if value else value


class ManualRateIn(BaseModel):
    rate_date: date
    base: CurrencyCode = Field(min_length=3, max_length=3)
    quote: CurrencyCode = Field(min_length=3, max_length=3)
    rate: Decimal = Field(gt=0, max_digits=18, decimal_places=8)
    source: str | None = Field(None, max_length=200)


class ManualRateOut(BaseModel):
    id: str
    rate_date: date
    base: str
    quote: str
    rate: Decimal
    source: str | None = None

    model_config = {"from_attributes": True}


@router.get("/latest")
async def latest(svc: FxService = Depends(get_fx_service)) -> dict:
    return {
        "settings": await svc.get_settings(),
        "rates": await svc.latest(),
        "currencies": await svc.currencies(),
        "offline": is_offline(),
    }


@router.get("/series")
async def series(
    rate_type: str = Query("blue"),
    days: int = Query(365, ge=1, le=6000),
    svc: FxService = Depends(get_fx_service),
) -> list[dict]:
    if rate_type not in RATE_TYPES:
        raise HTTPException(status_code=422, detail="Unknown rate type")
    return await svc.series(rate_type, since_days(days))


@router.get("/convert")
async def convert(
    amount: Decimal,
    currency: str = Query("USD", min_length=3, max_length=3),
    on: date | None = None,
    svc: FxService = Depends(get_fx_service),
) -> dict:
    cfg = await svc.get_settings()
    return await svc.convert(amount, currency, on or date.today(), cfg["rate_type"], cfg["side"])


@router.get("/settings")
async def get_settings(svc: FxService = Depends(get_fx_service)) -> dict:
    return await svc.get_settings()


@router.put("/settings", dependencies=[Depends(require_admin)])
async def put_settings(
    body: FxSettings,
    svc: FxService = Depends(get_fx_service),
    session: AsyncSession = Depends(get_async_session),
) -> dict:
    before = await svc.get_settings()
    after = await svc.update_settings(body.model_dump(exclude_none=True))
    if any(before[k] != after[k] for k in ("dollar_sign_currency", "base_currency")):
        recalc = CurrencyRecalcService(session)  # readings that were a guess follow the setting
        for watch_id in await recalc.watch_ids_with_assumptions():
            await recalc.recompute_watch(watch_id, MODE_ASSUMED)
    return after


@router.get("/manual", response_model=list[ManualRateOut])
async def list_manual(svc: FxService = Depends(get_fx_service)) -> list:
    return await svc.list_manual_rates()


@router.post(
    "/manual",
    response_model=ManualRateOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_admin)],
)
async def add_manual(body: ManualRateIn, svc: FxService = Depends(get_fx_service)):
    return await svc.add_manual_rate(body.rate_date, body.base, body.quote, body.rate, body.source)


@router.delete(
    "/manual/{rate_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin)],
)
async def delete_manual(rate_id: str, svc: FxService = Depends(get_fx_service)) -> None:
    await svc.delete_manual_rate(rate_id)


@router.post("/refresh", dependencies=[Depends(require_admin)], status_code=status.HTTP_200_OK)
async def refresh(
    backfill: bool = False, svc: FxService = Depends(get_fx_service)
) -> dict:
    """Pull rates from the opt-in online provider (503 when off or OFFLINE_MODE)."""
    try:
        return await svc.refresh_online(backfill)
    except DomainError:
        raise
    except Exception as exc:  # network/provider failure
        raise HTTPException(status_code=502, detail=f"Rate provider error: {exc}") from exc
