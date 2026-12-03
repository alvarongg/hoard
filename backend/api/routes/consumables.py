"""REST endpoints for the consumables stock, its movements and photo."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response, UploadFile
from fastapi.responses import FileResponse

from api.dependencies import get_consumable_photo_service, get_consumable_service
from api.schemas.consumable import (
    CategoriesResponse,
    ConsumableCreate,
    ConsumableResponse,
    ConsumableSummary,
    ConsumableUpdate,
    MovementCreate,
    MovementResponse,
)
from api.services.consumable_photo_service import ConsumablePhotoService
from api.services.consumable_service import ConsumableService

router = APIRouter(prefix="/consumables", tags=["consumables"])

_PHOTO_HEADERS = {"Content-Security-Policy": "sandbox", "X-Content-Type-Options": "nosniff"}


@router.get("", response_model=list[ConsumableResponse])
async def list_consumables(
    search: str | None = Query(None, max_length=200),
    category: str | None = Query(None, max_length=100),
    location_id: str | None = Query(None),
    low_only: bool = Query(False),
    expiry: str | None = Query(None, pattern="^(expired|expiring|any)$"),
    sort: str = Query("name", pattern="^(name|expiry)$"),
    skip: int = Query(0, ge=0),
    limit: int = Query(200, ge=1, le=500),
    service: ConsumableService = Depends(get_consumable_service),
) -> list[ConsumableResponse]:
    """List consumables with search, category/location filters and low-stock filter."""
    rows = await service.list(
        search=search, category=category, location_id=location_id,
        low_only=low_only, expiry=expiry, sort=sort, skip=skip, limit=limit,
    )
    return await service.to_responses(rows)


@router.get("/summary", response_model=ConsumableSummary)
async def consumables_summary(
    service: ConsumableService = Depends(get_consumable_service),
) -> ConsumableSummary:
    """Totals and the consumables at or below their minimum stock."""
    return await service.summary()


@router.get("/categories", response_model=CategoriesResponse)
async def consumable_categories(
    service: ConsumableService = Depends(get_consumable_service),
) -> CategoriesResponse:
    """Default categories plus the custom ones in use."""
    return CategoriesResponse(
        categories=await service.categories(), counts=await service.category_counts()
    )


@router.post("", response_model=ConsumableResponse, status_code=201)
async def create_consumable(
    data: ConsumableCreate,
    service: ConsumableService = Depends(get_consumable_service),
) -> ConsumableResponse:
    return await service.to_response(await service.create(data))


@router.get("/{consumable_id}", response_model=ConsumableResponse)
async def get_consumable(
    consumable_id: str,
    service: ConsumableService = Depends(get_consumable_service),
) -> ConsumableResponse:
    return await service.to_response(await service.get(consumable_id))


@router.put("/{consumable_id}", response_model=ConsumableResponse)
async def update_consumable(
    consumable_id: str,
    data: ConsumableUpdate,
    service: ConsumableService = Depends(get_consumable_service),
) -> ConsumableResponse:
    return await service.to_response(await service.update(consumable_id, data))


@router.delete("/{consumable_id}", status_code=204, response_class=Response)
async def delete_consumable(
    consumable_id: str,
    service: ConsumableService = Depends(get_consumable_service),
) -> None:
    """Soft delete; maintenance tasks keep their material snapshot."""
    await service.delete(consumable_id)


@router.post("/{consumable_id}/restore", response_model=ConsumableResponse)
async def restore_consumable(
    consumable_id: str,
    service: ConsumableService = Depends(get_consumable_service),
) -> ConsumableResponse:
    return await service.to_response(await service.restore(consumable_id))


@router.get("/{consumable_id}/movements", response_model=list[MovementResponse])
async def list_movements(
    consumable_id: str,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    service: ConsumableService = Depends(get_consumable_service),
) -> list[MovementResponse]:
    """Stock history, newest first."""
    return await service.list_movements(consumable_id, skip=skip, limit=limit)


@router.post("/{consumable_id}/movements", response_model=MovementResponse, status_code=201)
async def add_movement(
    consumable_id: str,
    data: MovementCreate,
    service: ConsumableService = Depends(get_consumable_service),
) -> MovementResponse:
    """Register an entry, an exit or an adjustment (``quantity`` = new level)."""
    return await service.add_movement(consumable_id, data)


@router.put("/{consumable_id}/photo", response_model=ConsumableResponse)
async def upload_photo(
    consumable_id: str,
    file: UploadFile,
    photos: ConsumablePhotoService = Depends(get_consumable_photo_service),
    service: ConsumableService = Depends(get_consumable_service),
) -> ConsumableResponse:
    return await service.to_response(await photos.set_photo(consumable_id, file))


@router.delete("/{consumable_id}/photo", response_model=ConsumableResponse)
async def delete_photo(
    consumable_id: str,
    photos: ConsumablePhotoService = Depends(get_consumable_photo_service),
    service: ConsumableService = Depends(get_consumable_service),
) -> ConsumableResponse:
    return await service.to_response(await photos.remove_photo(consumable_id))


@router.get("/{consumable_id}/photo")
async def get_photo(
    consumable_id: str,
    photos: ConsumablePhotoService = Depends(get_consumable_photo_service),
) -> FileResponse:
    path, mime = await photos.photo_file(consumable_id)
    return FileResponse(path, media_type=mime, headers=_PHOTO_HEADERS)
