"""SQLAlchemy model for document attachments of a collection item."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from api.models.base import DBUUID, Base, UUIDMixin


class ItemAttachment(UUIDMixin, Base):
    """A PDF or image document (invoice, manual, grading certificate) of an item."""

    __tablename__ = "item_attachments"

    collection_item_id: Mapped[str] = mapped_column(
        DBUUID(),
        ForeignKey("collection_items.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    #: invoice | manual | certificate | other
    kind: Mapped[str] = mapped_column(String(30), nullable=False, default="other")
    #: Path relative to ``UPLOAD_DIR`` (never served statically; see the download route).
    file_path: Mapped[str] = mapped_column(String(1000), nullable=False)
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False)
    mime_type: Mapped[str] = mapped_column(String(100), nullable=False)
    title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    uploaded_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), nullable=False,
    )

    def __repr__(self) -> str:
        return f"<ItemAttachment(id={self.id!r}, file_name={self.file_name!r})>"
