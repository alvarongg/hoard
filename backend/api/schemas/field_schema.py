"""Schemas for per-category custom field definitions."""

from __future__ import annotations

import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from api.schemas._types import StrUUID

FieldType = Literal["text", "number", "date", "boolean", "select"]
FIELD_NAME_PATTERN = re.compile(r"^[a-z][a-z0-9_]{0,49}$")
MAX_SELECT_OPTIONS = 50


class FieldSchemaBase(BaseModel):
    """Shared editable attributes."""

    field_label: str = Field(..., min_length=1, max_length=200)
    field_options: dict | None = Field(
        None, description='For "select": {"values": ["A", "B"]}'
    )
    is_required: bool = False
    is_searchable: bool = True
    default_value: str | None = None
    help_text: str | None = None
    sort_order: int = 0

    @field_validator("field_options")
    @classmethod
    def _clean_options(cls, value: dict | None) -> dict | None:
        if value is None:
            return None
        values = [str(v).strip() for v in value.get("values", []) if str(v).strip()]
        if len(set(values)) != len(values) or len(values) > MAX_SELECT_OPTIONS:
            raise ValueError("options must be unique and at most 50")
        return {"values": values}


class FieldSchemaCreate(FieldSchemaBase):
    """Create a field definition for a sub-category."""

    sub_category_id: str
    field_name: str = Field(..., description="Stable key (a-z, 0-9, _)")
    field_type: FieldType

    @field_validator("field_name")
    @classmethod
    def _check_name(cls, value: str) -> str:
        if not FIELD_NAME_PATTERN.match(value):
            raise ValueError("field_name must match ^[a-z][a-z0-9_]{0,49}$")
        return value

    @model_validator(mode="after")
    def _select_needs_options(self) -> FieldSchemaCreate:
        if self.field_type == "select" and not (self.field_options or {}).get("values"):
            raise ValueError("a select field needs at least one option")
        return self


class FieldSchemaUpdate(BaseModel):
    """Edit a definition (key and type are fixed once created)."""

    field_label: str | None = Field(None, min_length=1, max_length=200)
    field_options: dict | None = None
    is_required: bool | None = None
    is_searchable: bool | None = None
    default_value: str | None = None
    help_text: str | None = None
    sort_order: int | None = None

    _clean_options = field_validator("field_options")(FieldSchemaBase._clean_options.__func__)  # type: ignore[attr-defined]


class FieldSchemaResponse(FieldSchemaBase):
    """A stored definition."""

    model_config = ConfigDict(from_attributes=True)

    id: StrUUID
    sub_category_id: StrUUID
    field_name: str
    field_type: str
    created_at: datetime
