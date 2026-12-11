"""Pydantic v2 schemas for Catalog and CatalogItem validation."""

from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from api.schemas._types import Barcode, CountryCode, LanguageCode, RegionCode, StrUUID
from core.text_clean import clean_optional_title, clean_title


class ExternalLink(BaseModel):
    site: str = Field(..., min_length=1, max_length=30)
    url: str = Field(..., min_length=1, max_length=2000)
    verified: bool = False

    @field_validator("url")
    @classmethod
    def _http_only(cls, v: str) -> str:
        if not v.lower().startswith(("http://", "https://")):
            raise ValueError("url must be http(s)")
        return v


# ---------------------------------------------------------------------------
# Catalog schemas
# ---------------------------------------------------------------------------


class CatalogBase(BaseModel):
    """Shared fields for Catalog create/update operations."""

    name: str = Field(
        ...,
        min_length=1,
        max_length=200,
        description="Display name of the catalog",
    )
    description: str | None = Field(
        None,
        max_length=5000,
        description="Optional description of the catalog",
    )
    is_active: bool = Field(
        True,
        description="Whether the catalog is active",
    )
    kind: str | None = Field(None, max_length=30, description="Catalog kind (format v2)")
    brand: str | None = Field(None, max_length=200, description="Brand / label / publisher")
    platform: str | None = Field(None, max_length=100, description="Commercial platform")
    media: str | None = Field(None, max_length=30, description="Physical media")
    components: list[dict] | None = Field(None, description="Default component template")


class CatalogCreate(CatalogBase):
    """Schema for creating a new catalog."""

    sub_category_id: str = Field(
        ...,
        min_length=1,
        max_length=36,
        description="UUID of the parent sub-category",
    )


class CatalogUpdate(BaseModel):
    """Schema for partially updating a catalog.

    All fields are optional so callers can send only the fields they
    want to change.
    """

    name: str | None = Field(
        None,
        min_length=1,
        max_length=200,
        description="Display name of the catalog",
    )
    description: str | None = Field(
        None,
        max_length=5000,
        description="Optional description of the catalog",
    )
    is_active: bool | None = Field(
        None,
        description="Whether the catalog is active",
    )
    kind: str | None = Field(None, max_length=30)
    brand: str | None = Field(None, max_length=200)
    platform: str | None = Field(None, max_length=100)
    media: str | None = Field(None, max_length=30)
    components: list[dict] | None = None


class CatalogResponse(CatalogBase):
    """Schema returned when reading a catalog."""

    id: StrUUID = Field(..., description="UUID primary key")
    sub_category_id: StrUUID = Field(
        ..., description="UUID of the parent sub-category"
    )
    total_items: int = Field(0, description="Number of items in the catalog")
    sources: list[dict] | None = Field(None, description="Data provenance (format v2.1)")
    source_name: str | None = None
    source_url: str | None = None
    is_official: bool = Field(False, description="Loaded from the official library")
    created_at: datetime = Field(..., description="Creation timestamp")
    updated_at: datetime = Field(..., description="Last update timestamp")

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# CatalogItem schemas
# ---------------------------------------------------------------------------


class CatalogItemBase(BaseModel):
    """Shared fields for CatalogItem create/update operations."""

    title: str = Field(
        ...,
        min_length=1,
        max_length=500,
        description="Title of the catalog item",
    )
    subtitle: str | None = Field(
        None,
        max_length=500,
        description="Optional subtitle",
    )
    description: str | None = Field(
        None,
        max_length=10000,
        description="Optional detailed description",
    )
    release_date: date | None = Field(
        None,
        description="Release or publication date",
    )
    manufacturer: str | None = Field(
        None,
        max_length=200,
        description="Manufacturer name",
    )
    publisher: str | None = Field(
        None,
        max_length=200,
        description="Publisher name",
    )
    developer: str | None = Field(
        None,
        max_length=200,
        description="Developer name",
    )
    brand: str | None = Field(
        None,
        max_length=200,
        description="Brand name",
    )
    language: str | None = Field(
        None,
        max_length=50,
        description="Primary language",
    )
    region: str | None = Field(
        None,
        max_length=50,
        description="Region code (e.g., NTSC, PAL)",
    )
    rarity: str | None = Field(
        None,
        max_length=50,
        description="Rarity classification",
    )
    custom_fields: dict = Field(
        default_factory=dict,
        description="Arbitrary key-value metadata",
    )
    cover_image_url: str | None = Field(
        None,
        max_length=1000,
        description="URL to the cover image",
    )
    release_year: int | None = Field(
        None, ge=1000, le=2200, description="First release year (filterable)"
    )
    country: str | None = Field(
        None, max_length=100, description="Country of publication (music/books)"
    )
    components: list[dict] | None = Field(
        None, description="Per-item override of the catalog component template"
    )
    barcode: Barcode = Field(
        None, description="EAN-13/UPC/ISBN code (stored as canonical EAN-13)"
    )

    @field_validator("title")
    @classmethod
    def _title_must_not_be_blank(cls, value: str) -> str:
        """Reject titles made only of whitespace characters."""
        if not value.strip():
            raise ValueError("title must not be empty or whitespace-only")
        return clean_title(value) or value


class CatalogItemCreate(CatalogItemBase):
    """Schema for creating a new catalog item."""

    catalog_id: str = Field(
        ...,
        min_length=1,
        max_length=36,
        description="UUID of the parent catalog",
    )


