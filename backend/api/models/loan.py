"""SQLAlchemy model for lending a collection item to someone."""

from __future__ import annotations

from datetime import date
from typing import TYPE_CHECKING

from sqlalchemy import Date, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from api.models.base import DBUUID, Base, TimestampMixin, UUIDMixin

if TYPE_CHECKING:
    from api.models.collection import CollectionItem

LOAN_ACTIVE = "active"
LOAN_RETURNED = "returned"


class ItemLoan(UUIDMixin, TimestampMixin, Base):
    """A loan of a collection item. ``status`` is ``active`` until returned."""

    __tablename__ = "item_loans"

    collection_item_id: Mapped[str] = mapped_column(
        DBUUID(), ForeignKey("collection_items.id", ondelete="CASCADE"), nullable=False
    )
    borrower_name: Mapped[str] = mapped_column(String(200), nullable=False)
    borrower_contact: Mapped[str | None] = mapped_column(String(200), nullable=True)
    loaned_at: Mapped[date] = mapped_column(Date, nullable=False)
    expected_return: Mapped[date | None] = mapped_column(Date, nullable=True)
    returned_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default=LOAN_ACTIVE)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    collection_item: Mapped[CollectionItem] = relationship()

    def __repr__(self) -> str:
        return f"<ItemLoan(id={self.id!r}, to={self.borrower_name!r}, status={self.status!r})>"
