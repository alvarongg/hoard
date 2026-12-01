"""Schemas for tags and smart lists (saved filters)."""

from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from api.schemas._types import StrUUID
from api.services.collection_search_service import SORTS, SearchParams

MAX_TAGS_PER_ITEM = 20
MAX_TAG_LENGTH = 30


def normalize_tags(tags: list[str] | None) -> list[str] | None:
    """Trim, drop empties and case-insensitive duplicates, keep the first spelling."""
    if tags is None:
        return None
    seen: dict[str, str] = {}
    for raw in tags:
        tag = raw.strip()[:MAX_TAG_LENGTH]
        if tag:
            seen.setdefault(tag.lower(), tag)
    return list(seen.values())[:MAX_TAGS_PER_ITEM]


class SmartListFilter(BaseModel):
    """The filter a smart list stores: same names as ``/my-items/search``."""

    q: str | None = Field(None, max_length=200)
    collection_ids: list[str] = Field(default_factory=list)
    kinds: list[str] = Field(default_factory=list)
    platforms: list[str] = Field(default_factory=list)
    regions: list[str] = Field(default_factory=list)
    countries: list[str] = Field(default_factory=list)
    year_min: int | None = None
    year_max: int | None = None
    conditions: list[str] = Field(default_factory=list)
    parts: list[str] = Field(default_factory=list)
    authenticity: list[str] = Field(default_factory=list)
    to_complete: bool | None = None
    to_improve: bool | None = None
    sources: list[str] = Field(default_factory=list)
    paid_min: float | None = None
    paid_max: float | None = None
    value_min: float | None = None
    value_max: float | None = None
    acquired_from: date | None = None
    acquired_to: date | None = None
    has_photos: bool | None = None
    has_price: bool | None = None
    tags: list[str] = Field(default_factory=list)
    sort: str = "recent"

    def to_params(self, page: int = 1, page_size: int = 24) -> SearchParams:
        """Build the search parameters this filter describes."""
        data = self.model_dump()
        data["sort"] = data["sort"] if data["sort"] in SORTS else "recent"
        return SearchParams(**data, page=page, page_size=page_size)


class SmartListCreate(BaseModel):
    """Create a smart list."""

    name: str = Field(..., min_length=1, max_length=100)
    description: str | None = None
    definition: SmartListFilter


class SmartListUpdate(BaseModel):
    """Partially update a smart list."""

    name: str | None = Field(None, min_length=1, max_length=100)
    description: str | None = None
    definition: SmartListFilter | None = None


class SmartListResponse(BaseModel):
    """A saved smart list."""

    model_config = ConfigDict(from_attributes=True)

    id: StrUUID
    name: str
    description: str | None = None
    definition: SmartListFilter
    created_at: datetime


class TagCount(BaseModel):
    """A tag and how many copies carry it."""

    tag: str
    count: int
