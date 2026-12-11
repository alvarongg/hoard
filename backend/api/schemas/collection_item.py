"""Pydantic v2 schemas for CollectionItem validation."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from api.schemas._types import Barcode, CurrencyCode, StrUUID
from api.schemas.auto_assign import AutoAssigned
from api.schemas.item_origin import DISPLAY_FIELDS, ItemOrigin, catalog_display_fields
from api.schemas.smart_list import normalize_tags

# ---------------------------------------------------------------------------
# CollectionItem schemas
# ---------------------------------------------------------------------------

VALID_CONDITIONS = Literal[
    "sealed", "mint", "near_mint", "excellent", "good", "fair", "poor"
]
VALID_AUTHENTICITY = Literal["original", "repro", "bootleg"]
#: Fixed "purchase source" options. The first five are marketplaces (a supplier
#: is created on first use); the rest are stored as free text.
PURCHASE_SOURCES = (
    "mercadolibre", "ebay", "amazon", "zenmarket", "facebook_marketplace",
    "physical_store", "fair", "gift", "other",
)
VALID_PURCHASE_SOURCES = Literal[
    "mercadolibre", "ebay", "amazon", "zenmarket", "facebook_marketplace",
    "physical_store", "fair", "gift", "other",
]


class ImprovePart(BaseModel):
    """A part the owner wants to upgrade, with an optional target condition."""

    key: str = Field(..., min_length=1, max_length=50)
    target_condition: VALID_CONDITIONS | None = None


class PartInput(BaseModel):
    """State of one part of an owned copy (advanced mode)."""

    key: str = Field(..., min_length=1, max_length=50)
    is_present: bool = True
    condition: VALID_CONDITIONS | None = None
    condition_notes: str | None = None


class PartsSummary(BaseModel):
    """Computed completeness summary derived from the template roles."""

    code: str
    held: list[str] = Field(default_factory=list)
    missing: list[str] = Field(default_factory=list)
VALID_ACQUISITION_TYPES = Literal["purchase", "gift", "trade", "found", "inherited"]


class CollectionItemBase(BaseModel):
    """Shared fields for CollectionItem create operations."""

    catalog_item_id: str = Field(
        ...,
        description="UUID of the catalog item being added to the collection",
    )
    condition: VALID_CONDITIONS = Field(
        ...,
        description="Physical condition of the item",
    )
    is_complete: bool = Field(
        False,
        description="Whether the item is complete with all parts",
    )
    notes: str | None = Field(
        None,
        description="Optional notes about the item",
    )
    purchase_price: Decimal | None = Field(
        None,
        ge=0,
        description="Purchase price of the item",
    )
    purchase_currency: CurrencyCode = Field(
        "USD",
        max_length=3,
        description="Currency code for the purchase price",
    )
    purchase_date: date | None = Field(
        None,
        description="Date the item was purchased",
    )
    acquisition_type: VALID_ACQUISITION_TYPES | None = Field(
        None,
        description="How the item was acquired",
    )
    storage_location: str | None = Field(
        None,
        max_length=200,
        description="Where the item is stored",
    )
    supplier_id: str | None = Field(
        None,
        description="UUID of the supplier the item was acquired from",
    )
    is_authentic: bool | None = Field(
        None,
        description="Legacy flag (False = not original); prefer ``authenticity``",
    )
    authenticity: VALID_AUTHENTICITY | None = Field(
        None, description="original | repro | bootleg (default original)",
    )
    authenticity_notes: str | None = Field(
        None,
        description="Notes on authenticity / bootleg details",
    )
    country_of_origin: str | None = Field(
        None,
        min_length=2,
        max_length=2,
        description="ISO 3166-1 alpha-2 country where the item was made/sold",
    )
    condition_notes: str | None = Field(
        None,
        description="Free-text notes about the item's condition",
    )
    serial_number: str | None = Field(None, max_length=100, description="Serial number")
    lot_number: str | None = Field(None, max_length=100, description="Production lot / batch")
    region: str | None = Field(
        None, max_length=50, description="Region of this copy (PAL, NTSC-U, NTSC-J...)"
    )
    warranty_expires_on: date | None = Field(None, description="Warranty expiry date")
    custom_fields: dict | None = Field(
        None,
        description="Extra per-item fields (jsonb)",
    )
    tags: list[str] | None = Field(None, description="Free-form labels")

    @field_validator("tags")
    @classmethod
    def _clean_tags(cls, value: list[str] | None) -> list[str] | None:
        return normalize_tags(value)
    barcode: Barcode = Field(None, description="Scanned code of this copy")


class CollectionItemCreate(CollectionItemBase):
    """Schema for adding an item to a collection."""

    purchase_source: VALID_PURCHASE_SOURCES | None = Field(
        None, description="Fixed purchase-source option",
    )
    acquisition_source: str | None = Field(
        None, max_length=200, description="Free-text source (used with 'other')",
    )
    variant_description: str | None = Field(None, max_length=200)
    to_complete: bool = False
    to_improve: bool = False
    improve_parts: list[ImprovePart] | None = None
    parts: list[PartInput] | None = Field(
        None,
        description="Advanced mode: explicit state per template part; "
        "omitted = defaults from the effective template",
    )


class CollectionItemUpdate(BaseModel):
    """Schema for partially updating a collection item.

    All fields are optional so callers can send only the fields they
    want to change.
    """

    condition: VALID_CONDITIONS | None = Field(
        None,
        description="Physical condition of the item",
    )
    is_complete: bool | None = Field(
        None,
        description="Whether the item is complete with all parts",
    )
    notes: str | None = Field(
        None,
        description="Optional notes about the item",
    )
    purchase_price: Decimal | None = Field(
        None,
        ge=0,
        description="Purchase price of the item",
    )
    purchase_currency: CurrencyCode | None = Field(
        None,
        max_length=3,
        description="Currency code for the purchase price",
    )
    current_value_currency: CurrencyCode | None = Field(
        None,
        max_length=3,
        description="Currency code of the current market value",
    )
    purchase_date: date | None = Field(
        None,
        description="Date the item was purchased",
    )
    acquisition_type: VALID_ACQUISITION_TYPES | None = Field(
        None,
        description="How the item was acquired",
    )
    storage_location: str | None = Field(
        None,
        max_length=200,
        description="Where the item is stored",
    )
    supplier_id: str | None = Field(None, description="Supplier UUID")
    location_id: str | None = Field(None, description="Location tree node UUID")
    is_authentic: bool | None = Field(
        None, description="Legacy flag (False = not original)"
    )
    authenticity: VALID_AUTHENTICITY | None = None
    purchase_source: VALID_PURCHASE_SOURCES | None = None
    acquisition_source: str | None = Field(None, max_length=200)
    variant_description: str | None = Field(None, max_length=200)
    catalog_item_id: str | None = Field(
        None, description="Another edition of the same related_items_group",
    )
    to_complete: bool | None = None
    to_improve: bool | None = None
    improve_parts: list[ImprovePart] | None = None
    authenticity_notes: str | None = Field(
        None, description="Notes on authenticity / bootleg details"
    )
    country_of_origin: str | None = Field(
        None, min_length=2, max_length=2, description="ISO-2 country of origin"
    )
    condition_notes: str | None = Field(
        None, description="Free-text notes about the item's condition"
    )
    serial_number: str | None = Field(None, max_length=100, description="Serial number")
    lot_number: str | None = Field(None, max_length=100, description="Production lot / batch")
    region: str | None = Field(
        None, max_length=50, description="Region of this copy (PAL, NTSC-U, NTSC-J...)"
    )
    warranty_expires_on: date | None = Field(None, description="Warranty expiry date")
    custom_fields: dict | None = Field(
        None, description="Extra per-item fields (jsonb)"
    )
    tags: list[str] | None = Field(None, description="Free-form labels")

    @field_validator("tags")
    @classmethod
    def _clean_tags(cls, value: list[str] | None) -> list[str] | None:
        return normalize_tags(value)
    barcode: Barcode = Field(None, description="Scanned code of this copy")


class CollectionItemResponse(BaseModel):
    """Schema returned when reading a collection item."""

    id: StrUUID = Field(..., description="UUID primary key")
    collection_id: StrUUID = Field(..., description="UUID of the parent collection")
    catalog_item_id: StrUUID = Field(..., description="UUID of the catalog item")
    condition: str = Field(..., description="Physical condition of the item")
    is_complete: bool = Field(..., description="Whether the item is complete")
    notes: str | None = Field(None, description="Optional notes")
    purchase_price: Decimal | None = Field(None, description="Purchase price")
    purchase_currency: str = Field("USD", description="Currency code")
    current_value_currency: str = Field("USD", description="Currency of the current value")
    purchase_date: date | None = Field(None, description="Purchase date")
    acquisition_type: str | None = Field(None, description="Acquisition type")
    storage_location: str | None = Field(None, description="Storage location")
    location_id: StrUUID | None = Field(None, description="Location tree node UUID")
    supplier_id: StrUUID | None = Field(None, description="Supplier UUID")
    is_authentic: bool = Field(True, description="Whether authentic")
    authenticity: str = Field("original", description="original | repro | bootleg")
    acquisition_source: str | None = Field(None, description="Free-text source")
    variant_description: str | None = Field(None, description="Edition notes")
    storage_position: str | None = None
    to_complete: bool = Field(False, description="Show the 'Incompleto' badge")
    to_improve: bool = Field(False, description="Show the 'A mejorar' badge")
    improve_parts: list[ImprovePart] | None = None
    parts_summary: PartsSummary | None = None
    primary_image_path: str | None = Field(
        None, description="Relative upload path of the primary owned photo"
    )
    collection_ids: list[str] = Field(
        default_factory=list, description="Every collection holding this copy"
    )
    from_wishlist: bool = Field(
        False, description="Acquired from a wishlist entry"
    )
    supplier_name: str | None = None
    sub_category_id: StrUUID | None = Field(
        None, description="Sub-category of the catalog item (selects the custom fields)"
    )
    authenticity_notes: str | None = Field(None, description="Authenticity notes")
    country_of_origin: str | None = Field(None, description="ISO-2 country")
    condition_notes: str | None = Field(None, description="Condition notes")
    serial_number: str | None = Field(None, description="Serial number")
    lot_number: str | None = Field(None, description="Production lot / batch")
    region: str | None = Field(None, description="Region of this copy")
    warranty_expires_on: date | None = Field(None, description="Warranty expiry date")
    custom_fields: dict | None = Field(None, description="Extra fields")
    tags: list[str] | None = Field(None, description="Free-form labels")
    barcode: str | None = Field(None, description="Scanned EAN-13 code of this copy")
    catalog_title: str | None = Field(
        None, description="Resolved title of the linked catalog item"
    )
    catalog_name: str | None = Field(
        None, description="Name of the catalog the item belongs to"
    )
    catalog_cover_image_url: str | None = Field(
        None, description="Cover of the linked catalog item (offline copy when mirrored)"
    )
    catalog_cover_fallback_url: str | None = Field(
        None, description="Remote original of a mirrored cover (retry on error)"
    )
    origin: ItemOrigin | None = Field(
        None, description="Category, platform, region and year of the catalog item"
    )
    auto_assigned: list[AutoAssigned] = Field(
        default_factory=list,
        description="Catalogs / sub-categories linked to the collection by this call",
    )
    created_at: datetime = Field(..., description="Creation timestamp")
    updated_at: datetime = Field(..., description="Last update timestamp")

    model_config = ConfigDict(from_attributes=True)

    @model_validator(mode="before")
    @classmethod
    def _resolve_catalog(cls, data):
        """Populate catalog_title/catalog_name from the loaded relationship.

        Accepts an ORM object (from_attributes) and returns a dict so we can
        add derived fields without mutating the SQLAlchemy instance.
        """
        if isinstance(data, dict):
            return data
        catalog_item = getattr(data, "catalog_item", None)
        if catalog_item is None:
            return data
        fields = {
            c: getattr(data, c)
            for c in cls.model_fields
            if c not in ("catalog_title", "catalog_name", *DISPLAY_FIELDS)
            and hasattr(data, c)
        }
        fields["catalog_title"] = getattr(catalog_item, "title", None)
        catalog = getattr(catalog_item, "catalog", None)
        fields["catalog_name"] = getattr(catalog, "name", None) if catalog else None
        fields.update(catalog_display_fields(data, catalog_item))
        return fields
