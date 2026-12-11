"""Pydantic v2 schemas for Wishlist items and Sightings."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from api.schemas._loaded import loaded_attr
from api.schemas._types import CurrencyCode, StrUUID
from api.schemas.auto_assign import AutoAssigned
from api.schemas.collection_item import CollectionItemCreate
from api.schemas.item_origin import DISPLAY_FIELDS, ItemOrigin, catalog_display_fields
from core.image_roles import count_unassigned

# ---------------------------------------------------------------------------
# Allowed values
# ---------------------------------------------------------------------------

VALID_URGENCY = frozenset({"low", "medium", "high", "critical"})
VALID_DECISIONS = frozenset({"buy", "pass", "wait", "negotiate"})
#: Same vocabulary as owned copies (collection_item.VALID_CONDITIONS).
VALID_CONDITION_VALUES = frozenset(
    {"sealed", "mint", "near_mint", "excellent", "good", "fair", "poor"}
)
#: Old wishlist vocabulary still accepted on input and mapped to the item enum.
LEGACY_CONDITIONS = {"new": "sealed", "like_new": "mint", "acceptable": "fair"}
VALID_CONTACT_METHODS = frozenset({"email", "phone", "message", "in_person"})


def normalize_condition(value: str | None) -> str | None:
    """Map legacy values to the item enum; reject anything else with a clear message."""
    if value is None:
        return None
    clean = LEGACY_CONDITIONS.get(value.strip().lower(), value.strip().lower())
    if clean not in VALID_CONDITION_VALUES:
        allowed = ", ".join(sorted(VALID_CONDITION_VALUES))
        raise ValueError(f"condition must be one of: {allowed}")
    return clean


def normalize_contact_method(value: str | None) -> str | None:
    """Validate the contact method against the closed vocabulary."""
    if value is None:
        return None
    clean = value.strip().lower()
    if clean not in VALID_CONTACT_METHODS:
        allowed = ", ".join(sorted(VALID_CONTACT_METHODS))
        raise ValueError(f"contact_method must be one of: {allowed}")
    return clean


class _ConditionInput(BaseModel):
    """Mixin validating wishlist condition fields on write schemas only."""

    @field_validator("desired_condition", "desired_condition_min", "condition", check_fields=False)
    @classmethod
    def _check_condition(cls, value: str | None) -> str | None:
        return normalize_condition(value)


class _ContactInput(BaseModel):
    """Mixin validating the sighting contact method on write schemas only."""

    @field_validator("contact_method", check_fields=False)
    @classmethod
    def _check_contact(cls, value: str | None) -> str | None:
        return normalize_contact_method(value)


# ---------------------------------------------------------------------------
# WishlistItem schemas
# ---------------------------------------------------------------------------


class WishlistItemBase(BaseModel):
    """Shared fields for WishlistItem create/read operations."""

    desired_condition: str | None = Field(
        None,
        max_length=50,
        description="Desired condition (sealed, mint, near_mint, excellent, good, fair, poor)",
    )
    desired_condition_min: str | None = Field(
        None,
        max_length=50,
        description="Minimum acceptable condition",
    )
    must_be_complete: bool = Field(
        True,
        description="Whether the item must be complete",
    )
    desired_completeness_description: str | None = Field(
        None,
        description="Description of desired completeness requirements",
    )
    max_price: Decimal | None = Field(
        None,
        ge=0,
        decimal_places=2,
        description="Maximum price willing to pay",
    )
    currency: CurrencyCode = Field(
        "USD",
        max_length=3,
        description="ISO 4217 currency code",
    )
    specific_variant_required: bool = Field(
        False,
        description="Whether a specific variant is required",
    )
    variant_description: str | None = Field(
        None,
        max_length=200,
        description="Description of the required variant",
    )
    priority: int = Field(
        3,
        ge=1,
        le=5,
        description="Priority from 1 (highest) to 5 (lowest)",
    )
    urgency: str = Field(
        "medium",
        max_length=50,
        description="Urgency level: low, medium, high, or critical",
    )
    notes: str | None = Field(
        None,
        description="General notes about the wishlist item",
    )
    search_notes: str | None = Field(
        None,
        description="Notes to help with searching",
    )
    tags: list[str] | None = Field(
        None,
        description="Tags for categorization and filtering",
    )
    is_active: bool = Field(
        True,
        description="Whether this wishlist item is actively being sought",
    )

    @field_validator("urgency")
    @classmethod
    def _validate_urgency(cls, value: str) -> str:
        """Validate urgency is one of the allowed values."""
        if value not in VALID_URGENCY:
            allowed = ", ".join(sorted(VALID_URGENCY))
            raise ValueError(f"urgency must be one of: {allowed}")
        return value


class WishlistItemCreate(_ConditionInput, WishlistItemBase):
    """Schema for creating a new wishlist item."""

    collection_id: StrUUID = Field(
        ...,
        description="UUID of the collection this item is for",
    )
    catalog_item_id: StrUUID = Field(
        ...,
        description="UUID of the catalog item being wished for",
    )
    collection_ids: list[StrUUID] | None = Field(
        None,
        description="Extra collections this entry is sought for (registered once)",
    )


class WishlistItemUpdate(_ConditionInput):
    """Schema for partially updating a wishlist item.

    All fields are optional so callers can send only the fields they
    want to change.
    """

    desired_condition: str | None = Field(
        None,
        max_length=50,
        description="Desired condition",
    )
    desired_condition_min: str | None = Field(
        None,
        max_length=50,
        description="Minimum acceptable condition",
    )
    must_be_complete: bool | None = Field(
        None,
        description="Whether the item must be complete",
    )
    desired_completeness_description: str | None = Field(
        None,
        description="Description of desired completeness requirements",
    )
    max_price: Decimal | None = Field(
        None,
        ge=0,
        decimal_places=2,
        description="Maximum price willing to pay",
    )
    currency: CurrencyCode | None = Field(
        None,
        max_length=3,
        description="ISO 4217 currency code",
    )
    specific_variant_required: bool | None = Field(
        None,
        description="Whether a specific variant is required",
    )
    variant_description: str | None = Field(
        None,
        max_length=200,
        description="Description of the required variant",
    )
    priority: int | None = Field(
        None,
        ge=1,
        le=5,
        description="Priority from 1 (highest) to 5 (lowest)",
    )
    urgency: str | None = Field(
        None,
        max_length=50,
        description="Urgency level",
    )
    notes: str | None = Field(
        None,
        description="General notes",
    )
    search_notes: str | None = Field(
        None,
        description="Notes to help with searching",
    )
    tags: list[str] | None = Field(
        None,
        description="Tags for categorization",
    )
    is_active: bool | None = Field(
        None,
        description="Whether this item is actively being sought",
    )
    collection_ids: list[StrUUID] | None = Field(
        None,
        description="Replace the collections this entry is sought for (min. one)",
    )

    @field_validator("urgency")
    @classmethod
    def _validate_urgency(cls, value: str | None) -> str | None:
        """Validate urgency is one of the allowed values."""
        if value is not None and value not in VALID_URGENCY:
            allowed = ", ".join(sorted(VALID_URGENCY))
            raise ValueError(f"urgency must be one of: {allowed}")
        return value


class BestOffer(BaseModel):
    """Cheapest current reading among the price watches of a wishlist item."""

    watch_id: StrUUID
    price: Decimal
    currency: str | None = None
    stock_status: str | None = None
    stock_quantity: int | None = None
    domain: str | None = None
    last_read_at: datetime | None = None


class SightingComparison(BaseModel):
    """Shop price vs PriceCharting of the same condition (% relative to the reference)."""

    pct: float | None = None
    verdict: str | None = None


class LowestSighting(BaseModel):
    """Lowest latest-reading price among the item's shop watches (PriceCharting excluded)."""

    price: float
    currency: str | None = None
    price_usd: float | None = None
    currency_assumed: bool = False
    condition: str | None = None
    completeness: str | None = None
    stock: str | None = None
    stock_quantity: int | None = None
    watch_id: StrUUID
    store: str | None = None
    domain: str | None = None
    url: str | None = None
    read_at: datetime | None = None
    comparison: SightingComparison | None = None


