"""Faceted catalog search and the offline image mirror admin endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from api.auth import require_admin
from api.dependencies import get_catalog_image_service, get_catalog_search_service
from api.services.catalog_image_service import CatalogImageService, mirror_runner
from api.services.catalog_search_service import (
    DEFAULT_FACETS,
    FACETS,
    SORTS,
    CatalogSearchService,
    SearchParams,
)
from core.config import get_settings
from core.database import async_session_factory

router = APIRouter(prefix="/catalog-search", tags=["catalog-search"])
images_router = APIRouter(
    prefix="/catalog-images",
    tags=["catalog-images"],
    dependencies=[Depends(require_admin)],
)

_ALL_FACETS = (*FACETS, "year", "unlicensed")


@router.get("/items")
async def search_items(
    q: str = Query("", max_length=200),
    catalog_id: str | None = None,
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
    sort: str = Query("title"),
    skip: int = Query(0, ge=0),
    limit: int = Query(48, ge=1, le=120),
    facets: str | None = Query(
        None, description="Comma separated facets to count (default: global set)"
    ),
    with_facets: bool = True,
    service: CatalogSearchService = Depends(get_catalog_search_service),
) -> dict:
    """Search items across all catalogs (or one, with ``catalog_id``)."""
    wanted = tuple(f for f in (facets or "").split(",") if f in _ALL_FACETS)
    params = SearchParams(
        q=q.strip(),
        catalog_id=catalog_id,
        year_min=year_min,
        year_max=year_max,
        unlicensed=unlicensed,
        filters={
            "kind": kind, "brand": brand, "region": region, "country": country,
            "platform": platform, "variation": variation, "publisher": publisher,
            "developer": developer, "genre": genre, "language": language,
            "label": label, "format": format,
        },
        sort=sort if sort in SORTS else "title",
        skip=skip,
        limit=limit,
        facets=wanted or DEFAULT_FACETS,
    )
    return await service.search(params, with_facets=with_facets)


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
