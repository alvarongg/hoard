"""Duplicate detection and copy comparison for owned items.

Every ``CollectionItem`` is one physical copy. Several copies of the same
catalog edition can live in one collection; one copy can also be shared by
several collections through memberships.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import CatalogItem
from api.models.collection import (
    Collection,
    CollectionItem,
    CollectionItemMembership,
    membership_filter,
)
from api.services.item_parts_service import ItemPartsService
from core.exceptions import NotFoundError


def _copy_summary(item: CollectionItem, collection_ids: list[str]) -> dict:
    return {
        "id": item.id,
        "collection_id": item.collection_id,
        "collection_ids": collection_ids,
        "condition": item.condition,
        "is_complete": item.is_complete,
        "parts_summary": item.parts_summary,
        "created_at": item.created_at,
    }


def differing_keys(copies: list[dict]) -> list[str]:
    """Keys (``condition`` and part keys) whose value is not the same in every copy."""
    if len(copies) < 2:
        return []
    out: list[str] = []
    if len({c["condition"] for c in copies}) > 1:
        out.append("condition")
    keys = [p["key"] for p in copies[0]["parts"]]
    for key in keys:
        states = {
            (p["is_present"], p["condition"])
            for c in copies
            for p in c["parts"]
            if p["key"] == key
        }
        if len(states) > 1:
            out.append(key)
    return out


class ItemCopiesService:
    """Finds existing copies of a catalog item and compares sibling copies."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def _collection_ids(self, item_ids: list[str]) -> dict[str, set[str]]:
        rows = await self._db.execute(
            select(
                CollectionItemMembership.collection_item_id,
                CollectionItemMembership.collection_id,
            ).where(CollectionItemMembership.collection_item_id.in_(item_ids))
        )
        out: dict[str, set[str]] = {i: set() for i in item_ids}
        for item_id, cid in rows.all():
            out[item_id].add(cid)
        return out

    async def duplicate_check(self, collection_id: str, catalog_item_id: str) -> dict:
        """Copies of ``catalog_item_id`` already in this collection or in others.

        Raises:
            NotFoundError: If the collection or catalog item does not exist.
        """
        if await self._db.get(Collection, collection_id) is None:
            raise NotFoundError(f"Collection '{collection_id}' not found")
        if await self._db.get(CatalogItem, catalog_item_id) is None:
            raise NotFoundError(f"Catalog item '{catalog_item_id}' not found")
        items = list(
            (
                await self._db.execute(
                    select(CollectionItem)
                    .where(CollectionItem.catalog_item_id == catalog_item_id)
                    .order_by(CollectionItem.created_at, CollectionItem.id)
                )
            ).scalars()
        )
        member = await self._collection_ids([i.id for i in items]) if items else {}
        names = {
            c.id: c.name
            for c in (await self._db.execute(select(Collection))).scalars()
        }
        here: list[dict] = []
        elsewhere: list[dict] = []
        for item in items:
            cols = sorted(member.get(item.id, set()) | {item.collection_id})
            row = _copy_summary(item, cols)
            row["collection_names"] = [names.get(c, "") for c in cols]
            (here if collection_id in cols else elsewhere).append(row)
        return {
            "catalog_item_id": catalog_item_id,
            "in_collection": here,
            "elsewhere": elsewhere,
            "has_duplicates": bool(here or elsewhere),
        }

    async def compare(self, item_id: str, collection_id: str | None = None) -> dict:
        """Side-by-side state (overall and per part) of the sibling copies.

        Siblings are the copies of the same catalog edition held by
        ``collection_id`` (default: the copy's home collection).

        Raises:
            NotFoundError: If the copy does not exist.
        """
        item = await self._db.get(CollectionItem, item_id)
        if item is None:
            raise NotFoundError(f"Collection item '{item_id}' not found")
        scope = collection_id or item.collection_id
        siblings = list(
            (
                await self._db.execute(
                    select(CollectionItem)
                    .where(
                        CollectionItem.catalog_item_id == item.catalog_item_id,
                        membership_filter(scope),
                    )
                    .order_by(CollectionItem.created_at, CollectionItem.id)
                )
            ).scalars()
        )
        if all(s.id != item.id for s in siblings):
            siblings.insert(0, item)
        parts_service = ItemPartsService(self._db)
        copies: list[dict] = []
        template: list[dict] = []
        for index, sibling in enumerate(siblings, start=1):
            data = await parts_service.list_parts(sibling.id)
            template = template or [
                {k: p[k] for k in ("key", "name_es", "name_en", "role")}
                for p in data["parts"]
            ]
            copies.append(
                {
                    "id": sibling.id,
                    "index": index,
                    "condition": sibling.condition,
                    "is_complete": sibling.is_complete,
                    "parts_summary": sibling.parts_summary,
                    "parts": [
                        {
                            "key": p["key"],
                            "is_present": p["is_present"],
                            "condition": p["condition"],
                            "condition_notes": p["condition_notes"],
                        }
                        for p in data["parts"]
                    ],
                }
            )
        return {
            "catalog_item_id": item.catalog_item_id,
            "collection_id": scope,
            "count": len(copies),
            "parts": template,
            "copies": copies,
            "differences": differing_keys(copies),
        }