class PriceChartingReference(BaseModel):
    """Only price reference when the item was never sighted in a shop."""

    price: float
    currency: str = "USD"
    condition: str
    read_at: date | None = None
    url: str | None = None


class WishlistOwnership(BaseModel):
    """Whether the user already owns this catalog item (or another edition)."""

    state: str = Field(
        "none",
        description="owned (same catalog item) | edition (same group) | none",
    )
    collection_item_id: str | None = Field(
        None, description="Owned copy (same item) or the other-edition copy"
    )
    in_collection: bool = Field(
        False, description="The owned copy already belongs to the wishlist's collection"
    )
    edition_label: str | None = Field(
        None, description="Region / variation of the other edition owned"
    )
    edition_catalog_item_id: str | None = None


class WishlistCollectionRef(BaseModel):
    """A destination collection of a wishlist entry (chip)."""

    id: StrUUID
    name: str


class WishlistAcquireExisting(BaseModel):
    """Add an already-owned copy to the wishlist's collection."""

    collection_item_id: StrUUID


class WishlistItemResponse(WishlistItemBase):
    """Schema returned when reading a wishlist item."""

    id: StrUUID = Field(..., description="UUID primary key")
    collection_id: StrUUID = Field(..., description="UUID of the collection")
    catalog_item_id: StrUUID = Field(..., description="UUID of the catalog item")
    is_acquired: bool = Field(False, description="Whether the item has been acquired")
    acquired_date: date | None = Field(None, description="Date the item was acquired")
    acquired_collection_item_id: StrUUID | None = Field(
        None, description="UUID of the resulting collection item"
    )
    collection_ids: list[StrUUID] = Field(
        default_factory=list, description="Every collection this entry is sought for"
    )
    collections: list[WishlistCollectionRef] = Field(
        default_factory=list, description="Destination collections (id + name)"
    )
    catalog_title: str | None = Field(None, description="Title of the catalog item")
    catalog_cover_image_url: str | None = Field(
        None, description="Cover of the catalog item (offline copy when mirrored)"
    )
    catalog_cover_fallback_url: str | None = Field(
        None, description="Remote original of a mirrored cover (retry on error)"
    )
    origin: ItemOrigin | None = Field(
        None, description="Category, platform, region and year of the catalog item"
    )
    ownership: WishlistOwnership | None = Field(
        None, description="Ownership of this item / other editions"
    )
    pending_images: int = Field(
        0, description="Pictures of the catalog item still waiting to be classified"
    )
    best_offer: BestOffer | None = Field(
        None, description="Best current price among the item's price watches (list only)"
    )
    last_read_at: datetime | None = Field(
        None, description="Most recent price reading of any watch (list only)"
    )
    lowest_sighting: LowestSighting | None = Field(
        None, description="Lowest latest shop reading with its state, stock and store"
    )
    pricecharting_reference: PriceChartingReference | None = Field(
        None, description="PriceCharting price, only when no shop has sighted the item"
    )
    catalog_id: StrUUID | None = Field(None, description="Catalog that holds the item")
    auto_assigned: list[AutoAssigned] = Field(
        default_factory=list,
        description="Catalogs / sub-categories linked to collections by this call",
    )
    created_at: datetime = Field(..., description="Creation timestamp")
    updated_at: datetime = Field(..., description="Last update timestamp")

    model_config = ConfigDict(from_attributes=True)

    @model_validator(mode="before")
    @classmethod
    def _resolve_catalog(cls, data):
        """Fill catalog_title / cover from the relationship when it is loaded."""
        if isinstance(data, dict):
            return data
        catalog_item = loaded_attr(data, "catalog_item")
        derived = ("catalog_title", *DISPLAY_FIELDS, "pending_images", "catalog_id")
        extras = ("best_offer", "last_read_at", "lowest_sighting", "pricecharting_reference")
        fields = {
            c: getattr(data, c)
            for c in cls.model_fields
            if c not in derived and c not in extras and hasattr(data, c)
        }
        fields["collection_ids"] = list(getattr(data, "collection_ids", None) or [])
        fields["collections"] = list(getattr(data, "collections", None) or [])
        fields["best_offer"] = getattr(data, "best_offer", None)
        fields["last_read_at"] = getattr(data, "last_read_at", None)
        fields["lowest_sighting"] = getattr(data, "lowest_sighting", None)
        fields["pricecharting_reference"] = getattr(data, "pricecharting_reference", None)
        fields["catalog_title"] = getattr(catalog_item, "title", None)
        fields.update(catalog_display_fields(data, catalog_item))
        fields["catalog_id"] = getattr(catalog_item, "catalog_id", None)
        fields["pending_images"] = count_unassigned(getattr(catalog_item, "images", None))
        return fields


