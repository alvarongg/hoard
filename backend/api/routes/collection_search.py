"""Search across every owned copy (``/api/my-items/search``)."""

from __future__ import annotations

from datetime import date
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from api.dependencies import get_db
from api.services.collection_search_service import (
    MAX_PAGE_SIZE,
    CollectionSearchService,
    SearchParams,
)

router = APIRouter(prefix="/my-items", tags=["collection-search"])


@router.get("/search")
async def search_my_items(
    q: str | None = Query(None, max_length=200),
    collection: list[str] = Query(default_factory=list),
    kind: list[str] = Query(default_factory=list),
    platform: list[str] = Query(default_factory=list),
    region: list[str] = Query(default_factory=list),
    country: list[str] = Query(default_factory=list),
    year_min: int | None = Query(None, ge=1800, le=2200),
    year_max: int | None = Query(None, ge=1800, le=2200),
    condition: list[str] = Query(default_factory=list),
    parts: list[str] = Query(default_factory=list),
    authenticity: list[str] = Query(default_factory=list),
    to_complete: bool | None = None,
    to_improve: bool | None = None,
    source: list[str] = Query(default_factory=list),
    paid_min: float | None = Query(None, ge=0),
    paid_max: float | None = Query(None, ge=0),
    value_min: float | None = Query(None, ge=0),
    value_max: float | None = Query(None, ge=0),
    acquired_from: date | None = None,
    acquired_to: date | None = None,
    has_photos: bool | None = None,
    has_price: bool | None = None,
    tag: list[str] = Query(default_factory=list),
    sort: str | None = Query(None, description="relevance (default with q) or recent"),
    page: int = Query(1, ge=1),
    page_size: int = Query(24, ge=1, le=MAX_PAGE_SIZE),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    params = SearchParams(
        q=(q or "").strip() or None,
        collection_ids=collection,
        kinds=kind,
        platforms=platform,
        regions=region,
        countries=country,
        year_min=year_min,
        year_max=year_max,
        conditions=condition,
        parts=parts,
        authenticity=authenticity,
        to_complete=to_complete,
        to_improve=to_improve,
        sources=source,
        paid_min=paid_min,
        paid_max=paid_max,
        value_min=value_min,
        value_max=value_max,
        acquired_from=acquired_from,
        acquired_to=acquired_to,
        has_photos=has_photos,
        has_price=has_price,
        tags=tag,
        sort=sort or ("relevance" if (q or "").strip() else "recent"),
        page=page,
        page_size=page_size,
    )
    return await CollectionSearchService(db).search(params)
