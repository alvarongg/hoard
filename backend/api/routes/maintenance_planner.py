"""Maintenance planner endpoints: list/calendar views and completion."""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query

from api.dependencies import get_maintenance_service
from api.schemas.maintenance import (
    MaintenanceComplete,
    MaintenanceCompleteResult,
    MaintenanceEntry,
)
from api.services.maintenance_service import MaintenanceService

router = APIRouter(tags=["maintenance"])


@router.get("/maintenance", response_model=list[MaintenanceEntry])
async def list_maintenance_entries(
    state: str = Query("pending", description="pending | overdue | done | all"),
    start: date | None = Query(None, description="Due on/after"),
    end: date | None = Query(None, description="Due on/before"),
    service: MaintenanceService = Depends(get_maintenance_service),
) -> list[MaintenanceEntry]:
    """Maintenance across all items, for the list and calendar views."""
    return await service.list_entries(state, start, end)


@router.post("/maintenance/{schedule_id}/complete", response_model=MaintenanceCompleteResult)
async def complete_maintenance(
    schedule_id: str,
    body: MaintenanceComplete | None = None,
    service: MaintenanceService = Depends(get_maintenance_service),
) -> MaintenanceCompleteResult:
    """Mark done; recurring schedules automatically create the next date."""
    return await service.complete(schedule_id, body or MaintenanceComplete())
