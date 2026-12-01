"""SQLAlchemy models for the change history and per-user smart lists."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.types import JSON

from api.models.base import DBUUID, Base, UUIDMixin


class AuditLog(UUIDMixin, Base):
    """One row per changed field (or per create/delete/restore event)."""

    __tablename__ = "audit_log"
    __table_args__ = (Index("ix_audit_log_entity", "entity_type", "entity_id"),)

    entity_type: Mapped[str] = mapped_column(String(30), nullable=False)
    entity_id: Mapped[str] = mapped_column(DBUUID(), nullable=False)
    entity_label: Mapped[str | None] = mapped_column(String(500), nullable=True)
    #: created | updated | deleted | restored | purged
    action: Mapped[str] = mapped_column(String(20), nullable=False)
    field: Mapped[str | None] = mapped_column(String(100), nullable=True)
    old_value: Mapped[object | None] = mapped_column(JSON, nullable=True)
    new_value: Mapped[object | None] = mapped_column(JSON, nullable=True)
    actor_id: Mapped[str | None] = mapped_column(DBUUID(), nullable=True)
    actor_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), nullable=False, index=True
    )


class SavedFilter(UUIDMixin, Base):
    """A smart list: a named, saved filter owned by one user."""

    __tablename__ = "saved_filters"

    user_id: Mapped[str] = mapped_column(
        DBUUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    #: Filter definition, see ``api.schemas.smart_list.SmartListFilter``.
    definition: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), nullable=False
    )
