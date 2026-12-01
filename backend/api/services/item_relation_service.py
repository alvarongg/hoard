"""Typed relations between owned copies (game <-> manual <-> box <-> DLC <-> console).

Parts of one copy (box, manual in the same package) are modelled by
``item_components``; this links *separate* copies.
"""

from __future__ import annotations

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from api.models.catalog import CatalogItem
from api.models.collection import CollectionItem
from api.models.image import ItemImage
from api.models.item_relation import ItemRelation
from api.schemas.item_relation import SYMMETRIC_TYPES, ItemRelationCreate
from core.exceptions import DuplicateError, NotFoundError, ValidationError


class ItemRelationService:
    """Create, list and delete relations between collection items."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def list_for_item(self, item_id: str) -> list[dict]:
        """Relations of an item (both directions) with a summary of the other side.

        Raises:
            NotFoundError: If the item does not exist.
        """
        await self._require_item(item_id)
        relations = (
            await self._db.execute(
                select(ItemRelation)
                .where(
                    or_(ItemRelation.from_item_id == item_id, ItemRelation.to_item_id == item_id)
                )
                .order_by(ItemRelation.created_at)
            )
        ).scalars().all()
        other_ids = {
            r.to_item_id if r.from_item_id == item_id else r.from_item_id for r in relations
        }
        summaries = await self._summaries(other_ids)
        return [
            {
                "id": r.id,
                "relation_type": r.relation_type,
                "direction": "outgoing" if r.from_item_id == item_id else "incoming",
                "item": summaries[r.to_item_id if r.from_item_id == item_id else r.from_item_id],
                "created_at": r.created_at,
            }
            for r in relations
        ]

    async def create(self, item_id: str, data: ItemRelationCreate) -> dict:
        """Link another copy to ``item_id``.

        Raises:
            NotFoundError: If either item does not exist.
            ValidationError: If an item is linked to itself.
            DuplicateError: If the same link already exists.
        """
        await self._require_item(item_id)
        await self._require_item(data.related_item_id)
        if item_id == data.related_item_id:
            raise ValidationError("Un ítem no puede relacionarse consigo mismo")
        if await self._exists(item_id, data.related_item_id, data.relation_type):
            raise DuplicateError("Esta relación ya existe")
        self._db.add(
            ItemRelation(
                from_item_id=item_id,
                to_item_id=data.related_item_id,
                relation_type=data.relation_type,
            )
        )
        await self._db.commit()
        created = [
            r
            for r in await self.list_for_item(item_id)
            if r["direction"] == "outgoing"
            and r["item"]["id"] == data.related_item_id
            and r["relation_type"] == data.relation_type
        ]
        return created[0]

    async def delete(self, relation_id: str) -> None:
        """Remove a relation.

        Raises:
            NotFoundError: If it does not exist.
        """
        relation = await self._db.get(ItemRelation, relation_id)
        if relation is None:
            raise NotFoundError(f"Relation '{relation_id}' not found")
        await self._db.delete(relation)
        await self._db.commit()

    async def _exists(self, from_id: str, to_id: str, relation_type: str) -> bool:
        condition = (ItemRelation.from_item_id == from_id) & (ItemRelation.to_item_id == to_id)
        if relation_type in SYMMETRIC_TYPES:
            condition = condition | (
                (ItemRelation.from_item_id == to_id) & (ItemRelation.to_item_id == from_id)
            )
        found = await self._db.scalar(
            select(ItemRelation.id).where(condition, ItemRelation.relation_type == relation_type)
        )
        return found is not None

    async def _require_item(self, item_id: str) -> None:
        if await self._db.get(CollectionItem, item_id) is None:
            raise NotFoundError(f"Collection item '{item_id}' not found")

    async def _summaries(self, ids: set[str]) -> dict[str, dict]:
        if not ids:
            return {}
        items = (
            await self._db.execute(
                select(CollectionItem)
                .options(selectinload(CollectionItem.catalog_item).selectinload(CatalogItem.catalog))
                .where(CollectionItem.id.in_(ids))
            )
        ).scalars().all()
        photos = {
            i.collection_item_id: i.file_path
            for i in (
                await self._db.execute(
                    select(ItemImage)
                    .where(ItemImage.collection_item_id.in_(ids))
                    .order_by(ItemImage.is_primary.asc(), ItemImage.sort_order.desc())
                )
            ).scalars()
        }
        return {
            i.id: {
                "id": i.id,
                "title": i.title_override or i.catalog_item.title,
                "collection_id": i.collection_id,
                "condition": i.condition,
                "catalog_name": i.catalog_item.catalog.name if i.catalog_item.catalog else None,
                "primary_image_path": photos.get(i.id),
            }
            for i in items
        }
