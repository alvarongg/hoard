"""Schema describing what was linked to a collection automatically."""

from __future__ import annotations

from pydantic import BaseModel, Field

from api.schemas._types import StrUUID


class NamedRef(BaseModel):
    """Id and display name of a catalog or sub-category."""

    id: StrUUID
    name: str


class AutoAssigned(BaseModel):
    """Catalogs / sub-categories added to a collection so an item could enter it."""

    collection_id: StrUUID
    collection_name: str
    catalog_ids: list[StrUUID] = Field(default_factory=list)
    sub_category_ids: list[StrUUID] = Field(default_factory=list)
    catalogs: list[NamedRef] = Field(default_factory=list)
    sub_categories: list[NamedRef] = Field(default_factory=list)
