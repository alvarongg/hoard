"""Home dashboard endpoints (``/api/dashboard``)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from api.auth import get_current_user
from api.dependencies import get_db
from api.models.user import User
from api.services.dashboard_service import PERIODS, DashboardService

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


class DismissRequest(BaseModel):
    key: str = Field(..., min_length=1, max_length=200)


def _svc(db: AsyncSession = Depends(get_db)) -> DashboardService:
    return DashboardService(db)


@router.get("")
async def dashboard(
    user: User = Depends(get_current_user),
    svc: DashboardService = Depends(_svc),
) -> dict[str, Any]:
    """Every widget in one response."""
    return await svc.dashboard(is_admin=user.role == "admin")


@router.get("/summary")
async def summary(svc: DashboardService = Depends(_svc)) -> dict[str, Any]:
    return await svc.summary()


@router.get("/wishlist")
async def wishlist(
    limit: int = Query(200, ge=1, le=500), svc: DashboardService = Depends(_svc)
) -> dict[str, Any]:
    return await svc.wishlist(limit)


@router.get("/scans")
async def scans(
    limit: int = Query(100, ge=1, le=500), svc: DashboardService = Depends(_svc)
) -> dict[str, Any]:
    return await svc.scans(limit)


@router.get("/movers")
async def movers(
    days: int | None = Query(None),
    limit: int = Query(50, ge=1, le=500),
    svc: DashboardService = Depends(_svc),
) -> dict[str, Any]:
    if days is not None and days not in PERIODS:
        days = min(PERIODS, key=lambda p: abs(p - days))
    return await svc.movers(days, limit)


@router.get("/alerts")
async def alerts(
    include_dismissed: bool = False, svc: DashboardService = Depends(_svc)
) -> dict[str, Any]:
    return await svc.alerts(include_dismissed)


@router.post("/alerts/dismiss", status_code=204, response_class=Response)
async def dismiss_alert(body: DismissRequest, svc: DashboardService = Depends(_svc)) -> Response:
    await svc.dismiss_alert(body.key)
    return Response(status_code=204)


@router.post("/alerts/restore", status_code=204, response_class=Response)
async def restore_alerts(svc: DashboardService = Depends(_svc)) -> Response:
    await svc.restore_alerts()
    return Response(status_code=204)


@router.get("/activity")
async def activity(
    limit: int = Query(100, ge=1, le=500), svc: DashboardService = Depends(_svc)
) -> list[dict[str, Any]]:
    return await svc.activity(limit)


@router.get("/value-history")
async def value_history(
    points: int = Query(48, ge=2, le=200), svc: DashboardService = Depends(_svc)
) -> dict[str, Any]:
    return await svc.value_history(points)


@router.get("/quality")
async def quality(
    limit: int = Query(100, ge=1, le=500),
    user: User = Depends(get_current_user),
    svc: DashboardService = Depends(_svc),
) -> dict[str, Any]:
    return await svc.quality(user.role == "admin", limit)
