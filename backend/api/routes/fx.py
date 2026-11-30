"""Exchange-rate endpoints (USD vs ARS)."""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from api.auth import require_admin
from api.services.fx_service import RATE_TYPES, FxService, since_days
from core.database import get_async_session

router = APIRouter(prefix="/fx", tags=["fx"])


def get_fx_service(session: AsyncSession = Depends(get_async_session)) -> FxService:
    return FxService(session)


class FxSettings(BaseModel):
    rate_type: Literal[*RATE_TYPES] | None = None  # type: ignore[valid-type]
    side: Literal["buy", "sell"] | None = None
    display: Literal["usd", "ars", "both"] | None = None


@router.get("/latest")
async def latest(svc: FxService = Depends(get_fx_service)) -> dict:
    return {"settings": await svc.get_settings(), "rates": await svc.latest()}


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
async def put_settings(body: FxSettings, svc: FxService = Depends(get_fx_service)) -> dict:
    return await svc.update_settings(body.model_dump(exclude_none=True))


@router.post("/refresh", dependencies=[Depends(require_admin)], status_code=status.HTTP_200_OK)
async def refresh(
    backfill: bool = False, svc: FxService = Depends(get_fx_service)
) -> dict:
    try:
        updated = await svc.refresh_latest()
        added = await svc.backfill() if backfill else 0
    except Exception as exc:  # network/provider failure
        raise HTTPException(status_code=502, detail=f"Rate provider error: {exc}") from exc
    return {"updated": updated, "backfilled": added}
