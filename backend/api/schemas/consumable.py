"""Pydantic v2 schemas for the consumables stock."""

from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from api.schemas._types import StrUUID

MovementKind = Literal["in", "out", "adjust"]
#: Suggested categories; the field is free text so the user can add their own.
#: Ordered by group (power, care, workshop, organization). The first six keys are the
#: original ones and stay valid for existing rows.
DEFAULT_CONSUMABLE_CATEGORIES: tuple[str, ...] = (
    "batteries",
    "rechargeable",
    "button_cell",
    "chargers",
    "lighting",
    "cleaning",
    "cloths",
    "preservation",
    "adhesives",
    "tools",
    "spare_parts",
    "packaging",
    "storage",
    "stationery",
    "printing",
    "other",
)
MAX_QUANTITY = 1_000_000
DEFAULT_EXPIRY_WARN_DAYS = 30
MAX_EXPIRY_WARN_DAYS = 3650
#: Category whose items are reusable (not consumed) by default.
REUSABLE_CATEGORY = "tools"
ExpiryStatus = Literal["none", "ok", "soon", "expired"]


class ConsumableBase(BaseModel):
    """Editable fields of a consumable (the quantity changes only via movements)."""

    name: str = Field(..., min_length=1, max_length=200)
    category: str = Field("other", min_length=1, max_length=100)
    unit: str = Field("u", min_length=1, max_length=30)
    min_stock: float = Field(0, ge=0, le=MAX_QUANTITY)
    location_id: StrUUID | None = None
    notes: str | None = None
    expires_on: date | None = Field(None, description="Expiry date (one per consumable)")
    expiry_warn_days: int = Field(
        DEFAULT_EXPIRY_WARN_DAYS, ge=0, le=MAX_EXPIRY_WARN_DAYS,
        description="Days before expiry in which it is flagged as 'soon'",
    )


class ConsumableCreate(ConsumableBase):
    """Create a consumable; ``quantity`` is recorded as its first movement."""

    quantity: float = Field(0, ge=0, le=MAX_QUANTITY)
    consumes_on_use: bool | None = Field(
        None, description="False = reusable (tool). Defaults to False for the tools category"
    )


class ConsumableUpdate(BaseModel):
    """Partial update (all optional)."""

    name: str | None = Field(None, min_length=1, max_length=200)
    category: str | None = Field(None, min_length=1, max_length=100)
    unit: str | None = Field(None, min_length=1, max_length=30)
    min_stock: float | None = Field(None, ge=0, le=MAX_QUANTITY)
    location_id: StrUUID | None = None
    notes: str | None = None
    expires_on: date | None = None
    expiry_warn_days: int | None = Field(None, ge=0, le=MAX_EXPIRY_WARN_DAYS)
    consumes_on_use: bool | None = None


class ConsumableResponse(ConsumableBase):
    model_config = ConfigDict(from_attributes=True)

    id: StrUUID
    quantity: float
    consumes_on_use: bool = True
    expiry_status: ExpiryStatus = "none"
    days_to_expiry: int | None = None
    has_photo: bool = False
    location_path: str | None = None
    is_low: bool = False
    is_out: bool = False
    created_at: datetime
    updated_at: datetime


class ConsumableSummary(BaseModel):
    """Counters and the list of consumables at/below their minimum."""

    total: int
    low_count: int
    out_count: int
    expired_count: int = 0
    expiring_count: int = 0
    low: list[ConsumableResponse]


class MovementCreate(BaseModel):
    """Register a movement. For ``adjust`` the quantity is the NEW stock level."""

    kind: MovementKind
    quantity: float = Field(..., ge=0, le=MAX_QUANTITY)
    reason: str | None = Field(None, max_length=300)
    occurred_on: date | None = Field(None, description="Defaults to today")
    expires_on: date | None = Field(
        None, description="Only for 'in': new expiry date of the restocked units"
    )


class MovementResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: StrUUID
    consumable_id: StrUUID
    kind: str
    delta: float
    quantity_after: float
    reason: str | None = None
    occurred_on: date
    maintenance_id: StrUUID | None = None
    created_at: datetime


class CategoriesResponse(BaseModel):
    categories: list[str]
    counts: dict[str, int] = Field(default_factory=dict)


class ExpiryEvent(BaseModel):
    """A consumable expiry shown as an event of the maintenance calendar."""

    consumable_id: StrUUID
    name: str
    expires_on: date
    status: ExpiryStatus
    days_to_expiry: int
