"""REST endpoints for catalogs and catalog items."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Response, UploadFile

from api.auth import require_admin
from api.dependencies import (
    get_catalog_search_service,
    get_catalog_service,
    get_csv_import_service,
)
from api.schemas.catalog import (
    IMAGE_TYPES,
    CatalogCreate,
    CatalogItemCreateApi,
    CatalogItemImagesUpdate,
    CatalogItemResponse,
    CatalogItemUpdate,
    CatalogResponse,
    CatalogUpdate,
)
from api.schemas.csv_import import BatchImportResult
from api.schemas.part_type import PartsOverride
from api.services.catalog_search_service import CatalogSearchService
from api.services.catalog_service import CatalogService
from api.services.csv_import_service import CsvImportService

router = APIRouter(prefix="/catalogs", tags=["catalogs"])

#: Writes on the catalog library are admin-only; reads stay open to any user.
_ADMIN = [Depends(require_admin)]

#: Max photos per upload request / max size is enforced per file in the service.
MAX_PHOTOS_PER_REQUEST = 20

#: MIME types accepted for CSV uploads (browsers and Excel differ).
ALLOWED_CSV_TYPES = frozenset(
    {"text/csv", "application/vnd.ms-excel"}
)


# ------------------------------------------------------------------
# Catalogs
# ------------------------------------------------------------------


@router.get("", response_model=list[CatalogResponse])
async def list_catalogs(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    service: CatalogService = Depends(get_catalog_service),
) -> list[CatalogResponse]:
    """List all catalogs with pagination."""
    return await service.list_catalogs(skip=skip, limit=limit)


@router.post("", response_model=CatalogResponse, status_code=201, dependencies=_ADMIN)
async def create_catalog(
    data: CatalogCreate,
    service: CatalogService = Depends(get_catalog_service),
) -> CatalogResponse:
    """Create a new catalog."""
    return await service.create_catalog(data)


@router.get("/{catalog_id}", response_model=CatalogResponse)
async def get_catalog(
    catalog_id: str,
    service: CatalogService = Depends(get_catalog_service),
) -> CatalogResponse:
    """Get a single catalog by id."""
    return await service.get_catalog(catalog_id)


@router.put("/{catalog_id}", response_model=CatalogResponse, dependencies=_ADMIN)
async def update_catalog(
    catalog_id: str,
    data: CatalogUpdate,
    service: CatalogService = Depends(get_catalog_service),
) -> CatalogResponse:
    """Update a catalog."""
    return await service.update_catalog(catalog_id, data)


@router.delete(
    "/{catalog_id}", status_code=204, response_class=Response, dependencies=_ADMIN
)
async def delete_catalog(
    catalog_id: str,
    service: CatalogService = Depends(get_catalog_service),
) -> None:
    """Delete a catalog."""
    await service.delete_catalog(catalog_id)


@router.put("/{catalog_id}/components", dependencies=_ADMIN)
async def put_catalog_components(
    catalog_id: str,
    data: PartsOverride,
    clear_item_overrides: bool = Query(False),
    service: CatalogService = Depends(get_catalog_service),
) -> dict:
    """Admin: set the catalog's default parts for all its items."""
    return await service.set_catalog_components(
        catalog_id, [p.model_dump() for p in data.components], clear_item_overrides
    )


# ------------------------------------------------------------------
# Catalog items (nested under catalog)
# ------------------------------------------------------------------


@router.get("/{catalog_id}/items", response_model=list[CatalogItemResponse])
async def list_catalog_items(
    catalog_id: str,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    service: CatalogService = Depends(get_catalog_service),
) -> list[CatalogItemResponse]:
    """List items for a catalog with pagination."""
    items = await service.list_items(catalog_id, skip=skip, limit=limit)
    return await service.present(items)


@router.post(
    "/{catalog_id}/items",
    response_model=CatalogItemResponse,
    status_code=201,
    dependencies=_ADMIN,
)
async def create_catalog_item(
    catalog_id: str,
    data: CatalogItemCreateApi,
    service: CatalogService = Depends(get_catalog_service),
) -> CatalogItemResponse:
    """Create a new item in a catalog."""
    item = await service.create_item(catalog_id, data)
    return (await service.present([item]))[0]


def _validate_csv_content_type(file: UploadFile) -> None:
    """Reject uploads whose declared MIME type is not a CSV type.

    Raises:
        HTTPException: 422 if the content type is not accepted.
    """
    media_type = (file.content_type or "").split(";")[0].strip().lower()
    if media_type not in ALLOWED_CSV_TYPES:
        raise HTTPException(
            status_code=422,
            detail=(
                f"Content type '{file.content_type}' is not allowed. "
                f"Allowed types: {', '.join(sorted(ALLOWED_CSV_TYPES))}"
            ),
        )


def _validate_csv_size(content: bytes, filename: str) -> None:
    """Reject uploads larger than the import service limit.

    Raises:
        HTTPException: 413 if the file exceeds the maximum size.
    """
    if len(content) > CsvImportService.MAX_FILE_SIZE:
        limit_mb = CsvImportService.MAX_FILE_SIZE // (1024 * 1024)
        raise HTTPException(
            status_code=413,
            detail=(
                f"File '{filename}' exceeds the maximum "
                f"size of {limit_mb} MB"
            ),
        )


