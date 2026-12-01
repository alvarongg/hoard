"""SQLAlchemy models for collections and collection items."""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    and_,
    exists,
    false,
    func,
    or_,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import JSON

from api.models.base import (
    DBUUID,
    Base,
    SoftDeleteMixin,
    StringArray,
    TimestampMixin,
    UUIDMixin,
)

if TYPE_CHECKING:
    from api.models.accessory import ItemAccessory, ItemComponent
    from api.models.catalog import Catalog, CatalogItem
    from api.models.category import SubCategory
    from api.models.maintenance import MaintenanceSchedule
    from api.models.supplier import Supplier
    from api.models.transaction import ItemTransaction


class Collection(UUIDMixin, TimestampMixin, Base):
    """Personal collection model — single_category, multi_category, or mixed."""

    __tablename__ = "collections"
    # Mirrors database/schema.sql so SQLite-based tests catch the same violations
    # PostgreSQL does. Existing databases already have it (create_all skips them).
    __table_args__ = (
        CheckConstraint(
            "(collection_type = 'single_category' "
            "AND restricted_to_sub_category_id IS NOT NULL) "
            "OR collection_type <> 'single_category'",
            name="check_single_category_restriction",
        ),
    )

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    collection_type: Mapped[str] = mapped_column(
        String(50), default="single_category",
    )
    theme: Mapped[str | None] = mapped_column(String(100), nullable=True)
    theme_description: Mapped[str | None] = mapped_column(Text, nullable=True)
    restricted_to_sub_category_id: Mapped[str | None] = mapped_column(
        DBUUID(),
        ForeignKey("sub_categories.id", ondelete="RESTRICT"),
        nullable=True,
    )
    goal_description: Mapped[str | None] = mapped_column(Text, nullable=True)
    goal_items_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    display_order: Mapped[str] = mapped_column(String(50), default="custom")
    is_public: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    # Relationships
    items: Mapped[list[CollectionItem]] = relationship(
        back_populates="collection",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    restricted_sub_category: Mapped[SubCategory | None] = relationship()
    catalogs: Mapped[list[Catalog]] = relationship(
        secondary="collection_catalogs",
        back_populates="collections",
    )
    #: All sub-categories of a single_category collection (N:M). The legacy
    #: ``restricted_to_sub_category_id`` column mirrors the first one.
    sub_categories: Mapped[list[SubCategory]] = relationship(
        secondary="collection_sub_categories",
        lazy="selectin",
        order_by="SubCategory.name",
    )

    @property
    def sub_category_ids(self) -> list[str]:
        """Ids of every sub-category linked to the collection."""
        return [str(sub.id) for sub in self.sub_categories]

    @property
    def main_category_id(self) -> str | None:
        """Category shared by the sub-categories (None when there are none)."""
        if not self.sub_categories:
            return None
        return str(self.sub_categories[0].main_category_id)

    def __repr__(self) -> str:
        return f"<Collection(id={self.id!r}, name={self.name!r})>"


class CollectionItem(UUIDMixin, TimestampMixin, SoftDeleteMixin, Base):
    """Collection item model — a real item the user owns in a collection."""

    __tablename__ = "collection_items"

    collection_id: Mapped[str] = mapped_column(
        DBUUID(),
        ForeignKey("collections.id", ondelete="CASCADE"),
        nullable=False,
    )
    catalog_item_id: Mapped[str] = mapped_column(
        DBUUID(),
        ForeignKey("catalog_items.id", ondelete="RESTRICT"),
        nullable=False,
    )

    # Override / notes
    title_override: Mapped[str | None] = mapped_column(String(500), nullable=True)
    barcode: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    pricecharting_url: Mapped[str | None] = mapped_column(String(2000), nullable=True)

    # Condition
    condition: Mapped[str] = mapped_column(String(50), nullable=False)
    condition_notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Completeness
    is_complete: Mapped[bool] = mapped_column(Boolean, default=False)
    completeness_notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Variant
    variant_description: Mapped[str | None] = mapped_column(
        String(200), nullable=True,
    )

    # Authenticity (original | repro | bootleg). ``is_authentic`` is kept in
    # sync for compatibility: it is True only for ``original``.
    is_authentic: Mapped[bool] = mapped_column(Boolean, default=True)
    authenticity: Mapped[str] = mapped_column(
        String(20), default="original", server_default="original", nullable=False,
    )
    authenticity_notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Storage
    storage_location: Mapped[str | None] = mapped_column(
        String(200), nullable=True,
    )
    storage_position: Mapped[str | None] = mapped_column(
        String(100), nullable=True,
    )

    # Structured location (tree); ``storage_location`` stays as free text.
    location_id: Mapped[str | None] = mapped_column(
        DBUUID(),
        ForeignKey("locations.id", ondelete="SET NULL"),
        nullable=True,
    )

    # Origin (ISO 3166-1 alpha-2 country where the item was made/sold)
    country_of_origin: Mapped[str | None] = mapped_column(
        String(2), nullable=True,
    )

    # Purchase / value
    purchase_price: Mapped[float | None] = mapped_column(
        Numeric(10, 2), nullable=True,
    )
    purchase_currency: Mapped[str] = mapped_column(
        String(3), default="USD",
    )
    purchase_date: Mapped[str | None] = mapped_column(Date, nullable=True)
    current_market_value: Mapped[float | None] = mapped_column(
        Numeric(10, 2), nullable=True,
    )
    current_value_currency: Mapped[str] = mapped_column(
        String(3), default="USD",
    )
    last_value_update: Mapped[str | None] = mapped_column(
        DateTime, nullable=True,
    )
    value_source: Mapped[str | None] = mapped_column(String(200), nullable=True)

    # Acquisition
    acquisition_date: Mapped[str | None] = mapped_column(Date, nullable=True)
    acquisition_type: Mapped[str | None] = mapped_column(
        String(50), nullable=True,
    )
    supplier_id: Mapped[str | None] = mapped_column(
        DBUUID(),
        ForeignKey("suppliers.id", ondelete="SET NULL"),
        nullable=True,
    )

    # Grading
    is_graded: Mapped[bool] = mapped_column(Boolean, default=False)
    grading_company: Mapped[str | None] = mapped_column(
        String(100), nullable=True,
    )
    grade: Mapped[str | None] = mapped_column(String(20), nullable=True)
    certification_number: Mapped[str | None] = mapped_column(
        String(100), nullable=True,
    )
    grading_date: Mapped[str | None] = mapped_column(Date, nullable=True)

    # Insurance
    is_insured: Mapped[bool] = mapped_column(Boolean, default=False)
    insurance_value: Mapped[float | None] = mapped_column(
        Numeric(10, 2), nullable=True,
    )
    insurance_company: Mapped[str | None] = mapped_column(
        String(200), nullable=True,
    )

    # Free-text purchase source (when no supplier applies, e.g. "Otro")
    acquisition_source: Mapped[str | None] = mapped_column(String(200), nullable=True)

    # Goals: shown as "Incompleto" / "A mejorar" badges in every collection.
    to_complete: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false(), nullable=False,
    )
    to_improve: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false(), nullable=False,
    )
    #: ``[{"key": "box", "target_condition": "good" | null}]``
    improve_parts: Mapped[list | None] = mapped_column(JSON, nullable=True)
    #: Denormalised parts summary ``{"code", "held": [...], "missing": [...]}``.
    parts_summary: Mapped[dict | None] = mapped_column(JSON, nullable=True)

    # First-class identification fields (serial / lot / region of this copy).
    serial_number: Mapped[str | None] = mapped_column(String(100), nullable=True)
    lot_number: Mapped[str | None] = mapped_column(String(100), nullable=True)
    #: Region of this copy (PAL, NTSC-U, NTSC-J...); falls back to the catalog's.
    region: Mapped[str | None] = mapped_column(String(50), nullable=True)

    # Warranty (``purchase_date`` is the start; this is the expiry).
    warranty_expires_on: Mapped[str | None] = mapped_column(Date, nullable=True)

    # Custom / tags / sale
    custom_fields: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    tags: Mapped[list | None] = mapped_column(StringArray, nullable=True)
    for_sale: Mapped[bool] = mapped_column(Boolean, default=False)
    asking_price: Mapped[float | None] = mapped_column(
        Numeric(10, 2), nullable=True,
    )

    # Relationships
    memberships: Mapped[list[CollectionItemMembership]] = relationship(
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    collection: Mapped[Collection] = relationship(back_populates="items")
    catalog_item: Mapped[CatalogItem] = relationship()
    supplier: Mapped[Supplier | None] = relationship(back_populates="collection_items")
    components: Mapped[list[ItemComponent]] = relationship(
        back_populates="collection_item",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    transactions: Mapped[list[ItemTransaction]] = relationship(
        back_populates="collection_item",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    accessories: Mapped[list[ItemAccessory]] = relationship(
        back_populates="collection_item",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    maintenance_schedules: Mapped[list[MaintenanceSchedule]] = relationship(
        back_populates="collection_item",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    def __repr__(self) -> str:
        return f"<CollectionItem(id={self.id!r}, collection_id={self.collection_id!r})>"


class CollectionCatalog(TimestampMixin, Base):
    """Association: catalogs a collection draws from (N:M)."""

    __tablename__ = "collection_catalogs"

    collection_id: Mapped[str] = mapped_column(
        DBUUID(),
        ForeignKey("collections.id", ondelete="CASCADE"),
        primary_key=True,
    )
    catalog_id: Mapped[str] = mapped_column(
        DBUUID(),
        ForeignKey("catalogs.id", ondelete="CASCADE"),
        primary_key=True,
    )
    is_primary: Mapped[bool] = mapped_column(Boolean, default=False)

    def __repr__(self) -> str:
        return (
            f"<CollectionCatalog(collection_id={self.collection_id!r}, "
            f"catalog_id={self.catalog_id!r})>"
        )


class CollectionSubCategory(TimestampMixin, Base):
    """Association: sub-categories a collection accepts (N:M)."""

    __tablename__ = "collection_sub_categories"

    collection_id: Mapped[str] = mapped_column(
        DBUUID(),
        ForeignKey("collections.id", ondelete="CASCADE"),
        primary_key=True,
    )
    sub_category_id: Mapped[str] = mapped_column(
        DBUUID(),
        ForeignKey("sub_categories.id", ondelete="RESTRICT"),
        primary_key=True,
    )

    def __repr__(self) -> str:
        return (
            f"<CollectionSubCategory(collection_id={self.collection_id!r}, "
            f"sub_category_id={self.sub_category_id!r})>"
        )


class CollectionItemMembership(Base):
    """One physical copy can belong to several collections (N:M).

    ``CollectionItem.collection_id`` stays as the copy's "home" collection and
    is also a membership.
    """

    __tablename__ = "collection_item_memberships"

    collection_id: Mapped[str] = mapped_column(
        DBUUID(),
        ForeignKey("collections.id", ondelete="CASCADE"),
        primary_key=True,
    )
    collection_item_id: Mapped[str] = mapped_column(
        DBUUID(),
        ForeignKey("collection_items.id", ondelete="CASCADE"),
        primary_key=True,
    )
    added_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), nullable=False,
    )

    def __repr__(self) -> str:
        return (
            f"<CollectionItemMembership(collection_id={self.collection_id!r}, "
            f"collection_item_id={self.collection_item_id!r})>"
        )


def membership_filter(collection_id: str):
    """SQL condition: the copy is held by ``collection_id`` (home or membership)."""
    return or_(
        CollectionItem.collection_id == collection_id,
        exists().where(
            and_(
                CollectionItemMembership.collection_item_id == CollectionItem.id,
                CollectionItemMembership.collection_id == collection_id,
            )
        ),
    )
