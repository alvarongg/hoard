"""REST endpoints for the change history."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status

from api.auth import get_current_user
from api.dependencies import get_audit_service
from api.models.user import User
from api.schemas.audit import AuditEntryResponse
from api.services.audit_service import AuditService

router = APIRouter(prefix="/audit", tags=["audit"])


@router.get("", response_model=list[AuditEntryResponse])
async def list_audit(
    entity_type: str | None = Query(None),
    entity_id: str | None = Query(None),
    actor: str | None = Query(None, description="Filter by username (admin log)"),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    user: User = Depends(get_current_user),
    service: AuditService = Depends(get_audit_service),
) -> list[AuditEntryResponse]:
    """History of one item (any user) or the global log (admin only)."""
    if entity_id is None and user.role != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admin only")
    rows = await service.list_entries(
        entity_type=entity_type, entity_id=entity_id, actor_name=actor, skip=skip, limit=limit
    )
    return [AuditEntryResponse.model_validate(r) for r in rows]
