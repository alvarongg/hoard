"""SQLAlchemy model for standard components per sub-category."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from api.models.base import DBUUID, Base, UUIDMixin


class StandardComponent(UUIDMixin, Base):
    """Standard component for a sub-category (box, manual, cartridge, etc.)."""

    __tablename__ = "standard_components"
    __table_args__ = (
        UniqueConstraint(
            "sub_category_id", "component_name",
            name="uq_standard_component_sub_name",
        ),
    )

    sub_category_id: Mapped[str] = mapped_column(
        DBUUID(),
        ForeignKey("sub_categories.id", ondelete="CASCADE"),
        nullable=False,
    )
    component_name: Mapped[str] = mapped_column(
        String(100), nullable=False,
    )
    component_type: Mapped[str] = mapped_column(
        String(50), nullable=False,
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Format v2 template metadata (nullable: legacy rows only have a name).
    key: Mapped[str | None] = mapped_column(String(50), nullable=True)
    name_en: Mapped[str | None] = mapped_column(String(100), nullable=True)
    is_default: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=true(), nullable=False,
    )
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), nullable=False,
    )

    # Relationships
    sub_category: Mapped[SubCategory] = relationship(
        back_populates="standard_components",
    )

    def __repr__(self) -> str:
        return (
            f"<StandardComponent(id={self.id!r}, "
            f"component_name={self.component_name!r})>"
        )
