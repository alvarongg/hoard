"""In-app notification center (``/api/notifications``)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from api.dependencies import get_db
from api.schemas.notification import NotificationSummary
from api.services.notification_service import (
    DEFAULT_LOAN_DAYS_AHEAD,
    DEFAULT_MAINTENANCE_DAYS_AHEAD,
    NotificationService,
)

router = APIRouter(prefix="/notifications", tags=["notifications"])


def get_notification_service(db: AsyncSession = Depends(get_db)) -> NotificationService:
    return NotificationService(db)


@router.get("", response_model=NotificationSummary)
async def notifications(
    loan_days_ahead: int = Query(DEFAULT_LOAN_DAYS_AHEAD, ge=0, le=365),
    maintenance_days_ahead: int = Query(DEFAULT_MAINTENANCE_DAYS_AHEAD, ge=0, le=365),
    service: NotificationService = Depends(get_notification_service),
) -> NotificationSummary:
    """Overdue/upcoming loans and maintenance, most urgent first."""
    return await service.summary(loan_days_ahead, maintenance_days_ahead)
