"""FastAPI dependency injection factories for services."""

from collections.abc import AsyncGenerator

from fastapi import Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from api.services.accessory_service import AccessoryService
from api.services.audit_service import AuditService
from api.services.backup_service import BackupService
from api.services.catalog_image_service import CatalogImageService
from api.services.catalog_import_service import CatalogImportService
from api.services.catalog_library_service import (
    CatalogLibraryService,
    CatalogSource,
    LocalCatalogSource,
    RemoteCatalogSource,
)
from api.services.catalog_search_service import CatalogSearchService
from api.services.catalog_service import CatalogService
from api.services.category_service import CategoryService
from api.services.collection_catalog_service import CollectionCatalogService
from api.services.collection_item_service import CollectionItemService
from api.services.collection_service import CollectionService
from api.services.collection_stats_service import CollectionStatsService
from api.services.consumable_photo_service import ConsumablePhotoService
from api.services.consumable_service import ConsumableService
from api.services.contributed_image_service import ContributedImageService
from api.services.csv_import_service import CsvImportService
from api.services.currency_adapter import CurrencyConverter
from api.services.export_service import ExportService
from api.services.field_schema_service import FieldSchemaService
from api.services.image_service import ImageService
from api.services.insurance_report_service import InsuranceReportService
from api.services.inventory_audit_service import InventoryAuditService
from api.services.item_attachment_service import ItemAttachmentService
from api.services.item_component_service import ItemComponentService
from api.services.item_parts_service import ItemPartsService
from api.services.item_relation_service import ItemRelationService
from api.services.json_import_service import JsonImportService
from api.services.label_service import LabelService
from api.services.loan_service import LoanService
from api.services.location_service import LocationService
from api.services.lookup_service import LookupService
from api.services.lookup_values_service import LookupValuesService
from api.services.maintenance_service import MaintenanceService
from api.services.ownership_service import OwnershipService
from api.services.part_type_service import PartTypeService
from api.services.pending_service import PendingService
from api.services.price_history_service import PriceHistoryService
from api.services.pricecharting_service import PriceChartingService
from api.services.quick_add_service import QuickAddService
from api.services.roi_service import RoiService
from api.services.search_service import SearchService
from api.services.stats_service import StatsService
from api.services.supplier_service import SupplierService
from api.services.transaction_service import TransactionService
from api.services.trash_service import TrashService
from api.services.wishlist_service import WishlistService
from core.config import Settings, get_settings
from core.currencies import normalize_currency
from core.database import get_async_session


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Provide an async database session."""
    async for session in get_async_session():
        yield session


def get_category_service(
    db: AsyncSession = Depends(get_db),
) -> CategoryService:
    """Provide a CategoryService instance."""
    return CategoryService(db)


def get_catalog_service(
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> CatalogService:
    """Provide a CatalogService instance."""
    return CatalogService(db, settings.UPLOAD_DIR)


def get_catalog_search_service(
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> CatalogSearchService:
    """Provide a CatalogSearchService instance."""
    return CatalogSearchService(db, settings.UPLOAD_DIR)


def get_catalog_image_service(
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> CatalogImageService:
    """Provide a CatalogImageService instance."""
    return CatalogImageService(db, settings.UPLOAD_DIR)


def get_collection_service(
    db: AsyncSession = Depends(get_db),
) -> CollectionService:
    """Provide a CollectionService instance."""
    return CollectionService(db)


def get_collection_stats_service(
    db: AsyncSession = Depends(get_db),
) -> CollectionStatsService:
    """Provide a CollectionStatsService instance."""
    return CollectionStatsService(db)


def get_collection_item_service(
    db: AsyncSession = Depends(get_db),
) -> CollectionItemService:
    """Provide a CollectionItemService instance."""
    return CollectionItemService(db)


def get_csv_import_service(
    db: AsyncSession = Depends(get_db),
) -> CsvImportService:
    """Provide a CsvImportService instance."""
    return CsvImportService(db)


def get_image_service(
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ImageService:
    """Provide an ImageService instance."""
    return ImageService(db, settings.UPLOAD_DIR)


def get_supplier_service(
    db: AsyncSession = Depends(get_db),
) -> SupplierService:
    """Provide a SupplierService instance."""
    return SupplierService(db)


def get_wishlist_service(
    db: AsyncSession = Depends(get_db),
) -> WishlistService:
    """Provide a WishlistService instance."""
    return WishlistService(db)


def get_item_component_service(
    db: AsyncSession = Depends(get_db),
) -> ItemComponentService:
    """Provide an ItemComponentService instance."""
    return ItemComponentService(db)


def get_search_service(
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> SearchService:
    """Provide a SearchService instance."""
    return SearchService(db, settings)


def get_price_history_service(
    db: AsyncSession = Depends(get_db),
) -> PriceHistoryService:
    """Provide a PriceHistoryService instance."""
    return PriceHistoryService(db)


def get_transaction_service(
    db: AsyncSession = Depends(get_db),
) -> TransactionService:
    """Provide a TransactionService instance."""
    return TransactionService(db)


def get_stats_service(
    db: AsyncSession = Depends(get_db),
) -> StatsService:
    """Provide a StatsService instance."""
    return StatsService(db)


def get_accessory_service(
    db: AsyncSession = Depends(get_db),
) -> AccessoryService:
    """Provide an AccessoryService instance."""
    return AccessoryService(db)


def get_export_service(
    db: AsyncSession = Depends(get_db),
) -> ExportService:
    """Provide an ExportService instance."""
    return ExportService(db)


def get_json_import_service(
    db: AsyncSession = Depends(get_db),
) -> JsonImportService:
    """Provide a JsonImportService instance."""
    return JsonImportService(db)


def get_catalog_import_service(
    db: AsyncSession = Depends(get_db),
) -> CatalogImportService:
    """Provide a CatalogImportService instance."""
    return CatalogImportService(db)


def get_catalog_library_service(
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> CatalogLibraryService:
    """Provide a CatalogLibraryService backed by the remote URL when set,
    otherwise the local library dir."""
    if settings.CATALOG_LIBRARY_URL and not settings.OFFLINE_MODE:
        source: CatalogSource = RemoteCatalogSource(
            settings.CATALOG_LIBRARY_URL,
            settings.catalog_library_allowed_hosts_list,
        )
    else:
        source = LocalCatalogSource(settings.CATALOG_LIBRARY_DIR)
    return CatalogLibraryService(CatalogImportService(db), source)


def get_backup_service(
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> BackupService:
    """Provide a BackupService instance."""
    return BackupService(db, settings.BACKUP_DIR, settings.DATABASE_URL)


def get_collection_catalog_service(
    db: AsyncSession = Depends(get_db),
) -> CollectionCatalogService:
    """Provide a CollectionCatalogService instance."""
    return CollectionCatalogService(db)


def get_quick_add_service(
    db: AsyncSession = Depends(get_db),
) -> QuickAddService:
    """Provide a QuickAddService instance."""
    return QuickAddService(db)


def get_ownership_service(
    db: AsyncSession = Depends(get_db),
) -> OwnershipService:
    """Provide an OwnershipService instance."""
    return OwnershipService(db)


def get_maintenance_service(
    db: AsyncSession = Depends(get_db),
) -> MaintenanceService:
    """Provide a MaintenanceService instance."""
    return MaintenanceService(db)


def get_pending_service(
    db: AsyncSession = Depends(get_db),
) -> PendingService:
    """Provide a PendingService instance."""
    return PendingService(db)


def get_pricecharting_service(
    db: AsyncSession = Depends(get_db),
) -> PriceChartingService:
    """Provide a PriceChartingService (global price tracking; never fetches)."""
    return PriceChartingService(db)


def get_item_parts_service(
    db: AsyncSession = Depends(get_db),
) -> ItemPartsService:
    """Provide an ItemPartsService instance."""
    return ItemPartsService(db)


def get_part_type_service(db: AsyncSession = Depends(get_db)) -> PartTypeService:
    """Provide a PartTypeService instance."""
    return PartTypeService(db)


def get_item_attachment_service(
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ItemAttachmentService:
    """Provide an ItemAttachmentService (documents under ``UPLOAD_DIR/_private``)."""
    return ItemAttachmentService(db, settings.UPLOAD_DIR, settings.ATTACHMENT_MAX_MB)


def get_item_relation_service(
    db: AsyncSession = Depends(get_db),
) -> ItemRelationService:
    """Provide an ItemRelationService instance."""
    return ItemRelationService(db)


def get_loan_service(
    db: AsyncSession = Depends(get_db),
) -> LoanService:
    """Provide a LoanService instance."""
    return LoanService(db)
def get_trash_service(db: AsyncSession = Depends(get_db)) -> TrashService:
    """Provide a TrashService instance."""
    return TrashService(db)
def get_location_service(db: AsyncSession = Depends(get_db)) -> LocationService:
    """Provide a LocationService instance."""
    return LocationService(db)


def get_label_service(db: AsyncSession = Depends(get_db)) -> LabelService:
    """Provide a LabelService instance."""
    return LabelService(db)


def get_audit_service(db: AsyncSession = Depends(get_db)) -> AuditService:
    """Provide an AuditService instance."""
    return AuditService(db)


def get_inventory_audit_service(db: AsyncSession = Depends(get_db)) -> InventoryAuditService:
    """Provide an InventoryAuditService (location audits)."""
    return InventoryAuditService(db)


def get_field_schema_service(db: AsyncSession = Depends(get_db)) -> FieldSchemaService:
    """Provide a FieldSchemaService instance."""
    return FieldSchemaService(db)
def get_lookup_service(db: AsyncSession = Depends(get_db)) -> LookupService:
    """Provide a LookupService instance."""
    return LookupService(db)
def get_lookup_values_service(db: AsyncSession = Depends(get_db)) -> LookupValuesService:
    """Provide a LookupValuesService instance."""
    return LookupValuesService(db)


def get_report_converter(
    db: AsyncSession = Depends(get_db),
    currency: str = Query("USD", min_length=3, max_length=3),
) -> CurrencyConverter:
    """Provide the FX adapter targeting the requested report currency (any ISO 4217)."""
    try:
        code = normalize_currency(currency)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return CurrencyConverter(db, code)


def get_roi_service(
    db: AsyncSession = Depends(get_db),
    converter: CurrencyConverter = Depends(get_report_converter),
) -> RoiService:
    """Provide a RoiService instance."""
    return RoiService(db, converter)


def get_insurance_report_service(
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
    converter: CurrencyConverter = Depends(get_report_converter),
) -> InsuranceReportService:
    """Provide an InsuranceReportService instance."""
    return InsuranceReportService(db, settings.UPLOAD_DIR, converter)


def get_contributed_image_service(
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ContributedImageService:
    """Provide the service that stores pictures uploaded by the extension."""
    return ContributedImageService(
        db, settings.UPLOAD_DIR, settings.EXTENSION_IMAGE_MAX_MB * 1024 * 1024
    )


def get_consumable_service(db: AsyncSession = Depends(get_db)) -> ConsumableService:
    """Provide a ConsumableService instance."""
    return ConsumableService(db)


def get_consumable_photo_service(
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ConsumablePhotoService:
    """Provide a ConsumablePhotoService (photos under ``UPLOAD_DIR/_private``)."""
    return ConsumablePhotoService(db, settings.UPLOAD_DIR)