# ---------------------------------------------------------------------------
# Price aggregates schema
# ---------------------------------------------------------------------------


class PriceAggregates(BaseModel):
    """Aggregated price statistics from sightings."""

    avg_price: Decimal | None = Field(None, description="Average price from sightings")
    min_price: Decimal | None = Field(None, description="Minimum price seen")
    max_price: Decimal | None = Field(None, description="Maximum price seen")
    total_sightings: int = Field(0, description="Total number of sightings")
    available_sightings: int = Field(
        0, description="Number of sightings with items available"
    )


# ---------------------------------------------------------------------------
# WishlistItem detail with aggregates
# ---------------------------------------------------------------------------


class WishlistItemDetail(WishlistItemResponse):
    """Wishlist item response with price aggregates."""

    price_aggregates: PriceAggregates = Field(
        default_factory=PriceAggregates,
        description="Aggregated price statistics",
    )


# ---------------------------------------------------------------------------
# Wishlist acquire schema
# ---------------------------------------------------------------------------


class WishlistAcquire(BaseModel):
    """Schema for marking a wishlist item as acquired."""

    acquired_collection_item_id: StrUUID | None = Field(
        None,
        description=(
            "UUID of the collection item of this acquisition; omit it to only mark the "
            "wish as acquired without linking any collection item"
        ),
    )


