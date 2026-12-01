"""Import prices from a local CSV/JSON file (works fully offline)."""

from __future__ import annotations

import json
from typing import Annotated

from fastapi import APIRouter, Depends, Form, HTTPException, UploadFile
from pydantic import ValidationError as PydanticValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from api.auth import require_admin
from api.schemas.price_import import PriceImportOptions, PriceImportReport
from api.services.catalog_search_service import invalidate_cache
from api.services.price_import_service import PriceImportService
from core.database import get_async_session

router = APIRouter(prefix="/price-import", tags=["price-import"])
MAX_UPLOAD_BYTES = 10 * 1024 * 1024


def get_service(session: AsyncSession = Depends(get_async_session)) -> PriceImportService:
    return PriceImportService(session)


def _options(raw: str) -> PriceImportOptions:
    try:
        return PriceImportOptions.model_validate(json.loads(raw or "{}"))
    except (json.JSONDecodeError, PydanticValidationError) as exc:
        raise HTTPException(status_code=422, detail=f"Invalid options: {exc}") from exc


async def _read(file: UploadFile) -> bytes:
    content = await file.read()
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds 10 MB limit")
    return content


@router.post("/preview", response_model=PriceImportReport)
async def preview(
    file: UploadFile,
    options: Annotated[str, Form()] = "{}",
    service: PriceImportService = Depends(get_service),
) -> PriceImportReport:
    """Validate the file and report per-row results without writing anything."""
    return await service.run(
        await _read(file), file.filename or "prices.csv", _options(options), commit=False
    )


@router.post("/commit", response_model=PriceImportReport, dependencies=[Depends(require_admin)])
async def commit(
    file: UploadFile,
    options: Annotated[str, Form()] = "{}",
    service: PriceImportService = Depends(get_service),
) -> PriceImportReport:
    """Write the valid rows to the price history."""
    report = await service.run(
        await _read(file), file.filename or "prices.csv", _options(options), commit=True
    )
    invalidate_cache()
    return report
