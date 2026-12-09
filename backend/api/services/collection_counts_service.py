"""Batch item / wishlist counts for the collection list (no N+1)."""

from __future__ import annotations

from sqlalchemy import func, select, union
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.collection import CollectionItem, CollectionItemMembership
from api.models.wishlist import WishlistItem, WishlistItemCollection

Counts = dict[str, int]


class CollectionCountsService:
    """Counts items and pending wishlist entries for many collections at once."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def item_counts(self, collection_ids: list[str]) -> Counts:
        """Copies held per collection (home or membership), trash excluded."""
        if not collection_ids:
            return {}
        home = select(
            CollectionItem.collection_id.label("cid"), CollectionItem.id.label("iid")
        ).where(CollectionItem.collection_id.in_(collection_ids))
        member = (
            select(
                CollectionItemMembership.collection_id.label("cid"),
                CollectionItemMembership.collection_item_id.label("iid"),
            )
            .join(
                CollectionItem,
                CollectionItem.id == CollectionItemMembership.collection_item_id,
            )
            .where(CollectionItemMembership.collection_id.in_(collection_ids))
        )
        return await self._grouped(union(home, member).subquery())

    async def wishlist_counts(self, collection_ids: list[str]) -> Counts:
        """Pending wishlist entries per collection, including N:M links."""
        if not collection_ids:
            return {}
        pending = (
            WishlistItem.is_active.is_(True),
            WishlistItem.is_acquired.is_(False),
        )
        primary = select(
            WishlistItem.collection_id.label("cid"), WishlistItem.id.label("iid")
        ).where(WishlistItem.collection_id.in_(collection_ids), *pending)
        linked = (
            select(
                WishlistItemCollection.collection_id.label("cid"),
                WishlistItemCollection.wishlist_item_id.label("iid"),
            )
            .join(
                WishlistItem,
                WishlistItem.id == WishlistItemCollection.wishlist_item_id,
            )
            .where(WishlistItemCollection.collection_id.in_(collection_ids), *pending)
        )
        return await self._grouped(union(primary, linked).subquery())

    async def _grouped(self, pairs) -> Counts:
        rows = await self._db.execute(
            select(pairs.c.cid, func.count()).group_by(pairs.c.cid)
        )
        return {str(cid): int(total) for cid, total in rows.all()}