class CatalogItemCreateApi(CatalogItemCreate):
    """Create payload of the REST API: language, region and country are validated.

    Importers keep using :class:`CatalogItemCreate`, which stays tolerant of the
    free vocabulary they produce.
    """

    language: LanguageCode = Field(
        None, max_length=50, description="ISO 639-1 languages, stored as 'En,Fr,De'"
    )
    region: RegionCode = Field(
        None, max_length=50, description="Region code: NA, PAL, JP... ('NA/PAL' for several)"
    )
    country: CountryCode = Field(None, description="ISO 3166-1 alpha-2 country")


class CatalogItemUpdate(BaseModel):
    """Schema for partially updating a catalog item.

    All fields are optional so callers can send only the fields they
    want to change.
    """

    title: str | None = Field(
        None,
        min_length=1,
        max_length=500,
        description="Title of the catalog item",
    )
    subtitle: str | None = Field(
        None,
        max_length=500,
        description="Optional subtitle",
    )
    description: str | None = Field(
        None,
        max_length=10000,
        description="Optional detailed description",
    )
    release_date: date | None = Field(
        None,
        description="Release or publication date",
    )
    manufacturer: str | None = Field(
        None,
        max_length=200,
        description="Manufacturer name",
    )
    publisher: str | None = Field(
        None,
        max_length=200,
        description="Publisher name",
    )
    developer: str | None = Field(
        None,
        max_length=200,
        description="Developer name",
    )
    brand: str | None = Field(
        None,
        max_length=200,
        description="Brand name",
    )
    language: LanguageCode = Field(
        None,
        max_length=50,
        description="ISO 639-1 languages, comma separated and stored as 'En,Fr,De'",
    )
    region: RegionCode = Field(
        None,
        max_length=50,
        description="Region code: NA, PAL, JP... ('NA/PAL' for several)",
    )
    rarity: str | None = Field(
        None,
        max_length=50,
        description="Rarity classification",
    )
    custom_fields: dict | None = Field(
        None,
        description="Arbitrary key-value metadata",
    )
    cover_image_url: str | None = Field(
        None,
        max_length=1000,
        description="URL to the cover image",
    )
    variation: str | None = Field(
        None, max_length=200, description="Short variant label"
    )
    variation_details: str | None = Field(
        None, description="Long variant description"
    )
    related_items_group: str | None = Field(
        None,
        description="Shared id grouping an item with its variants",
    )
    release_year: int | None = Field(None, ge=1000, le=2200)
    country: CountryCode = None
    components: list[dict] | None = None
    barcode: Barcode = None
    external_links: list[ExternalLink] | None = Field(
        None, max_length=10, description="Admin-edited external links (kept on re-import)"
    )

    @field_validator("title")
    @classmethod
    def _clean_title(cls, value: str | None) -> str | None:
        """Strip residual wiki/HTML markup from the title."""
        return clean_optional_title(value)


class CatalogImageOut(BaseModel):
    """One image of a catalog item (``local_url`` set when mirrored offline)."""

    url: str
    type: str = "other"
    source: str | None = None
    page_url: str | None = None
    license: str | None = None
    manual: bool = False
    local_url: str | None = None
    #: Pictures brought from the web by the extension (type ``unassigned`` until classified).
    origin_url: str | None = None
    thumb_url: str | None = None
    width: int | None = None
    height: int | None = None
    added_at: str | None = None


class CatalogImageIn(BaseModel):
    """Image entry sent by the admin photo editor."""

    url: str = Field(..., min_length=1, max_length=1000)
    type: str = Field("other", max_length=30)
    source: str | None = Field(None, max_length=100)
    manual: bool = False


IMAGE_TYPES = frozenset(
    {
        "box_front", "box_back", "cartridge", "disc", "manual", "title_screen",
        "screenshot", "console", "photo", "insert", "other", "unassigned",
    }
)


class CatalogItemImagesUpdate(BaseModel):
    """Full replacement of an item's photo list (order = priority)."""

    images: list[CatalogImageIn] = Field(default_factory=list, max_length=60)

    @field_validator("images")
    @classmethod
    def _valid_types(cls, value: list[CatalogImageIn]) -> list[CatalogImageIn]:
        for img in value:
            if img.type not in IMAGE_TYPES:
                raise ValueError(f"unknown image type '{img.type}'")
        return value


class CatalogItemResponse(CatalogItemBase):
    """Schema returned when reading a catalog item."""
    id: StrUUID = Field(..., description="UUID primary key")
    catalog_id: StrUUID = Field(
        ..., description="UUID of the parent catalog"
    )
    variation: str | None = Field(None, description="Short variant label")
    variation_details: str | None = Field(
        None, description="Long variant description"
    )
    related_items_group: str | None = Field(
        None, description="Shared id grouping variants"
    )
    images: list[CatalogImageOut] | None = Field(
        None, description="Typed reference images, best first"
    )
    sources: list[dict] | None = Field(None, description="Per-item provenance")
    external_links: list[dict] | None = Field(None, description="External links (PriceCharting)")
    cover_local_url: str | None = Field(
        None, description="Offline copy of the cover (preferred by the UI)"
    )
    created_at: datetime = Field(..., description="Creation timestamp")
    updated_at: datetime = Field(..., description="Last update timestamp")

    model_config = ConfigDict(from_attributes=True)

    @field_validator("images", mode="before")
    @classmethod
    def _images_list_only(cls, value: object) -> object:
        # Legacy rows may hold a non-list JSON value.
        return value if isinstance(value, list) else None
