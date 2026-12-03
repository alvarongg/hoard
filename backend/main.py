"""H.O.A.R.D. API — FastAPI application entry point."""

import asyncio
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from api.auth import get_current_user, require_admin
from api.routes.accessories import router as accessories_router
from api.routes.audit import router as audit_router
from api.routes.auth import public_router as auth_public_router
from api.routes.auth import router as auth_router
from api.routes.backups import router as backups_router
from api.routes.catalog_library import import_router as catalog_import_router
from api.routes.catalog_library import router as catalog_library_router
from api.routes.catalog_search import images_router as catalog_images_router
from api.routes.catalog_search import router as catalog_search_router
from api.routes.catalogs import catalog_items_router
from api.routes.catalogs import router as catalogs_router
from api.routes.categories import router as categories_router
from api.routes.categories import subcategories_router
from api.routes.collection_search import router as collection_search_router
from api.routes.collection_wipe import router as collection_wipe_router
from api.routes.collections import items_router as collection_items_router
from api.routes.collections import router as collections_router
from api.routes.collector_workflow import (
    catalog_items_router as cw_catalog_items_router,
)
from api.routes.collector_workflow import (
    collections_router as cw_collections_router,
)
from api.routes.collector_workflow import (
    maintenance_router as cw_maintenance_router,
)
from api.routes.collector_workflow import (
    pending_router as cw_pending_router,
)
from api.routes.collector_workflow import (
    suppliers_router as cw_suppliers_router,
)
from api.routes.consumables import router as consumables_router
from api.routes.dashboard import router as dashboard_router
from api.routes.export import router as export_router
from api.routes.extension_images import router as extension_images_router
from api.routes.field_schemas import router as field_schemas_router
from api.routes.fx import router as fx_router
from api.routes.gaps import router as gaps_router
from api.routes.images import images_router, item_images_router
from api.routes.import_data import router as import_router
from api.routes.item_attachments import attachments_router, item_attachments_router
from api.routes.item_components import (
    collection_items_router as item_components_collection_router,
)
from api.routes.item_components import item_components_router
from api.routes.item_copies import router as item_copies_router
from api.routes.item_relations import relations_router
from api.routes.loans import router as loans_router
from api.routes.locations import audits_router as audits_router
from api.routes.locations import qr_router as qr_router
from api.routes.locations import resolve_router as resolve_router
from api.routes.locations import router as locations_router
from api.routes.lookup import router as lookup_router
from api.routes.maintenance_planner import router as maintenance_planner_router
from api.routes.notifications import router as notifications_router
from api.routes.part_types import router as part_types_router
from api.routes.price_history import router as price_history_router
from api.routes.price_import import router as price_import_router
from api.routes.price_watches import ext_router as extension_router
from api.routes.price_watches import router as price_watches_router
from api.routes.reports import router as reports_router
from api.routes.search import router as search_router
from api.routes.shelf import router as shelf_router
from api.routes.sightings import router as sightings_router
from api.routes.smart_lists import router as smart_lists_router
from api.routes.stats import router as stats_router
from api.routes.suppliers import router as suppliers_router
from api.routes.transactions import router as transactions_router
from api.routes.trash import router as trash_router
from api.routes.users import router as users_router
from api.routes.wishlist import router as wishlist_router
from core.config import get_settings
from core.exception_handlers import (
    duplicate_handler,
    file_validation_handler,
    not_found_handler,
    restore_failed_handler,
    service_unavailable_handler,
    validation_handler,
)
from core.exceptions import (
    DuplicateError,
    FileValidationError,
    NotFoundError,
    RestoreFailedError,
    ToolUnavailableError,
    ValidationError,
)
from core.static import PublicUploadFiles

settings = get_settings()


