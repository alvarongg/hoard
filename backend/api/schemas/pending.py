"""Pydantic schemas for pending data-completion tasks."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from api.schemas._types import StrUUID


class PendingEntityInfo(BaseModel):
    """Human-readable description of the entity a pending points at."""

    exists: bool = Field(True, description="False when the entity no longer exists")
    title: str | None = None
    subtitle: str | None = Field(None, description="Catalog item subtitle / supplier type")
    cover_url: str | None = None
    cover_fallback_url: str | None = None
    catalog_id: StrUUID | None = None
    catalog_name: str | None = None
    sub_category_name: str | None = None
    year: int | None = None
    region: str | None = None
    collection_id: StrUUID | None = Field(
        None, description="A collection that owns the item (catalog items only)"
    )
    collection_name: str | None = None
    collection_item_id: StrUUID | None = None
    current_values: dict[str, str | None] = Field(
        default_factory=dict, description="Current value of each missing field"
    )


class PendingResponse(BaseModel):
    """A pending completion record."""

    id: StrUUID
    entity_type: str
    entity_id: StrUUID
    missing_fields: list[str]
    status: str
    created_at: datetime
    resolved_at: datetime | None = None
    entity: PendingEntityInfo | None = None

    model_config = ConfigDict(from_attributes=True)


class PendingResolve(BaseModel):
    """Payload to resolve a pending: fields now completed."""

    completed_fields: list[str] = Field(
        default_factory=list,
        description="Field names that have now been filled in",
    )
