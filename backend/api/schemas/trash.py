"""Schemas for the trash endpoints."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

TrashEntityType = Literal["collection_item", "catalog_item", "wishlist_item"]


class TrashEntryResponse(BaseModel):
    """A trashed row."""

    entity_type: TrashEntityType
    entity_id: str
    label: str
    deleted_at: datetime


class TrashSettings(BaseModel):
    """Trash retention settings."""

    retention_days: int = Field(
        ..., ge=0, le=3650, description="Days a trashed row is kept (0 = until emptied by hand)"
    )


class TrashCount(BaseModel):
    """How many rows an operation removed."""

    purged: int