async def _fx_loop() -> None:
    """Keep exchange rates fresh: backfill once, then refresh every 6 hours."""
    from api.services.fx_service import FxService
    from core.database import async_session_factory

    while True:
        try:
            async with async_session_factory() as session:
                svc = FxService(session)
                if await svc.online_enabled():  # opt-in provider, never in OFFLINE_MODE
                    if await svc.needs_backfill():
                        await svc.backfill()
                    await svc.refresh_latest()
        except asyncio.CancelledError:
            raise
        except Exception:  # provider down: retry on the next cycle
            logging.getLogger(__name__).warning("FX refresh failed", exc_info=True)
        await asyncio.sleep(6 * 3600)


async def _mirror_retry_loop() -> None:
    """Re-run the image mirror for rate-limited / transient failures that are due."""
    from api.services.catalog_image_service import retry_due_images

    while True:
        await asyncio.sleep(300)
        try:
            await retry_due_images()
        except asyncio.CancelledError:
            raise
        except Exception:
            logging.getLogger(__name__).warning("mirror retry loop failed", exc_info=True)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Create missing tables and the first admin before serving requests."""
    from api.services.catalog_image_service import kick_mirror, mirror_runner
    from core.bootstrap import ensure_admin, ensure_schema
    from core.currency_backfill import start_currency_backfill
    from core.database import async_session_factory, engine
    from core.reference_data import ensure_reference_data
    from core.variant_backfill import start_background_backfill

    await ensure_schema(engine)
    variants = start_background_backfill(engine)
    currencies = start_currency_backfill(async_session_factory)
    async with async_session_factory() as session:
        await ensure_admin(session)
        await ensure_reference_data(session)
        try:
            from api.services.pricecharting_service import PriceChartingService

            await PriceChartingService(session).backfill()
        except Exception:  # never block startup on the tracking backfill
            logging.getLogger(__name__).warning("PriceCharting backfill failed", exc_info=True)
    task = asyncio.create_task(_fx_loop())
    # Resume a half-done image mirror (pending rows survive restarts).
    resume = asyncio.create_task(kick_mirror())
    retry_loop = asyncio.create_task(_mirror_retry_loop())
    try:
        yield
    finally:
        mirror_runner.stop()
        variants.cancel()
        currencies.cancel()
        resume.cancel()
        retry_loop.cancel()
        task.cancel()


app = FastAPI(
    title="H.O.A.R.D. API",
    version="0.1.0",
    description="Hobby Organization, Archive & Registry Database",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register domain exception handlers
app.add_exception_handler(NotFoundError, not_found_handler)
app.add_exception_handler(DuplicateError, duplicate_handler)
app.add_exception_handler(ValidationError, validation_handler)
app.add_exception_handler(FileValidationError, file_validation_handler)
app.add_exception_handler(ToolUnavailableError, service_unavailable_handler)
app.add_exception_handler(RestoreFailedError, restore_failed_handler)


# Register routers
# Public: login/logout only. Everything else requires a session or API token.
app.include_router(auth_public_router, prefix="/api")
_AUTH = [Depends(get_current_user)]
app.include_router(auth_router, prefix="/api", dependencies=_AUTH)
app.include_router(users_router, prefix="/api", dependencies=_AUTH)
app.include_router(fx_router, prefix="/api", dependencies=_AUTH)
app.include_router(part_types_router, prefix="/api", dependencies=_AUTH)
app.include_router(price_watches_router, prefix="/api", dependencies=_AUTH)
app.include_router(extension_router, prefix="/api", dependencies=_AUTH)
app.include_router(extension_images_router, prefix="/api", dependencies=_AUTH)
app.include_router(lookup_router, prefix="/api", dependencies=_AUTH)
app.include_router(categories_router, prefix="/api", dependencies=_AUTH)
app.include_router(subcategories_router, prefix="/api", dependencies=_AUTH)
app.include_router(catalogs_router, prefix="/api", dependencies=_AUTH)
app.include_router(catalog_items_router, prefix="/api", dependencies=_AUTH)
app.include_router(catalog_search_router, prefix="/api", dependencies=_AUTH)
app.include_router(catalog_images_router, prefix="/api", dependencies=_AUTH)
app.include_router(collections_router, prefix="/api", dependencies=_AUTH)
app.include_router(collection_items_router, prefix="/api", dependencies=_AUTH)
app.include_router(item_copies_router, prefix="/api", dependencies=_AUTH)
app.include_router(item_images_router, prefix="/api", dependencies=_AUTH)
app.include_router(images_router, prefix="/api", dependencies=_AUTH)
app.include_router(suppliers_router, prefix="/api", dependencies=_AUTH)
app.include_router(wishlist_router, prefix="/api", dependencies=_AUTH)
app.include_router(sightings_router, prefix="/api", dependencies=_AUTH)
app.include_router(item_components_collection_router, prefix="/api", dependencies=_AUTH)
app.include_router(item_components_router, prefix="/api", dependencies=_AUTH)
app.include_router(search_router, prefix="/api", dependencies=_AUTH)
app.include_router(price_history_router, prefix="/api", dependencies=_AUTH)
app.include_router(price_import_router, prefix="/api", dependencies=_AUTH)
app.include_router(transactions_router, prefix="/api", dependencies=_AUTH)
app.include_router(stats_router, prefix="/api", dependencies=_AUTH)
app.include_router(reports_router, prefix="/api", dependencies=_AUTH)
app.include_router(dashboard_router, prefix="/api", dependencies=_AUTH)
app.include_router(collection_search_router, prefix="/api", dependencies=_AUTH)
app.include_router(gaps_router, prefix="/api", dependencies=_AUTH)
app.include_router(shelf_router, prefix="/api", dependencies=_AUTH)
app.include_router(accessories_router, prefix="/api", dependencies=_AUTH)
app.include_router(consumables_router, prefix="/api", dependencies=_AUTH)
app.include_router(export_router, prefix="/api", dependencies=_AUTH)
app.include_router(import_router, prefix="/api", dependencies=_AUTH)
app.include_router(catalog_library_router, prefix="/api", dependencies=_AUTH)
app.include_router(catalog_import_router, prefix="/api", dependencies=_AUTH)
app.include_router(
    backups_router, prefix="/api", dependencies=[Depends(get_current_user), Depends(require_admin)]
)
app.include_router(collection_wipe_router, prefix="/api", dependencies=_AUTH)
app.include_router(cw_collections_router, prefix="/api", dependencies=_AUTH)
app.include_router(cw_catalog_items_router, prefix="/api", dependencies=_AUTH)
app.include_router(cw_suppliers_router, prefix="/api", dependencies=_AUTH)
app.include_router(cw_maintenance_router, prefix="/api", dependencies=_AUTH)
app.include_router(cw_pending_router, prefix="/api", dependencies=_AUTH)
app.include_router(item_attachments_router, prefix="/api", dependencies=_AUTH)
app.include_router(attachments_router, prefix="/api", dependencies=_AUTH)
app.include_router(relations_router, prefix="/api", dependencies=_AUTH)
app.include_router(loans_router, prefix="/api", dependencies=_AUTH)
app.include_router(maintenance_planner_router, prefix="/api", dependencies=_AUTH)
app.include_router(notifications_router, prefix="/api", dependencies=_AUTH)
app.include_router(trash_router, prefix="/api", dependencies=_AUTH)
app.include_router(audit_router, prefix="/api", dependencies=_AUTH)
app.include_router(smart_lists_router, prefix="/api", dependencies=_AUTH)
app.include_router(field_schemas_router, prefix="/api", dependencies=_AUTH)
app.include_router(locations_router, prefix="/api", dependencies=_AUTH)
app.include_router(qr_router, prefix="/api", dependencies=_AUTH)
app.include_router(resolve_router, prefix="/api", dependencies=_AUTH)
app.include_router(audits_router, prefix="/api", dependencies=_AUTH)


@app.get("/health")
async def health() -> dict[str, str]:
    """Return a simple health check response."""
    return {"status": "ok"}


# Serve uploaded images via StaticFiles (Nginx handles this in production)
_upload_path = Path(settings.UPLOAD_DIR)
if _upload_path.is_dir():
    app.mount("/uploads", PublicUploadFiles(directory=str(_upload_path)), name="uploads")
