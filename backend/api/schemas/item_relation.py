"""Pydantic v2 schemas for typed relations between owned copies."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from api.schemas._types import StrUUID

RELATION_TYPES = ("manual", "box", "dlc", "console", "accessory", "related")
RelationType = Literal["manual", "box", "dlc", "console", "accessory", "related"]
#: Types without a direction ("related" reads the same from both sides).
SYMMETRIC_TYPES = frozenset({"related"})


class ItemRelationCreate(BaseModel):
    """Link ``related_item_id`` to the item as its ``relation_type``.

    ``relation_type`` describes what the related item is for this one: a
    ``manual`` relation says "the related item is a manual of this item".
    """

    related_item_id: StrUUID
    relation_type: RelationType


class RelatedItemSummary(BaseModel):
    """Minimal card of the item on the other end of a relation."""

    id: StrUUID
    title: str
    collection_id: StrUUID
    condition: str
    catalog_name: str | None = None
    primary_image_path: str | None = None


class ItemRelationResponse(BaseModel):
    """A relation seen from one item."""

    id: StrUUID
    relation_type: str
    #: ``outgoing``: the other item is this item's ``relation_type``.
    #: ``incoming``: this item is the other item's ``relation_type``.
    direction: Literal["outgoing", "incoming"]
    item: RelatedItemSummary
    created_at: datetime = Field(...)

    model_config = ConfigDict(from_attributes=True)
