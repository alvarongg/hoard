"""SQLAlchemy models for catalogs and catalog items."""

from __future__ import annotations

from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    Date,
    FetchedValue,
    ForeignKey,
    Integer,
    String,
    Text,
    event,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import JSON

from api.models.base import DBUUID, Base, SoftDeleteMixin, TimestampMixin, UUIDMixin
from core.text_search import build_search_text
from core.variant_key import item_variant_key

if TYPE_CHECKING:
    from api.models.collection import Collection
    from api.models.price_history import CatalogPriceHistory


class Catalog(UUIDMixin, TimestampMixin, Base):
    """Catalog model — master product catalog (e.g., 'All N64 Games')."""

    __tablename__ = "catalogs"

    sub_category_id: Mapped[str] = mapped_column(
        DBUUID(),
        ForeignKey("sub_categories.id", ondelete="RESTRICT"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    version: Mapped[str | None] = mapped_column(String(50), nullable=True)
    source_type: Mapped[str | None] = mapped_column(String(50), nullable=True)
    source_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    source_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    total_items: Mapped[int] = mapped_column(Integer, default=0)
    # Format v2 template data (see docs: catalog format v2).
    kind: Mapped[str | None] = mapped_column(String(30), nullable=True, index=True)
    brand: Mapped[str | None] = mapped_column(String(200), nullable=True, index=True)
    platform: Mapped[str | None] = mapped_column(String(100), nullable=True)
    media: Mapped[str | None] = mapped_column(String(30), nullable=True)
    components: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # Provenance (format v2.1): [{"name", "url", "kind"}].
    sources: Mapped[list | None] = mapped_column(JSON, nullable=True)
    is_official: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_public: Mapped[bool] = mapped_column(Boolean, default=False)
    created_by: Mapped[str | None] = mapped_column(String(100), nullable=True)

    # Relationships
    sub_category: Mapped[SubCategory] = relationship()
    items: Mapped[list[CatalogItem]] = relationship(
        back_populates="catalog",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    collections: Mapped[list[Collection]] = relationship(
        secondary="collection_catalogs",
        back_populates="catalogs",
    )

    def __repr__(self) -> str:
        return f"<Catalog(id={self.id!r}, name={self.name!r})>"


class CatalogItem(UUIDMixin, TimestampMixin, SoftDeleteMixin, Base):
    """Catalog item model — each version/language/variation is a unique record."""

    __tablename__ = "catalog_items"

    catalog_id: Mapped[str] = mapped_column(
        DBUUID(),
        ForeignKey("catalogs.id", ondelete="CASCADE"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    subtitle: Mapped[str | None] = mapped_column(String(500), nullable=True)
    alternate_titles: Mapped[list | None] = mapped_column(JSON, nullable=True)
    sku: Mapped[str | None] = mapped_column(String(100), nullable=True)
    upc: Mapped[str | None] = mapped_column(String(50), nullable=True)
    ean: Mapped[str | None] = mapped_column(String(50), nullable=True)
    isbn: Mapped[str | None] = mapped_column(String(20), nullable=True)
    asin: Mapped[str | None] = mapped_column(String(20), nullable=True)
    #: Canonical scanned code (EAN-13), see core.barcode; indexed for /lookup.
    barcode: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    language: Mapped[str | None] = mapped_column(String(50), nullable=True)
    language_codes: Mapped[list | None] = mapped_column(JSON, nullable=True)
    region: Mapped[str | None] = mapped_column(String(50), nullable=True)
    version_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    variation: Mapped[str | None] = mapped_column(String(200), nullable=True)
    variation_details: Mapped[str | None] = mapped_column(Text, nullable=True)
    related_items_group: Mapped[str | None] = mapped_column(
        DBUUID(), nullable=True,
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    release_date: Mapped[str | None] = mapped_column(Date, nullable=True)
    manufacturer: Mapped[str | None] = mapped_column(String(200), nullable=True)
    publisher: Mapped[str | None] = mapped_column(String(200), nullable=True)
    developer: Mapped[str | None] = mapped_column(String(200), nullable=True)
    brand: Mapped[str | None] = mapped_column(String(200), nullable=True)
    custom_fields: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    standard_components_included: Mapped[list | None] = mapped_column(
        JSON, nullable=True,
    )
    cover_image_url: Mapped[str | None] = mapped_column(
        String(1000), nullable=True,
    )
    images: Mapped[list | None] = mapped_column(JSON, nullable=True)
    release_year: Mapped[int | None] = mapped_column(
        Integer, nullable=True, index=True,
    )
    country: Mapped[str | None] = mapped_column(
        String(100), nullable=True, index=True,
    )
    components: Mapped[list | None] = mapped_column(JSON, nullable=True)
    rarity: Mapped[str | None] = mapped_column(String(50), nullable=True)
    # Provenance and price-tracking links (format v2.1).
    sources: Mapped[list | None] = mapped_column(JSON, nullable=True)
    external_links: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # Manual PriceCharting page (overrides the imported link); syntax-validated only.
    pricecharting_url: Mapped[str | None] = mapped_column(String(2000), nullable=True)
    production_run: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_limited_edition: Mapped[bool] = mapped_column(Boolean, default=False)
    is_promotional: Mapped[bool] = mapped_column(Boolean, default=False)
    is_prototype: Mapped[bool] = mapped_column(Boolean, default=False)

    # Full-text search vector (PostgreSQL only, generated by a DB trigger).
    # Marked FetchedValue so the ORM never emits it in INSERT/UPDATE — the
    # column is a tsvector maintained entirely by the trigger.
    search_vector: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
        server_default=FetchedValue(),
        server_onupdate=FetchedValue(),
    )

    #: Same product regardless of region/country/language (see core.variant_key).
    variant_key: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)

    # Accent-folded lowercase title/subtitle/alternate titles (see core.text_search);
    # kept in sync by the mapper listeners below and indexed on PostgreSQL.
    search_text: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Relationships
    catalog: Mapped[Catalog] = relationship(back_populates="items")
    price_history: Mapped[list[CatalogPriceHistory]] = relationship(
        back_populates="catalog_item",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    def __repr__(self) -> str:
        return f"<CatalogItem(id={self.id!r}, title={self.title!r})>"


def _refresh_search_text(_mapper: object, _connection: object, target: CatalogItem) -> None:
    target.search_text = build_search_text(
        target.title, target.subtitle, target.alternate_titles or []
    )


def _refresh_variant_key(_mapper: object, _connection: object, target: CatalogItem) -> None:
    target.variant_key = item_variant_key(
        target.catalog_id, target.title, target.variation,
        bool(target.is_limited_edition), target.custom_fields,
    )


event.listen(CatalogItem, "before_insert", _refresh_search_text)
event.listen(CatalogItem, "before_update", _refresh_search_text)
event.listen(CatalogItem, "before_insert", _refresh_variant_key)
event.listen(CatalogItem, "before_update", _refresh_variant_key)
