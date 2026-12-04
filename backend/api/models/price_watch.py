"""Price watches (URL + selectors set from the browser extension) and readings."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import JSON

from api.models.base import DBUUID, Base, TimestampMixin, UUIDMixin

_JSON = JSONB().with_variant(JSON(), "sqlite")


class PriceWatch(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "price_watches"

    wishlist_item_id: Mapped[str] = mapped_column(
        DBUUID(), ForeignKey("wishlist_items.id", ondelete="CASCADE"), nullable=False, index=True
    )
    url: Mapped[str] = mapped_column(String(2000), nullable=False)
    domain: Mapped[str] = mapped_column(String(255), nullable=False)
    # {"name": {...}, "price": {...}, "stock": {...} | null} built by the extension.
    selectors: Mapped[dict] = mapped_column(_JSON, nullable=False, default=dict)
    interval_minutes: Mapped[int] = mapped_column(Integer, default=360, nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    # "pricecharting" for auto-created global-price watches; None for shop watches.
    source: Mapped[str | None] = mapped_column(String(30), nullable=True, index=True)
    currency_hint: Mapped[str | None] = mapped_column(String(3), nullable=True)
    check_requested_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    # Set when the user changes the product page: readings before it belong to another page.
    url_changed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    last_checked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    last_status: Mapped[str | None] = mapped_column(String(10), nullable=True)
    last_error: Mapped[str | None] = mapped_column(String(500), nullable=True)
    last_name: Mapped[str | None] = mapped_column(String(500), nullable=True)
    last_price: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True)
    last_currency: Mapped[str | None] = mapped_column(String(3), nullable=True)
    last_in_stock: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    last_stock_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    last_stock_quantity: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # When the stock status last changed and what it was before (drives the alerts).
    prev_stock_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    last_stock_source: Mapped[str | None] = mapped_column(String(10), nullable=True)
    last_stock_reason: Mapped[str | None] = mapped_column(String(100), nullable=True)
    stock_changed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    # Editable reading configuration (each change bumps config_version and is archived).
    label: Mapped[str | None] = mapped_column(String(200), nullable=True)
    currency_override: Mapped[str | None] = mapped_column(String(3), nullable=True)
    number_format: Mapped[str] = mapped_column(String(10), default="auto", nullable=False)
    config_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    # State of the item as offered in THIS shop: sealed | used | graded, and what comes with it
    # (complete | loose | box_only | manual_only). Mapped to a PriceCharting price key.
    item_condition: Mapped[str | None] = mapped_column(String(20), nullable=True)
    item_completeness: Mapped[str | None] = mapped_column(String(20), nullable=True)
    # Readings before this moment were made with an older configuration (hidden by default).
    readings_valid_from: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    created_by: Mapped[str | None] = mapped_column(
        DBUUID(), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    observations: Mapped[list[PriceObservation]] = relationship(
        back_populates="watch", cascade="all, delete-orphan", passive_deletes=True
    )

    def __repr__(self) -> str:
        return f"<PriceWatch(domain={self.domain!r}, item={self.wishlist_item_id!r})>"


class PriceObservation(Base, UUIDMixin):
    __tablename__ = "price_observations"

    watch_id: Mapped[str] = mapped_column(
        DBUUID(), ForeignKey("price_watches.id", ondelete="CASCADE"), nullable=False, index=True
    )
    observed_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), nullable=False, index=True
    )
    ok: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    error: Mapped[str | None] = mapped_column(String(500), nullable=True)
    name_text: Mapped[str | None] = mapped_column(String(500), nullable=True)
    price_text: Mapped[str | None] = mapped_column(String(200), nullable=True)
    stock_text: Mapped[str | None] = mapped_column(String(300), nullable=True)
    # Diagnostics sent by the extension (schema.org value / heuristically picked text).
    structured_price_text: Mapped[str | None] = mapped_column(String(200), nullable=True)
    picked_price_text: Mapped[str | None] = mapped_column(String(200), nullable=True)
    price: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True)
    currency: Mapped[str | None] = mapped_column(String(3), nullable=True)
    in_stock: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    stock_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    stock_quantity: Mapped[int | None] = mapped_column(Integer, nullable=True)
    stock_source: Mapped[str | None] = mapped_column(String(10), nullable=True)
    stock_reason: Mapped[str | None] = mapped_column(String(100), nullable=True)
    # How the currency was decided: manual | structured | detected | hint
    currency_source: Mapped[str | None] = mapped_column(String(12), nullable=True)
    config_version: Mapped[int | None] = mapped_column(Integer, nullable=True)
    price_usd: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True)
    price_ars: Mapped[Decimal | None] = mapped_column(Numeric(16, 2), nullable=True)
    fx_rate: Mapped[Decimal | None] = mapped_column(Numeric(14, 4), nullable=True)
    fx_type: Mapped[str | None] = mapped_column(String(24), nullable=True)
    # Extra readings (PriceCharting): raw texts and parsed USD amounts per key.
    extra_texts: Mapped[dict | None] = mapped_column(_JSON, nullable=True)
    extra_prices: Mapped[dict | None] = mapped_column(_JSON, nullable=True)
    resolved_url: Mapped[str | None] = mapped_column(String(2000), nullable=True)

    watch: Mapped[PriceWatch] = relationship(back_populates="observations")


class PriceWatchConfigVersion(Base, UUIDMixin):
    """Archived configuration of a watch (one row per change, newest = current)."""

    __tablename__ = "price_watch_config_versions"
    __table_args__ = (UniqueConstraint("watch_id", "version", name="uq_watch_config_version"),)

    watch_id: Mapped[str] = mapped_column(
        DBUUID(), ForeignKey("price_watches.id", ondelete="CASCADE"), nullable=False, index=True
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    config: Mapped[dict] = mapped_column(_JSON, nullable=False, default=dict)
    changed_fields: Mapped[list | None] = mapped_column(_JSON, nullable=True)
    changed_by: Mapped[str | None] = mapped_column(
        DBUUID(), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), nullable=False
    )


class PriceDailyEntry(Base, UUIDMixin):
    """One row per watch and calendar day (app timezone), whether or not the price moved.

    ``status``: first | changed | unchanged (a real reading was made that day),
    ``no_reading`` (nothing could be read; no price is invented) or ``error``.
    """

    __tablename__ = "price_daily_entries"
    __table_args__ = (UniqueConstraint("watch_id", "day", name="uq_price_daily_watch_day"),)

    watch_id: Mapped[str] = mapped_column(
        DBUUID(), ForeignKey("price_watches.id", ondelete="CASCADE"), nullable=False, index=True
    )
    day: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False)
    price: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True)
    currency: Mapped[str | None] = mapped_column(String(3), nullable=True)
    price_usd: Mapped[Decimal | None] = mapped_column(Numeric(14, 2), nullable=True)
    price_ars: Mapped[Decimal | None] = mapped_column(Numeric(16, 2), nullable=True)
    in_stock: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    stock_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    stock_quantity: Mapped[int | None] = mapped_column(Integer, nullable=True)
    extra_prices: Mapped[dict | None] = mapped_column(_JSON, nullable=True)
    reads_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_read_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    error: Mapped[str | None] = mapped_column(String(500), nullable=True)
