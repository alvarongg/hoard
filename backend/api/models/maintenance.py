"""SQLAlchemy model for scheduled maintenance of collection items."""

from __future__ import annotations

from datetime import date, datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from api.models.base import DBUUID, Base, TimestampMixin, UUIDMixin

if TYPE_CHECKING:
    from api.models.collection import CollectionItem


class MaintenanceSchedule(UUIDMixin, TimestampMixin, Base):
    """A scheduled maintenance review for a collection item.

    Created only when the collector marks that an item requires maintenance
    (e.g. replacing the battery of an NES/Famicom/Game Boy cartridge).
    """

    __tablename__ = "maintenance_schedules"

    collection_item_id: Mapped[str] = mapped_column(
        DBUUID(),
        ForeignKey("collection_items.id", ondelete="CASCADE"),
        nullable=False,
    )
    maintenance_type: Mapped[str] = mapped_column(String(50), nullable=False)
    due_date: Mapped[date] = mapped_column(Date, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    interval_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_done: Mapped[bool] = mapped_column(Boolean, default=False)
    done_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    done_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    #: Set once the materials were deducted from stock (makes the deduction idempotent).
    stock_deducted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    collection_item: Mapped[CollectionItem] = relationship(
        back_populates="maintenance_schedules",
    )
    materials: Mapped[list[MaintenanceMaterial]] = relationship(
        back_populates="schedule",
        cascade="all, delete-orphan",
        passive_deletes=True,
        lazy="selectin",
        order_by="MaintenanceMaterial.name",
    )
    links: Mapped[list[MaintenanceLink]] = relationship(
        back_populates="schedule",
        cascade="all, delete-orphan",
        passive_deletes=True,
        lazy="selectin",
        order_by="MaintenanceLink.created_at",
    )

    def __repr__(self) -> str:
        return (
            f"<MaintenanceSchedule(id={self.id!r}, "
            f"type={self.maintenance_type!r}, due={self.due_date!r})>"
        )


class MaintenanceMaterial(UUIDMixin, Base):
    """A consumable (with quantity) needed by a maintenance task.

    ``name``/``unit`` are snapshots, so a deleted consumable never breaks the task.
    """

    __tablename__ = "maintenance_materials"
    __table_args__ = (
        UniqueConstraint("maintenance_id", "consumable_id", name="uq_maintenance_material"),
    )

    maintenance_id: Mapped[str] = mapped_column(
        DBUUID(), ForeignKey("maintenance_schedules.id", ondelete="CASCADE"), nullable=False,
        index=True,
    )
    consumable_id: Mapped[str | None] = mapped_column(
        DBUUID(), ForeignKey("consumables.id", ondelete="SET NULL"), nullable=True
    )
    quantity: Mapped[float] = mapped_column(Float, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    unit: Mapped[str] = mapped_column(String(30), nullable=False, default="u")

    schedule: Mapped[MaintenanceSchedule] = relationship(back_populates="materials")


class MaintenanceLink(UUIDMixin, Base):
    """An external link (manual, diagram, video, purchase...) attached to a task."""

    __tablename__ = "maintenance_links"

    maintenance_id: Mapped[str] = mapped_column(
        DBUUID(), ForeignKey("maintenance_schedules.id", ondelete="CASCADE"), nullable=False,
        index=True,
    )
    url: Mapped[str] = mapped_column(String(2000), nullable=False)
    title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    kind: Mapped[str] = mapped_column(String(20), nullable=False, default="other")
    provider: Mapped[str] = mapped_column(String(20), nullable=False, default="web")
    video_id: Mapped[str | None] = mapped_column(String(20), nullable=True)
    host: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), nullable=False
    )

    schedule: Mapped[MaintenanceSchedule] = relationship(back_populates="links")
