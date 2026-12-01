"""SQLAlchemy model for typed relations between owned copies."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from api.models.base import DBUUID, Base, UUIDMixin


class ItemRelation(UUIDMixin, Base):
    """``to_item`` is a ``relation_type`` of ``from_item`` (e.g. a manual of a game).

    Links two separate physical copies. Parts of one copy (box, manual in the
    same package) live in ``item_components`` instead.
    """

    __tablename__ = "item_relations"
    __table_args__ = (
        UniqueConstraint(
            "from_item_id", "to_item_id", "relation_type", name="uq_item_relations_triple",
        ),
    )

    from_item_id: Mapped[str] = mapped_column(
        DBUUID(),
        ForeignKey("collection_items.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    to_item_id: Mapped[str] = mapped_column(
        DBUUID(),
        ForeignKey("collection_items.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    relation_type: Mapped[str] = mapped_column(String(30), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), nullable=False,
    )

    def __repr__(self) -> str:
        return f"<ItemRelation({self.from_item_id!r} -{self.relation_type}-> {self.to_item_id!r})>"
