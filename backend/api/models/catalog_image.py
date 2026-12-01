"""Offline mirror of catalog images (one row per distinct source URL)."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, Index, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from api.models.base import Base, UUIDMixin

#: Mirror states.
STATUS_PENDING = "pending"
STATUS_DONE = "done"
STATUS_FAILED = "failed"
#: The source has no picture (404/410): skipped, shown with the placeholder.
STATUS_MISSING = "missing"


class CatalogImage(UUIDMixin, Base):
    """A source image URL and the state of its local WebP copy.

    The local file lives at ``UPLOAD_DIR/catalog/<url_hash[:2]>/<url_hash>.webp``
    where ``url_hash`` is the sha256 of the source URL, so the path is
    deterministic and the same URL is never downloaded twice.
    """

    __tablename__ = "catalog_images"
    __table_args__ = (
        Index("ix_catalog_images_status", "status"),
    )

    url_hash: Mapped[str] = mapped_column(
        String(64), nullable=False, unique=True, index=True,
    )
    source_url: Mapped[str] = mapped_column(String(2000), nullable=False)
    status: Mapped[str] = mapped_column(
        String(12), nullable=False, default=STATUS_PENDING,
    )
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    #: Machine-readable failure reason (rate_limited, not_image, html, lfs_pointer...).
    error_kind: Mapped[str | None] = mapped_column(String(30), nullable=True)
    #: Transient failures are retried automatically once this time has passed.
    retry_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    size_bytes: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    width: Mapped[int | None] = mapped_column(Integer, nullable=True)
    height: Mapped[int | None] = mapped_column(Integer, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now(), nullable=False,
    )

    def __repr__(self) -> str:
        return f"<CatalogImage(url_hash={self.url_hash[:8]!r}, status={self.status!r})>"
