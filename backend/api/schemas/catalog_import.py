"""Pydantic v2 schemas for catalog import (entity_type='catalog').

This is a sibling flow to the collection JSON import. The envelope carries a
master product catalog and its items, distinct from a user's collection export.
"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field, field_validator

from core.text_clean import clean_title


class CatalogTargetSubCategory(BaseModel):
    """Where the catalog should be filed. Resolved or created on import."""

    category: str = Field(..., description="Main category name")
    sub_category: str = Field(..., description="Sub-category name")


class ComponentPayload(BaseModel):
    """One physical part in a component template (format v2)."""

    key: str
    name_es: str | None = None
    name_en: str | None = None
    role: str = "accessory"
    default: bool = True

    model_config = ConfigDict(extra="ignore")


class SourcePayload(BaseModel):
    """Provenance entry (format v2.1)."""

    name: str
    url: str | None = None
    kind: str = "data"

    model_config = ConfigDict(extra="ignore")


class ExternalLinkPayload(BaseModel):
    """External link, e.g. the PriceCharting page (format v2.1)."""

    site: str
    url: str
    verified: bool = False

    model_config = ConfigDict(extra="ignore")


class ImagePayload(BaseModel):
    """A typed catalog image (format v2)."""

    url: str
    type: str = "other"
    source: str | None = None
    page_url: str | None = None
    license: str | None = None

    model_config = ConfigDict(extra="ignore")


class CatalogMeta(BaseModel):
    """The `catalog` object inside the envelope."""

    id: str
    name: str
    system: str | None = None
    version: str | None = None
    description: str | None = None
    source_type: str | None = None
    source_name: str | None = None
    source_url: str | None = None
    kind: str | None = None
    brand: str | None = None
    platform: str | None = None
    media: str | None = None
    components: list[ComponentPayload] | None = None
    sources: list[SourcePayload] | None = None
    target_sub_category: CatalogTargetSubCategory

    model_config = ConfigDict(extra="ignore")


class CatalogItemPayload(BaseModel):
    """A single catalog item in the envelope.

    Maps onto the existing CatalogItem columns; unknown keys are ignored so the
    format can carry forward-compatible extras inside custom_fields.
    """

    external_id: str | None = None
    title: str
    subtitle: str | None = None
    alternate_titles: list[str] | None = None
    region: str | None = None
    language: str | None = None
    language_codes: list[str] | None = None
    developer: str | None = None
    publisher: str | None = None
    manufacturer: str | None = None
    brand: str | None = None
    release_date: str | None = None
    related_items_group: str | None = None
    variation: str | None = None
    variation_details: str | None = None
    rarity: str | None = None
    production_run: int | None = None
    is_prototype: bool = False
    is_limited_edition: bool = False
    is_promotional: bool = False
    cover_image_url: str | None = None
    release_year: int | None = None
    country: str | None = None
    barcode: str | None = None
    ean: str | None = None
    upc: str | None = None
    isbn: str | None = None
    images: list[ImagePayload] | None = None
    components: list[ComponentPayload] | None = None
    sources: list[SourcePayload] | None = None
    external_links: list[ExternalLinkPayload] | None = None
    custom_fields: dict = Field(default_factory=dict)

    model_config = ConfigDict(extra="ignore")

    @field_validator("title")
    @classmethod
    def _clean_title(cls, value: str) -> str:
        """Strip residual wiki/HTML markup (e.g. a stray ``]]``) from imported titles."""
        return clean_title(value) or value


class CatalogEnvelope(BaseModel):
    """Top-level catalog import envelope."""

    schema_version: str
    entity_type: str
    catalog: CatalogMeta
    items: list[CatalogItemPayload] = Field(default_factory=list)

    model_config = ConfigDict(extra="ignore")
