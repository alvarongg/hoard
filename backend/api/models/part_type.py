"""Library of part types (box, manual, warranty card...) used by item templates."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, DateTime, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from api.models.base import Base, UUIDMixin


class PartType(UUIDMixin, Base):
    """One selectable part type. Built-ins come from the format doc templates."""

    __tablename__ = "part_types"

    key: Mapped[str] = mapped_column(String(50), nullable=False, unique=True, index=True)
    name_es: Mapped[str] = mapped_column(String(100), nullable=False)
    name_en: Mapped[str | None] = mapped_column(String(100), nullable=True)
    role: Mapped[str] = mapped_column(String(20), nullable=False, default="accessory")
    icon: Mapped[str | None] = mapped_column(String(50), nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    is_builtin: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), nullable=False
    )

    def __repr__(self) -> str:
        return f"<PartType(key={self.key!r})>"
