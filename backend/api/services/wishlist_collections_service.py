"""Links between a wishlist entry and the collections it is sought for (N:M)."""

from __future__ import annotations

from collections.abc import Iterable

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import Catalog, CatalogItem
from api.models.collection import Collection
from api.models.wishlist import WishlistItem, WishlistItemCollection
from api.services.collection_auto_assign_service import (
    AutoAssignReport,
    CollectionAutoAssignService,
)
from core.exceptions import NotFoundError, ValidationError


def unique_ids(ids: Iterable[str]) -> list[str]:
    """De-duplicate preserving order."""
    return list(dict.fromkeys(str(i) for i in ids))


class WishlistCollectionLinks:
    """Reads and writes ``wishlist_item_collections``."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    def item_ids_for_collection(self, collection_id: str):
        """Sub-select of the wishlist entries linked to ``collection_id``."""
        return select(WishlistItemCollection.wishlist_item_id).where(
            WishlistItemCollection.collection_id == collection_id
        )

    async def decorate(self, items: list[WishlistItem]) -> None:
        """Attach ``collection_ids`` / ``collections`` (primary first) to each item."""
        if not items:
            return
        rows = (
            await self._db.execute(
                select(
                    WishlistItemCollection.wishlist_item_id,
                    Collection.id,
                    Collection.name,
                )
                .join(Collection, Collection.id == WishlistItemCollection.collection_id)
                .where(WishlistItemCollection.wishlist_item_id.in_([i.id for i in items]))
                .order_by(Collection.name)
            )
        ).all()
        by_item: dict[str, list[dict[str, str]]] = {}
        for item_id, cid, name in rows:
            by_item.setdefault(str(item_id), []).append({"id": str(cid), "name": name})
        for item in items:
            refs = by_item.get(str(item.id), [])
            if not refs:  # entry written without link rows: fall back to the primary
                primary = await self._db.get(Collection, item.collection_id)
                if primary is not None:
                    refs = [{"id": str(primary.id), "name": primary.name}]
            refs.sort(key=lambda r: r["id"] != str(item.collection_id))
            item.collections = refs  # type: ignore[attr-defined]
            item.collection_ids = [r["id"] for r in refs]  # type: ignore[attr-defined]

    async def current_ids(self, wishlist_item_id: str) -> list[str]:
        """Collection ids currently linked to the entry."""
        rows = await self._db.execute(
            select(WishlistItemCollection.collection_id).where(
                WishlistItemCollection.wishlist_item_id == wishlist_item_id
            )
        )
        return [str(c) for c in rows.scalars().all()]

    async def _require_collections(self, ids: list[str]) -> None:
        for cid in ids:
            if await self._db.get(Collection, cid) is None:
                raise NotFoundError(f"Collection '{cid}' not found")

    async def _auto_assign(
        self, item: WishlistItem, collection_ids: list[str]
    ) -> list[AutoAssignReport]:
        """Make each collection accept the catalog of the wished item."""
        catalog_item = await self._db.get(CatalogItem, item.catalog_item_id)
        catalog = await self._db.get(Catalog, catalog_item.catalog_id)
        service = CollectionAutoAssignService(self._db)
        reports = []
        for cid in collection_ids:
            collection = await self._db.get(Collection, cid)
            reports.append(await service.ensure_catalog_accepted(collection, catalog))
        return reports

    async def add(
        self, item: WishlistItem, collection_ids: Iterable[str]
    ) -> list[AutoAssignReport]:
        """Link the entry to more collections (idempotent); returns what was auto-linked."""
        wanted = unique_ids(collection_ids)
        await self._require_collections(wanted)
        existing = set(await self.current_ids(item.id))
        reports = await self._auto_assign(item, wanted)
        for cid in wanted:
            if cid not in existing:
                self._db.add(
                    WishlistItemCollection(wishlist_item_id=item.id, collection_id=cid)
                )
        return reports

    async def replace(
        self, item: WishlistItem, collection_ids: Iterable[str]
    ) -> list[AutoAssignReport]:
        """Set the exact collections of the entry; the primary follows if removed."""
        wanted = unique_ids(collection_ids)
        if not wanted:
            raise ValidationError("A wishlist item needs at least one collection")
        await self._require_collections(wanted)
        existing = set(await self.current_ids(item.id))
        reports = await self._auto_assign(item, [c for c in wanted if c not in existing])
        await self._db.execute(
            delete(WishlistItemCollection).where(
                WishlistItemCollection.wishlist_item_id == item.id
            )
        )
        for cid in wanted:
            self._db.add(
                WishlistItemCollection(wishlist_item_id=item.id, collection_id=cid)
            )
        if str(item.collection_id) not in wanted:
            item.collection_id = wanted[0]
        return reports
