"""Faceted catalog search and the offline image mirror admin endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from api.auth import require_admin
from api.dependencies import get_catalog_image_service, get_catalog_search_service, get_db
from api.services.catalog_image_service import CatalogImageService, mirror_runner
from api.services.catalog_search_service import (
    DEFAULT_FACETS,
    FACETS,
    SORTS,
    CatalogSearchService,
    SearchParams,
)
from api.services.collection_catalog_service import resolve_catalog_ids
from core.config import get_settings
from core.database import async_session_factory

router = APIRouter(prefix="/catalog-search", tags=["catalog-search"])
images_router = APIRouter(
    prefix="/catalog-images",
    tags=["catalog-images"],
    dependencies=[Depends(require_admin)],
)

_ALL_FACETS = (*FACETS, "year", "unlicensed")


_collection_catalog_ids = resolve_catalog_ids


@router.get("/items")
async def search_items(
    q: str = Query("", max_length=200),
    catalog_id: str | None = None,
    collection_id: str | None = Query(
        None,
        description="Only catalogs linked to this collection (or, when it has none, "
        "those of its restricted sub-category)",
    ),
    kind: list[str] = Query(default_factory=list),
    brand: list[str] = Query(default_factory=list),
    region: list[str] = Query(default_factory=list),
    country: list[str] = Query(default_factory=list),
    platform: list[str] = Query(default_factory=list),
    variation: list[str] = Query(default_factory=list),
    publisher: list[str] = Query(default_factory=list),
    developer: list[str] = Query(default_factory=list),
    genre: list[str] = Query(default_factory=list),
    language: list[str] = Query(default_factory=list),
    label: list[str] = Query(default_factory=list),
    format: list[str] = Query(default_factory=list),  # noqa: A002
    year_min: int | None = Query(None, ge=0, le=3000),
    year_max: int | None = Query(None, ge=0, le=3000),
    unlicensed: bool | None = None,
    has_photo: bool | None = Query(None, description="Only items with / without a cover"),
    price_min: float | None = Query(None, ge=0, description="Latest USD price, minimum"),
    price_max: float | None = Query(None, ge=0, description="Latest USD price, maximum"),
    sort: str | None = Query(None, description="relevance (default with q) or title"),
    group_variants: bool = Query(
        False, description="One result per product, regions/languages as variants"),
    prefer_region: str | None = Query(None, max_length=20),
    prefer_language: str | None = Query(None, max_length=20),
    skip: int = Query(0, ge=0),
    limit: int = Query(48, ge=1, le=120),
    facets: str | None = Query(
        None, description="Comma separated facets to count (default: global set)"
    ),
    with_facets: bool = True,
    service: CatalogSearchService = Depends(get_catalog_search_service),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Search items across all catalogs (or one, with ``catalog_id``)."""
    catalog_ids = await _collection_catalog_ids(db, collection_id) if collection_id else ()
    wanted = tuple(f for f in (facets or "").split(",") if f in _ALL_FACETS)
    params = SearchParams(
        q=q.strip(),
        catalog_id=catalog_id,
        catalog_ids=catalog_ids,
        year_min=year_min,
        year_max=year_max,
        unlicensed=unlicensed,
        has_photo=has_photo,
        price_min=price_min,
        price_max=price_max,
        filters={
            "kind": kind, "brand": brand, "region": region, "country": country,
            "platform": platform, "variation": variation, "publisher": publisher,
            "developer": developer, "genre": genre, "language": language,
            "label": label, "format": format,
        },
        sort=sort if sort in SORTS else ("relevance" if q.strip() else "title"),
        group_variants=group_variants,
        prefer_region=prefer_region,
        prefer_language=prefer_language,
        skip=skip,
        limit=limit,
        facets=wanted or DEFAULT_FACETS,
    )
    return await service.search(params, with_facets=with_facets)


@router.get("/suggest")
async def suggest_items(
    q: str = Query("", max_length=200),
    limit: int = Query(8, ge=1, le=20),
    service: CatalogSearchService = Depends(get_catalog_search_service),
) -> list[dict]:
    """Autocomplete titles for the search box (accent- and case-insensitive)."""
    return await service.suggest(q, limit)


# ------------------------------------------------------------------
# Offline image mirror (admin)
# ------------------------------------------------------------------


@images_router.get("/status")
async def mirror_status(
    service: CatalogImageService = Depends(get_catalog_image_service),
) -> dict:
    """Progress (N/M), disk usage and the state of the background job."""
    return {**await service.stats(), "job": mirror_runner.status()}


@images_router.post("/start")
async def mirror_start(
    catalog_id: str | None = None,
    retry_failed: bool = False,
) -> dict:
    """Start or resume mirroring (optionally one catalog / retrying failures)."""
    job = await mirror_runner.start(
        session_factory=async_session_factory,
        upload_dir=get_settings().UPLOAD_DIR,
        catalog_id=catalog_id,
        retry_failed=retry_failed,
    )
    return {"job": job}


@images_router.post("/stop")
async def mirror_stop() -> dict:
    """Ask the running job to stop after the in-flight downloads."""
    mirror_runner.stop()
    return {"job": mirror_runner.status()}


@images_router.get("/failures")
async def mirror_failures(
    limit: int = Query(100, ge=1, le=500),
    service: CatalogImageService = Depends(get_catalog_image_service),
) -> list[dict]:
    """Images that could not be mirrored, with the last error."""
    return await service.failures(limit)
