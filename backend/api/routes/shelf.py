"""Virtual shelf endpoint."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from api.dependencies import get_db
from api.services.shelf_service import MAX_PAGE_SIZE, ShelfService

router = APIRouter(prefix="/collections/{collection_id}/shelf", tags=["shelf"])


@router.get("")
async def get_shelf(
    collection_id: str,
    group_by: str = Query("none", description="none|location|platform|kind|condition"),
    sort: str = Query("title", description="title|year|acquired|recent"),
    q: str | None = Query(None, max_length=200),
    skip: int = Query(0, ge=0),
    limit: int = Query(200, ge=1, le=MAX_PAGE_SIZE),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Owned copies as a flat, grouped, pageable list for the shelf view."""
    return await ShelfService(db).shelf(
        collection_id, group_by=group_by, sort=sort, q=q, skip=skip, limit=limit
    )
