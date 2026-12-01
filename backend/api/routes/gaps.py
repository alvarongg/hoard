"""Collection gaps dashboard: what is missing, how complete, what it would cost."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from api.dependencies import get_db
from api.services.gaps_service import MAX_PAGE_SIZE, SORTS, GapsService

router = APIRouter(prefix="/collections/{collection_id}/gaps", tags=["gaps"])


def _service(db: AsyncSession = Depends(get_db)) -> GapsService:
    return GapsService(db)


@router.get("")
async def gaps_overview(
    collection_id: str, service: GapsService = Depends(_service)
) -> dict[str, Any]:
    """Completeness and estimated completion cost per catalog of the collection."""
    return await service.overview(collection_id)


@router.get("/catalogs/{catalog_id}/missing")
async def missing_items(
    collection_id: str,
    catalog_id: str,
    q: str | None = Query(None, max_length=200),
    sort: str = Query("title"),
    skip: int = Query(0, ge=0),
    limit: int = Query(48, ge=1, le=MAX_PAGE_SIZE),
    service: GapsService = Depends(_service),
) -> dict[str, Any]:
    """Catalog items the collection does not hold yet."""
    return await service.missing(
        collection_id, catalog_id, sort=sort if sort in SORTS else "title", q=q,
        skip=skip, limit=limit,
    )
