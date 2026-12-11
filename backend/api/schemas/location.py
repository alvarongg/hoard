"""Schemas for the location tree, QR labels and audits."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from api.schemas._types import LocationKindValue, StrUUID


class LocationCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    parent_id: str | None = None
    kind: LocationKindValue = Field(
        None, max_length=30, description="Stable key (house, room, shelf, box...) or custom text"
    )
    notes: str | None = None


class LocationUpdate(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=200)
    parent_id: str | None = Field(None, description="New parent (null = move to the root)")
    kind: LocationKindValue = Field(None, max_length=30)
    notes: str | None = None
    sort_order: int | None = None


class LocationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: StrUUID
    parent_id: StrUUID | None = None
    name: str
    kind: LocationKindValue = None
    notes: str | None = None
    sort_order: int = 0


class LocationNode(LocationResponse):
    """Tree node with direct and total (with descendants) item counts."""

    item_count: int = 0
    total_item_count: int = 0
    children: list[LocationNode] = Field(default_factory=list)


class Breadcrumb(BaseModel):
    id: str
    name: str
    kind: LocationKindValue = None


class LocationDetail(LocationResponse):
    breadcrumbs: list[Breadcrumb] = Field(default_factory=list)
    item_count: int = 0
    total_item_count: int = 0


class LocationItem(BaseModel):
    """Compact item row for the "what is here" view."""

    id: str
    title: str
    collection_id: str
    collection_name: str | None = None
    condition: str | None = None
    location_id: str | None = None
    location_path: str | None = None
    primary_image_path: str | None = None


class MoveItemsRequest(BaseModel):
    item_ids: list[str] = Field(..., min_length=1, max_length=2000)
    location_id: str | None = Field(None, description="Target location (null = unassign)")


class MoveItemsResponse(BaseModel):
    moved: int


class ResolvedTarget(BaseModel):
    kind: Literal["location", "item"]
    id: str
    path: str = Field(..., description="Frontend route to open")


class LabelRequestEntry(BaseModel):
    kind: Literal["location", "item"]
    id: str


class LabelRequest(BaseModel):
    labels: list[LabelRequestEntry] = Field(..., min_length=1, max_length=500)


class Label(BaseModel):
    kind: Literal["location", "item"]
    id: str
    title: str
    subtitle: str | None = None
    url: str
    svg: str


# --- audits -------------------------------------------------------------


class AuditCreate(BaseModel):
    location_id: str
    include_descendants: bool = True
    notes: str | None = None


class AuditMark(BaseModel):
    item_id: str
    status: Literal["found", "missing", "pending"] = "found"


class AuditScan(BaseModel):
    code: str = Field(..., min_length=1, max_length=2000)


class AuditApply(BaseModel):
    unassign_missing: bool = Field(
        False, description="Also clear the location of items reported missing"
    )


class AuditEntryResponse(BaseModel):
    id: str
    item_id: str
    title: str
    status: str
    previous_location_id: str | None = None
    previous_location_path: str | None = None
    checked_at: datetime | None = None


class AuditSummary(BaseModel):
    expected: int = 0
    found: int = 0
    missing: int = 0
    surplus: int = 0
    pending: int = 0


class AuditResponse(BaseModel):
    id: str
    location_id: str
    location_path: str
    include_descendants: bool
    status: str
    notes: str | None = None
    created_at: datetime
    closed_at: datetime | None = None
    applied_at: datetime | None = None
    summary: AuditSummary
    entries: list[AuditEntryResponse] = Field(default_factory=list)


class AuditListItem(BaseModel):
    id: str
    location_id: str
    location_path: str
    status: str
    created_at: datetime
    applied_at: datetime | None = None
    summary: AuditSummary


class AuditApplyResult(BaseModel):
    moved_surplus: int
    unassigned_missing: int
