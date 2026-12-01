"""REST endpoints for the trash (soft-deleted items)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response

from api.auth import require_admin
from api.dependencies import get_trash_service
from api.schemas.trash import TrashCount, TrashEntityType, TrashEntryResponse, TrashSettings
from api.services.trash_service import TrashEntry, TrashService

router = APIRouter(prefix="/trash", tags=["trash"])
_ADMIN = [Depends(require_admin)]


def _response(entry: TrashEntry) -> TrashEntryResponse:
    return TrashEntryResponse(**entry.__dict__)


@router.get("", response_model=list[TrashEntryResponse])
async def list_trash(
    entity_type: TrashEntityType | None = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    service: TrashService = Depends(get_trash_service),
) -> list[TrashEntryResponse]:
    """List trashed items, newest deletion first."""
    return [_response(e) for e in await service.list_entries(entity_type, skip, limit)]


@router.get("/settings", response_model=TrashSettings)
async def get_trash_settings(service: TrashService = Depends(get_trash_service)) -> TrashSettings:
    """Return the retention setting."""
    return TrashSettings(retention_days=await service.get_retention_days())


@router.put("/settings", response_model=TrashSettings, dependencies=_ADMIN)
async def update_trash_settings(
    data: TrashSettings, service: TrashService = Depends(get_trash_service)
) -> TrashSettings:
    """Set how long trashed items are kept (admin)."""
    return TrashSettings(retention_days=await service.set_retention_days(data.retention_days))


@router.post("/purge-expired", response_model=TrashCount, dependencies=_ADMIN)
async def purge_expired(service: TrashService = Depends(get_trash_service)) -> TrashCount:
    """Delete items trashed longer than the retention period (admin)."""
    return TrashCount(purged=await service.purge_expired())


@router.post("/{entity_type}/{entity_id}/restore", response_model=TrashEntryResponse)
async def restore(
    entity_type: TrashEntityType,
    entity_id: str,
    service: TrashService = Depends(get_trash_service),
) -> TrashEntryResponse:
    """Restore a trashed item."""
    return _response(await service.restore(entity_type, entity_id))


@router.delete("/{entity_type}/{entity_id}", status_code=204, response_class=Response,
               dependencies=_ADMIN)
async def purge(
    entity_type: TrashEntityType,
    entity_id: str,
    service: TrashService = Depends(get_trash_service),
) -> Response:
    """Delete one trashed item for good (admin)."""
    await service.purge(entity_type, entity_id)
    return Response(status_code=204)


@router.delete("", response_model=TrashCount, dependencies=_ADMIN)
async def empty_trash(service: TrashService = Depends(get_trash_service)) -> TrashCount:
    """Empty the trash (admin)."""
    return TrashCount(purged=await service.empty())