class WishlistAcquireAndAdd(BaseModel):
    """Create a collection item from a wishlist item ("ya lo conseguí").

    The collection and catalog item are taken from the wishlist item; the
    collection_item payload's catalog_item_id is ignored/overridden.
    """

    collection_item: CollectionItemCreate = Field(
        ..., description="Collection-item data to create"
    )
    collection_id: StrUUID | None = Field(
        None,
        description="Destination collection (one of the entry's); defaults to the primary",
    )
    remove_from_wishlist: bool = Field(
        False,
        description="If true, deactivate the wishlist item after acquiring",
    )


# ---------------------------------------------------------------------------
# Sighting schemas
# ---------------------------------------------------------------------------


class SightingBase(BaseModel):
    """Shared fields for Sighting create/read operations."""

    sighted_at: datetime | None = Field(
        None,
        description="When the item was sighted",
    )
    supplier_id: StrUUID | None = Field(
        None,
        description="UUID of the supplier where sighted",
    )
    location_description: str | None = Field(
        None,
        max_length=500,
        description="Description of the location",
    )
    url: str | None = Field(
        None,
        max_length=1000,
        description="URL to the listing",
    )
    price: Decimal = Field(
        ...,
        ge=0,
        decimal_places=2,
        description="Price of the item at sighting",
    )
    currency: CurrencyCode = Field(
        "USD",
        max_length=3,
        description="ISO 4217 currency code",
    )
    condition: str | None = Field(
        None,
        max_length=50,
        description="Condition of the item",
    )
    is_complete: bool | None = Field(
        None,
        description="Whether the item is complete",
    )
    description: str | None = Field(
        None,
        description="Description of the sighting",
    )
    image_urls: list[str] | None = Field(
        None,
        description="URLs to images of the item",
    )
    is_available: bool = Field(
        True,
        description="Whether the item is still available",
    )
    quantity_available: int = Field(
        1,
        ge=0,
        description="Number of items available",
    )
    last_checked_at: datetime | None = Field(
        None,
        description="When availability was last checked",
    )
    contacted: bool = Field(
        False,
        description="Whether the seller has been contacted",
    )
    contacted_at: datetime | None = Field(
        None,
        description="When the seller was contacted",
    )
    contact_method: str | None = Field(
        None,
        max_length=50,
        description="Method of contact: email, phone, message, in_person",
    )
    response_notes: str | None = Field(
        None,
        description="Notes from seller response",
    )
    decision: str | None = Field(
        None,
        max_length=50,
        description="Decision: buy, pass, wait, negotiate",
    )
    decision_notes: str | None = Field(
        None,
        description="Notes about the decision",
    )
    decision_date: date | None = Field(
        None,
        description="Date the decision was made",
    )

    @field_validator("decision")
    @classmethod
    def _validate_decision(cls, value: str | None) -> str | None:
        """Validate decision is one of the allowed values."""
        if value is not None and value not in VALID_DECISIONS:
            allowed = ", ".join(sorted(VALID_DECISIONS))
            raise ValueError(f"decision must be one of: {allowed}")
        return value


