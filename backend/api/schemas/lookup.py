"""Schemas for barcode / title lookup against the local catalog."""

from __future__ import annotations

from pydantic import BaseModel, Field


class LookupMatch(BaseModel):
    """A local catalog item proposed for a scanned code or a title query."""

    catalog_item_id: str
    catalog_id: str
    catalog_name: str
    title: str
    cover_image_url: str | None = None
    barcode: str | None = None
    owned_count: int = Field(0, description="Copies already in any collection")


class LookupResponse(BaseModel):
    """Result of ``GET /lookup``: the canonical code and its local matches."""

    code: str | None = Field(None, description="Canonical EAN-13 (None if unreadable)")
    valid: bool
    matches: list[LookupMatch] = Field(default_factory=list)
    owned_item_ids: list[str] = Field(
        default_factory=list,
        description="Collection items already carrying this barcode",
    )


class ExistingValue(BaseModel):
    """A distinct value already stored for a free-text field, with its usage count."""

    value: str
    count: int
