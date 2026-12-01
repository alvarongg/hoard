"""SQLAlchemy models for the location tree and inventory audits."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from api.models.base import DBUUID, Base, TimestampMixin, UUIDMixin


class Location(UUIDMixin, TimestampMixin, Base):
    """A node of the physical location tree (house > room > furniture > box ...)."""

    __tablename__ = "locations"

    parent_id: Mapped[str | None] = mapped_column(
        DBUUID(), ForeignKey("locations.id"), nullable=True, index=True
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    kind: Mapped[str | None] = mapped_column(String(30), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)

    def __repr__(self) -> str:
        return f"<Location(id={self.id!r}, name={self.name!r})>"


class AuditSession(UUIDMixin, TimestampMixin, Base):
    """An inventory audit of one location (optionally with everything below it)."""

    __tablename__ = "audit_sessions"

    location_id: Mapped[str] = mapped_column(
        DBUUID(), ForeignKey("locations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    include_descendants: Mapped[bool] = mapped_column(Boolean, default=True)
    status: Mapped[str] = mapped_column(String(20), default="open")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    applied_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class AuditEntry(UUIDMixin, Base):
    """Result for one item in an audit: pending | found | missing | surplus."""

    __tablename__ = "audit_entries"
    __table_args__ = (UniqueConstraint("session_id", "collection_item_id"),)

    session_id: Mapped[str] = mapped_column(
        DBUUID(), ForeignKey("audit_sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    collection_item_id: Mapped[str] = mapped_column(
        DBUUID(), ForeignKey("collection_items.id", ondelete="CASCADE"), nullable=False
    )
    status: Mapped[str] = mapped_column(String(20), default="pending")
    previous_location_id: Mapped[str | None] = mapped_column(
        DBUUID(), ForeignKey("locations.id", ondelete="SET NULL"), nullable=True
    )
    checked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
