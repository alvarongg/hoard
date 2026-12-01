"""REST endpoints for tags and smart lists."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.ext.asyncio import AsyncSession

from api.auth import get_current_user
from api.dependencies import get_db
from api.models.user import User
from api.schemas.smart_list import (
    SmartListCreate,
    SmartListResponse,
    SmartListUpdate,
    TagCount,
)
from api.services.smart_list_service import SmartListService, tag_counts

router = APIRouter(tags=["smart-lists"])


def _service(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
) -> SmartListService:
    return SmartListService(db, user.id)


@router.get("/tags", response_model=list[TagCount])
async def list_tags(db: AsyncSession = Depends(get_db)) -> list[TagCount]:
    """Every tag in use with its count."""
    return [TagCount(tag=t, count=n) for t, n in await tag_counts(db)]


@router.get("/smart-lists", response_model=list[SmartListResponse])
async def list_smart_lists(
    service: SmartListService = Depends(_service),
) -> list[SmartListResponse]:
    """The current user's smart lists."""
    return await service.list()  # type: ignore[return-value]


@router.post("/smart-lists", response_model=SmartListResponse, status_code=201)
async def create_smart_list(
    data: SmartListCreate, service: SmartListService = Depends(_service)
) -> SmartListResponse:
    """Save a filter as a smart list."""
    return await service.create(data)  # type: ignore[return-value]


@router.put("/smart-lists/{list_id}", response_model=SmartListResponse)
async def update_smart_list(
    list_id: str, data: SmartListUpdate, service: SmartListService = Depends(_service)
) -> SmartListResponse:
    """Edit a smart list."""
    return await service.update(list_id, data)  # type: ignore[return-value]


@router.delete("/smart-lists/{list_id}", status_code=204, response_class=Response)
async def delete_smart_list(
    list_id: str, service: SmartListService = Depends(_service)
) -> Response:
    """Delete a smart list."""
    await service.delete(list_id)
    return Response(status_code=204)


@router.get("/smart-lists/{list_id}/items")
async def run_smart_list(
    list_id: str,
    page: int = Query(1, ge=1),
    page_size: int = Query(24, ge=1, le=100),
    service: SmartListService = Depends(_service),
) -> dict[str, Any]:
    """Items matching the smart list (same payload as ``/my-items/search``)."""
    return await service.run(list_id, page, page_size)
