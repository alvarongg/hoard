"""SQLAlchemy models."""

from api.models.accessory import AccessoryStock, ItemAccessory, ItemComponent
from api.models.app_setting import AppSetting
from api.models.audit_log import AuditLog, SavedFilter
from api.models.base import Base, TimestampMixin, UUIDMixin
from api.models.catalog import Catalog, CatalogItem
from api.models.catalog_image import CatalogImage
from api.models.category import MainCategory, SubCategory
from api.models.category_field_schema import CategoryFieldSchema
from api.models.collection import (
    Collection,
    CollectionCatalog,
    CollectionItem,
    CollectionItemMembership,
)
from api.models.consumable import Consumable, ConsumableMovement
from api.models.dashboard import DismissedAlert
from api.models.fx import FxManualRate, FxRate
from api.models.image import ItemImage
from api.models.item_attachment import ItemAttachment
from api.models.item_relation import ItemRelation
from api.models.loan import ItemLoan
from api.models.location import AuditEntry, AuditSession, Location
from api.models.maintenance import MaintenanceLink, MaintenanceMaterial, MaintenanceSchedule
from api.models.part_type import PartType
from api.models.pending import PendingCompletion
from api.models.price_history import CatalogPriceHistory
from api.models.price_watch import (
    PriceDailyEntry,
    PriceObservation,
    PriceWatch,
    PriceWatchConfigVersion,
)
from api.models.standard_component import StandardComponent
from api.models.supplier import Supplier
from api.models.transaction import ItemTransaction
from api.models.user import ApiToken, User
from api.models.wishlist import WishlistItem, WishlistItemCollection, WishlistSighting

__all__ = [
    "AuditEntry",
    "AuditSession",
    "Location",
    "AccessoryStock",
    "ApiToken",
    "AppSetting",
    "AuditLog",
    "Base",
    "Catalog",
    "CatalogImage",
    "CatalogItem",
    "CatalogPriceHistory",
    "CategoryFieldSchema",
    "Collection",
    "CollectionCatalog",
    "CollectionItem",
    "CollectionItemMembership",
    "DismissedAlert",
    "FxManualRate",
    "FxRate",
    "ItemAccessory",
    "ItemAttachment",
    "ItemComponent",
    "ItemImage",
    "ItemRelation",
    "ItemLoan",
    "ItemTransaction",
    "MainCategory",
    "MaintenanceLink",
    "MaintenanceMaterial",
    "MaintenanceSchedule",
    "Consumable",
    "ConsumableMovement",
    "PartType",
    "PendingCompletion",
    "PriceObservation",
    "PriceWatch",
    "PriceWatchConfigVersion",
    "PriceDailyEntry",
    "User",
    "StandardComponent",
    "SubCategory",
    "SavedFilter",
    "Supplier",
    "TimestampMixin",
    "UUIDMixin",
    "WishlistItem",
    "WishlistItemCollection",
    "WishlistSighting",
]

# Hide trashed rows from every ORM SELECT (see core/soft_delete.py).
from core import soft_delete as _soft_delete  # noqa: E402,F401