class SightingCreate(_ConditionInput, _ContactInput, SightingBase):
    """Schema for creating a new sighting."""

    wishlist_item_id: StrUUID = Field(
        ...,
        description="UUID of the wishlist item being sighted",
    )


class SightingBody(_ConditionInput, _ContactInput, SightingBase):
    """Schema for sighting creation body (without wishlist_item_id in body)."""

    pass


class SightingUpdate(_ConditionInput, _ContactInput):
    """Schema for partially updating a sighting.

    All fields are optional so callers can send only the fields they
    want to change.
    """

    sighted_at: datetime | None = Field(None, description="When the item was sighted")
    supplier_id: StrUUID | None = Field(
        None, description="UUID of the supplier where sighted"
    )
    location_description: str | None = Field(
        None, max_length=500, description="Description of the location"
    )
    url: str | None = Field(None, max_length=1000, description="URL to the listing")
    price: Decimal | None = Field(
        None, ge=0, decimal_places=2, description="Price of the item"
    )
    currency: CurrencyCode | None = Field(
        None, max_length=3, description="ISO 4217 currency code"
    )
    condition: str | None = Field(None, max_length=50, description="Condition")
    is_complete: bool | None = Field(None, description="Whether complete")
    description: str | None = Field(None, description="Description")
    image_urls: list[str] | None = Field(None, description="Image URLs")
    is_available: bool | None = Field(None, description="Whether available")
    quantity_available: int | None = Field(
        None, ge=0, description="Number available"
    )
    last_checked_at: datetime | None = Field(
        None, description="When last checked"
    )
    contacted: bool | None = Field(None, description="Whether contacted")
    contacted_at: datetime | None = Field(None, description="When contacted")
    contact_method: str | None = Field(None, max_length=50, description="Contact method")
    response_notes: str | None = Field(None, description="Response notes")
    decision: str | None = Field(None, max_length=50, description="Decision")
    decision_notes: str | None = Field(None, description="Decision notes")
    decision_date: date | None = Field(None, description="Decision date")

    @field_validator("decision")
    @classmethod
    def _validate_decision(cls, value: str | None) -> str | None:
        """Validate decision is one of the allowed values."""
        if value is not None and value not in VALID_DECISIONS:
            allowed = ", ".join(sorted(VALID_DECISIONS))
            raise ValueError(f"decision must be one of: {allowed}")
        return value


class SightingResponse(SightingBase):
    """Schema returned when reading a sighting."""

    id: StrUUID = Field(..., description="UUID primary key")
    wishlist_item_id: StrUUID = Field(
        ..., description="UUID of the wishlist item"
    )
    created_at: datetime = Field(..., description="Creation timestamp")

    model_config = ConfigDict(from_attributes=True)
