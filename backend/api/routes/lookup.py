"""Scanner support: resolve a barcode or OCR text to local catalog items."""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Query

from api.dependencies import get_lookup_service, get_lookup_values_service
from api.schemas.lookup import ExistingValue, LookupMatch, LookupResponse
from api.services.lookup_service import LookupService
from api.services.lookup_values_service import MAX_VALUES, LookupValuesService

router = APIRouter(prefix="/lookup", tags=["lookup"])


@router.get("", response_model=LookupResponse)
async def lookup_code(
    code: str = Query(..., min_length=1, max_length=64, description="Scanned code"),
    service: LookupService = Depends(get_lookup_service),
) -> LookupResponse:
    """Propose catalog items matching an EAN/UPC/ISBN code (local data only)."""
    return await service.by_code(code)


@router.get("/title", response_model=list[LookupMatch])
async def lookup_title(
    q: str = Query(..., min_length=1, max_length=200, description="Title text (OCR)"),
    service: LookupService = Depends(get_lookup_service),
) -> list[LookupMatch]:
    """Propose catalog items whose title contains the given words."""
    return await service.by_title(q)


ValueField = Literal[
    "maintenance_type", "accessory_category", "collection_theme",
    "manufacturer", "publisher", "developer", "variation", "brand",
]


@router.get("/values", response_model=list[ExistingValue])
async def lookup_values(
    field: ValueField = Query(..., description="Allow-listed free-text field"),
    q: str = Query("", max_length=100, description="Prefix filter (case-insensitive)"),
    limit: int = Query(MAX_VALUES, ge=1, le=MAX_VALUES),
    service: LookupValuesService = Depends(get_lookup_values_service),
) -> list[ExistingValue]:
    """List the distinct values already stored for ``field`` (most used first)."""
    return await service.values(field, q, limit)
