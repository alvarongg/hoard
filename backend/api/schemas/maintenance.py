"""Pydantic schemas for maintenance schedules."""

from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from api.schemas._types import StrUUID


class MaterialInput(BaseModel):
    """A consumable needed by a maintenance task, with the quantity."""

    consumable_id: StrUUID
    quantity: float = Field(..., gt=0, le=1_000_000)
    unit: str | None = Field(
        None, min_length=1, max_length=30,
        description="Unit of the requested quantity; must be convertible to the stock unit",
    )


class MaterialResponse(BaseModel):
    """A material of a task. ``available`` is the current stock (None if deleted)."""

    model_config = ConfigDict(from_attributes=True)

    consumable_id: StrUUID | None = None
    name: str
    unit: str
    quantity: float
    available: float | None = None
    shortage: bool = False
    consumable_deleted: bool = False
    reusable: bool = Field(False, description="Tool: needed, but never deducted from stock")
    expires_on: date | None = None
    expired: bool = Field(False, description="Expired (or expires before the task is due)")


LinkKind = Literal["manual", "diagram", "video", "purchase", "other"]


class LinkInput(BaseModel):
    """An external link of a task. ``kind`` defaults to the detected suggestion."""

    url: str = Field(..., min_length=1, max_length=2000)
    title: str | None = Field(None, max_length=200)
    kind: LinkKind | None = Field(None, description="Defaults to the detected kind")


class LinkUpdate(BaseModel):
    """Edit the type and/or title of a link (the URL is immutable)."""

    title: str | None = Field(None, max_length=200)
    kind: LinkKind | None = None


class LinkResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: StrUUID
    maintenance_id: StrUUID
    url: str
    title: str | None = None
    kind: LinkKind
    provider: str
    video_id: str | None = None
    host: str | None = None
    created_at: datetime


class MaintenanceCreate(BaseModel):
    """Schedule a maintenance review for a collection item."""

    maintenance_type: str = Field(..., min_length=1, max_length=50)
    due_date: date = Field(..., description="When the review is due")
    notes: str | None = Field(None, description="Optional notes")
    interval_days: int | None = Field(
        None, ge=1, le=3650, description="Repeat every N days once completed"
    )
    materials: list[MaterialInput] = Field(default_factory=list)
    links: list[LinkInput] = Field(default_factory=list)


class MaintenanceUpdate(BaseModel):
    """Update a maintenance schedule (e.g. mark done, reschedule)."""

    maintenance_type: str | None = Field(None, max_length=50)
    due_date: date | None = None
    notes: str | None = None
    interval_days: int | None = Field(None, ge=1, le=3650)
    is_done: bool | None = None
    done_date: date | None = None
    done_notes: str | None = None
    materials: list[MaterialInput] | None = Field(
        None, description="Replaces the task's materials when given"
    )


class MaintenanceComplete(BaseModel):
    """Mark a review done; recurring schedules create the next one."""

    done_date: date | None = Field(None, description="Defaults to today")
    done_notes: str | None = None
    deduct_stock: bool = Field(
        False, description="Subtract the task's materials from the consumables stock"
    )


class MaintenanceResponse(BaseModel):
    id: StrUUID
    collection_item_id: StrUUID
    maintenance_type: str
    due_date: date
    notes: str | None = None
    interval_days: int | None = None
    is_done: bool
    done_date: date | None = None
    done_notes: str | None = None
    stock_deducted_at: datetime | None = None
    materials: list[MaterialResponse] = Field(default_factory=list)
    links: list[LinkResponse] = Field(default_factory=list)
    has_shortage: bool = False
    has_expired_material: bool = False
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class MaintenanceEntry(MaintenanceResponse):
    """A schedule with its item and urgency (for calendar / list views)."""

    item_title: str = ""
    collection_id: StrUUID | None = None
    is_overdue: bool = False
    days_until_due: int = 0


class DeductedMaterial(BaseModel):
    consumable_id: StrUUID
    name: str
    unit: str
    requested: float
    quantity: float = Field(..., description="Actually deducted (never below zero stock)")


class SkippedMaterial(BaseModel):
    name: str
    unit: str
    requested: float
    reason: str = Field(..., description="deleted | no_stock")


class ReusableMaterial(BaseModel):
    """A tool needed by the task: nothing is deducted from its stock."""

    name: str
    unit: str
    quantity: float
    available: bool = Field(True, description="False when the tool has no stock (0)")


class StockDeduction(BaseModel):
    deducted: list[DeductedMaterial] = Field(default_factory=list)
    skipped: list[SkippedMaterial] = Field(default_factory=list)
    reusable: list[ReusableMaterial] = Field(default_factory=list)


class MaintenanceCompleteResult(BaseModel):
    completed: MaintenanceResponse
    next: MaintenanceResponse | None = None
    deduction: StockDeduction | None = None
