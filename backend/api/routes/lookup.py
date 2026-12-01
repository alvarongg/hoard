"""Scanner support: resolve a barcode or OCR text to local catalog items."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from api.dependencies import get_lookup_service
from api.schemas.lookup import LookupMatch, LookupResponse
from api.services.lookup_service import LookupService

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