@router.post(
    "/{catalog_id}/import-csv", response_model=BatchImportResult, dependencies=_ADMIN
)
async def import_catalog_items_csv(
    catalog_id: str,
    file: UploadFile,
    service: CsvImportService = Depends(get_csv_import_service),
) -> BatchImportResult:
    """Import catalog items from an uploaded CSV file."""
    _validate_csv_content_type(file)
    content = await file.read()
    filename = file.filename or "upload.csv"
    _validate_csv_size(content, filename)
    return await service.import_catalog_items(catalog_id, content, filename)


# ------------------------------------------------------------------
# Catalog items (standalone endpoints)
# ------------------------------------------------------------------

catalog_items_router = APIRouter(
    prefix="/catalog-items", tags=["catalog-items"]
)


@catalog_items_router.get("/search", response_model=list[CatalogItemResponse])
async def search_catalog_items(
    q: str = Query("", description="Search query for item titles"),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    service: CatalogService = Depends(get_catalog_service),
) -> list[CatalogItemResponse]:
    """Search catalog items by title."""
    items = await service.search_items(q, skip=skip, limit=limit)
    return await service.present(items)


@catalog_items_router.get("/{item_id}", response_model=CatalogItemResponse)
async def get_catalog_item(
    item_id: str,
    service: CatalogService = Depends(get_catalog_service),
) -> CatalogItemResponse:
    """Get a single catalog item by id."""
    return (await service.present([await service.get_item(item_id)]))[0]


@catalog_items_router.put(
    "/{item_id}", response_model=CatalogItemResponse, dependencies=_ADMIN
)
async def update_catalog_item(
    item_id: str,
    data: CatalogItemUpdate,
    service: CatalogService = Depends(get_catalog_service),
) -> CatalogItemResponse:
    """Update a catalog item (admin). Edited fields survive re-imports."""
    item = await service.update_item(item_id, data)
    return (await service.present([item]))[0]


@catalog_items_router.delete(
    "/{item_id}", status_code=204, response_class=Response, dependencies=_ADMIN
)
async def delete_catalog_item(
    item_id: str,
    service: CatalogService = Depends(get_catalog_service),
) -> None:
    """Delete a catalog item."""
    await service.delete_item(item_id)


@catalog_items_router.get("/{item_id}/variants")
async def list_catalog_item_variants(
    item_id: str,
    service: CatalogSearchService = Depends(get_catalog_search_service),
) -> list[dict]:
    """Every edition sharing ``related_items_group`` with this item."""
    return await service.variants(item_id)


@catalog_items_router.get("/{item_id}/regional-variants")
async def list_regional_variants(
    item_id: str,
    service: CatalogSearchService = Depends(get_catalog_search_service),
) -> dict:
    """Same product in other regions/languages, with the fields that differ."""
    return await service.regional_variants(item_id)


@catalog_items_router.get("/{item_id}/components")
async def get_catalog_item_components(
    item_id: str,
    service: CatalogService = Depends(get_catalog_service),
) -> dict:
    """Effective component template: item > catalog > sub-category > kind default."""
    return await service.effective_components(item_id)


@catalog_items_router.put("/{item_id}/components", dependencies=_ADMIN)
async def put_catalog_item_components(
    item_id: str,
    data: PartsOverride,
    service: CatalogService = Depends(get_catalog_service),
) -> dict:
    """Admin: replace the item's parts (validated against the part types library)."""
    return await service.set_item_components(
        item_id, [p.model_dump() for p in data.components]
    )


@catalog_items_router.delete("/{item_id}/components", dependencies=_ADMIN)
async def reset_catalog_item_components(
    item_id: str,
    service: CatalogService = Depends(get_catalog_service),
) -> dict:
    """Admin: remove the item override ("restablecer a la plantilla")."""
    return await service.reset_item_components(item_id)


@catalog_items_router.post(
    "/{item_id}/photos",
    response_model=CatalogItemResponse,
    status_code=201,
    dependencies=_ADMIN,
)
async def upload_catalog_item_photos(
    item_id: str,
    files: list[UploadFile],
    image_type: str = Query("photo", alias="type"),
    service: CatalogService = Depends(get_catalog_service),
) -> CatalogItemResponse:
    """Upload one or many photos (admin). Stored offline as WebP."""
    if image_type not in IMAGE_TYPES:
        raise HTTPException(status_code=422, detail=f"Unknown image type '{image_type}'")
    if not files or len(files) > MAX_PHOTOS_PER_REQUEST:
        raise HTTPException(
            status_code=422,
            detail=f"Send between 1 and {MAX_PHOTOS_PER_REQUEST} files",
        )
    blobs = [await f.read() for f in files]
    item = await service.add_photos(item_id, blobs, image_type)
    return (await service.present([item]))[0]


@catalog_items_router.put(
    "/{item_id}/images", response_model=CatalogItemResponse, dependencies=_ADMIN
)
async def replace_catalog_item_images(
    item_id: str,
    data: CatalogItemImagesUpdate,
    service: CatalogService = Depends(get_catalog_service),
) -> CatalogItemResponse:
    """Reorder, delete, set primary (first) and retype photos (admin)."""
    item = await service.replace_images(item_id, data.images)
    return (await service.present([item]))[0]
