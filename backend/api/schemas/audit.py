"""Schemas for the change-history endpoints."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict

from api.schemas._types import StrUUID


class AuditEntryResponse(BaseModel):
    """One history row."""

    model_config = ConfigDict(from_attributes=True)

    id: StrUUID
    entity_type: str
    entity_id: StrUUID
    entity_label: str | None = None
    action: str
    field: str | None = None
    old_value: Any = None
    new_value: Any = None
    actor_name: str | None = None
    created_at: datetime
