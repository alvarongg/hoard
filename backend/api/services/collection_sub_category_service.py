"""Sub-categories of a single_category collection and their automatic catalogs."""

from __future__ import annotations

from dataclasses import dataclass, field

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import Catalog, CatalogItem
from api.models.category import SubCategory
from api.models.collection import (
    Collection,
    CollectionCatalog,
    CollectionItem,
    membership_filter,
)
from core.exceptions import ValidationError


@dataclass
class SubCategorySyncReport:
    """Outcome of a sub-category change."""

    auto_assigned_catalog_ids: list[str] = field(default_factory=list)
    orphaned_item_count: int = 0


def normalize_ids(sub_category_ids: list[str], legacy_id: str | None) -> list[str]:
    """Ordered, de-duplicated ids; the legacy single id is used when the list is empty."""
    ids = list(dict.fromkeys(str(i) for i in sub_category_ids))
    if not ids and legacy_id is not None:
        ids = [str(legacy_id)]
    return ids


def allowed_sub_category_ids(collection: Collection) -> set[str]:
    """Sub-categories a single_category collection accepts (legacy id as fallback)."""
    ids = {str(sub_id) for sub_id in collection.sub_category_ids}
    if not ids and collection.restricted_to_sub_category_id is not None:
        ids.add(str(collection.restricted_to_sub_category_id))
    return ids


class CollectionSubCategoryService:
    """Validates, stores and propagates the sub-categories of a collection."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def load_valid(self, sub_category_ids: list[str]) -> list[SubCategory]:
        """Return the sub-categories, checking they exist and share one category.

        Raises:
            ValidationError: If empty, one is unknown or they span several categories.
        """
        if not sub_category_ids:
            raise ValidationError("At least one sub-category is required")
        found = (
            await self._db.execute(
                select(SubCategory).where(SubCategory.id.in_(sub_category_ids))
            )
        ).scalars().all()
        by_id = {str(sub.id): sub for sub in found}
        for sub_id in sub_category_ids:
            if sub_id not in by_id:
                raise ValidationError(f"Sub-category '{sub_id}' does not exist")
        if len({str(sub.main_category_id) for sub in found}) > 1:
            raise ValidationError(
                "All sub-categories must belong to the same category"
            )
        return [by_id[sub_id] for sub_id in sub_category_ids]

    async def apply(
        self, collection: Collection, sub_category_ids: list[str]
    ) -> SubCategorySyncReport:
        """Replace the collection's sub-categories, link catalogs, report orphans."""
        subs = await self.load_valid(sub_category_ids)
        previous = {str(sub.id) for sub in collection.sub_categories}
        removed = previous - set(sub_category_ids)
        added = [sub_id for sub_id in sub_category_ids if sub_id not in previous]
        collection.sub_categories = subs
        collection.restricted_to_sub_category_id = subs[0].id
        await self._db.flush()
        report = SubCategorySyncReport()
        report.orphaned_item_count = await self._count_items(collection.id, removed)
        report.auto_assigned_catalog_ids = await self._link_catalogs(
            collection.id, added
        )
        return report

    async def _link_catalogs(self, collection_id: str, sub_ids: list[str]) -> list[str]:
        """Link active catalogs of the sub-categories not linked yet (no duplicates)."""
        if not sub_ids:
            return []
        catalog_ids = (
            await self._db.execute(
                select(Catalog.id)
                .where(Catalog.sub_category_id.in_(sub_ids), Catalog.is_active.is_(True))
                .order_by(Catalog.name)
            )
        ).scalars().all()
        linked = set(
            (
                await self._db.execute(
                    select(CollectionCatalog.catalog_id).where(
                        CollectionCatalog.collection_id == collection_id
                    )
                )
            ).scalars()
        )
        new_ids = [str(cid) for cid in catalog_ids if cid not in linked]
        for catalog_id in new_ids:
            self._db.add(
                CollectionCatalog(collection_id=collection_id, catalog_id=catalog_id)
            )
        return new_ids

    async def _count_items(self, collection_id: str, sub_ids: set[str]) -> int:
        """Items of the collection whose catalog belongs to one of ``sub_ids``."""
        if not sub_ids:
            return 0
        stmt = (
            select(func.count(CollectionItem.id))
            .select_from(CollectionItem)
            .join(CatalogItem, CollectionItem.catalog_item_id == CatalogItem.id)
            .join(Catalog, CatalogItem.catalog_id == Catalog.id)
            .where(membership_filter(collection_id), Catalog.sub_category_id.in_(sub_ids))
        )
        return int((await self._db.execute(stmt)).scalar_one())
