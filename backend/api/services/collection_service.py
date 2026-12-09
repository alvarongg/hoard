"""Business logic for collections."""

from __future__ import annotations

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.category import SubCategory
from api.models.collection import Collection, CollectionItem, membership_filter
from api.schemas.collection import CollectionCreate, CollectionUpdate
from api.services.collection_counts_service import CollectionCountsService
from api.services.collection_sub_category_service import (
    CollectionSubCategoryService,
    SubCategorySyncReport,
    allowed_sub_category_ids,
    normalize_ids,
)
from core.exceptions import DuplicateError, NotFoundError, ValidationError


class CollectionService:
    """Handles CRUD operations and business rules for collections."""

    VALID_TYPES: frozenset[str] = frozenset({
        "single_category", "multi_category", "mixed"
    })

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def list(
        self, skip: int = 0, limit: int = 100
    ) -> list[Collection]:
        """Return active collections ordered by name, with pagination."""
        result = await self._db.execute(
            select(Collection)
            .where(Collection.is_active.is_(True))
            .order_by(Collection.name)
            .offset(skip)
            .limit(limit)
        )
        collections = list(result.scalars().all())
        await self._attach_counts(collections)
        return collections

    async def _attach_counts(self, collections: list[Collection]) -> None:
        """Set ``item_count`` / ``wishlist_count`` using two batched queries."""
        ids = [str(c.id) for c in collections]
        counter = CollectionCountsService(self._db)
        items = await counter.item_counts(ids)
        wishes = await counter.wishlist_counts(ids)
        for collection in collections:
            collection.item_count = items.get(str(collection.id), 0)
            collection.wishlist_count = wishes.get(str(collection.id), 0)

    async def get_by_id(self, collection_id: str) -> Collection:
        """Return a single collection by id.

        Raises:
            NotFoundError: If the collection does not exist.
        """
        collection = await self._db.get(Collection, collection_id)
        if collection is None:
            raise NotFoundError(f"Collection '{collection_id}' not found")
        return collection

    async def create(self, data: CollectionCreate) -> Collection:
        """Create a new collection.

        Raises:
            DuplicateError: If an active collection with the same name exists.
            ValidationError: If single_category and the sub-category does not exist.
        """
        await self._check_name_unique(data.name)
        sub_ids = normalize_ids(data.sub_category_ids, data.restricted_to_sub_category_id)
        self._validate_type_and_restriction(
            data.collection_type, sub_ids[0] if sub_ids else None
        )

        sub_service = CollectionSubCategoryService(self._db)
        if data.collection_type == "single_category":
            # Validate first and set the legacy column at construction: any query
            # run after ``add`` autoflushes the INSERT, which must already satisfy
            # check_single_category_restriction.
            restricted_id = (await sub_service.load_valid(sub_ids))[0].id
        else:
            restricted_id = data.restricted_to_sub_category_id
            await self._ensure_sub_category_exists(restricted_id)

        collection = Collection(
            **data.model_dump(exclude={"sub_category_ids", "restricted_to_sub_category_id"}),
            restricted_to_sub_category_id=restricted_id,
            sub_categories=[],
        )
        report = SubCategorySyncReport()
        with self._db.no_autoflush:
            self._db.add(collection)
            if data.collection_type == "single_category":
                report = await sub_service.apply(collection, sub_ids)
        await self._db.commit()
        await self._db.refresh(collection)
        return self._with_report(collection, report)

    async def update(
        self, collection_id: str, data: CollectionUpdate
    ) -> Collection:
        """Partially update a collection.

        Raises:
            NotFoundError: If the collection does not exist.
            DuplicateError: If the new name conflicts with another active collection.
        """
        collection = await self.get_by_id(collection_id)
        update_data = data.model_dump(exclude_unset=True)
        new_sub_ids = update_data.pop("sub_category_ids", None)
        self._check_type_change(collection, update_data.get("collection_type"))

        if "name" in update_data and update_data["name"] != collection.name:
            await self._check_name_unique(
                update_data["name"], exclude_id=collection_id
            )

        for field, value in update_data.items():
            setattr(collection, field, value)

        report = SubCategorySyncReport()
        if new_sub_ids is not None:
            report = await self._replace_sub_categories(collection, new_sub_ids)

        await self._db.commit()
        await self._db.refresh(collection)
        return self._with_report(collection, report)

    @staticmethod
    def _check_type_change(collection: Collection, new_type: str | None) -> None:
        """Only a single_category collection can be widened (never narrowed)."""
        if new_type is None or new_type == collection.collection_type:
            return
        if collection.collection_type != "single_category":
            raise ValidationError("Only single_category collections can change their type")

    async def _replace_sub_categories(
        self, collection: Collection, sub_ids: list[str]
    ) -> SubCategorySyncReport:
        """Replace the sub-categories of a single_category collection."""
        if collection.collection_type != "single_category":
            raise ValidationError(
                "Sub-categories can only be set on single_category collections"
            )
        return await CollectionSubCategoryService(self._db).apply(
            collection, normalize_ids(sub_ids, None)
        )

    @staticmethod
    def _with_report(
        collection: Collection, report: SubCategorySyncReport
    ) -> Collection:
        """Attach the sync report so the response can show it."""
        collection.auto_assigned_catalog_ids = report.auto_assigned_catalog_ids
        collection.orphaned_item_count = report.orphaned_item_count
        return collection

    async def delete(self, collection_id: str) -> None:
        """Delete a collection (hard delete, cascade handles items).

        Raises:
            NotFoundError: If the collection does not exist.
        """
        collection = await self.get_by_id(collection_id)
        # Copies shared with other collections survive: move their home.
        from api.models.collection import CollectionItemMembership

        shared = (
            await self._db.execute(
                select(CollectionItem).where(CollectionItem.collection_id == collection_id)
            )
        ).scalars().all()
        for item in shared:
            other = (
                await self._db.execute(
                    select(CollectionItemMembership.collection_id).where(
                        CollectionItemMembership.collection_item_id == item.id,
                        CollectionItemMembership.collection_id != collection_id,
                    )
                )
            ).scalars().first()
            if other is not None:
                item.collection_id = other
        await self._db.flush()
        await self._db.execute(
            delete(CollectionItemMembership).where(
                CollectionItemMembership.collection_id == collection_id
            )
        )
        await self._db.delete(collection)
        await self._db.commit()

    async def list_items_grouped(self, collection_id: str) -> list[dict]:
        """Return collection items grouped by main/sub category.

        Args:
            collection_id: UUID of the collection.

        Returns:
            List of dicts with main_category_id, main_category_name,
            sub_category_id, sub_category_name, and item_count.

        Raises:
            NotFoundError: If the collection does not exist.
        """
        await self.get_by_id(collection_id)

        # Query items grouped by category (via Catalog -> SubCategory)
        from api.models.catalog import Catalog, CatalogItem

        stmt = (
            select(
                SubCategory.main_category_id.label("main_category_id"),
                SubCategory.id.label("sub_category_id"),
                func.count(CollectionItem.id).label("item_count"),
            )
            .select_from(CollectionItem)
            .join(CatalogItem, CollectionItem.catalog_item_id == CatalogItem.id)
            .join(Catalog, CatalogItem.catalog_id == Catalog.id)
            .join(SubCategory, Catalog.sub_category_id == SubCategory.id)
            .where(membership_filter(collection_id))
            .group_by(SubCategory.main_category_id, SubCategory.id)
        )

        result = await self._db.execute(stmt)
        rows = result.all()

        # Fetch category names
        from api.models.category import MainCategory

        groups = []
        for row in rows:
            main_cat = await self._db.get(MainCategory, row.main_category_id)
            sub_cat = await self._db.get(SubCategory, row.sub_category_id)
            groups.append({
                "main_category_id": str(row.main_category_id) if row.main_category_id else None,
                "main_category_name": main_cat.name if main_cat else None,
                "sub_category_id": str(row.sub_category_id) if row.sub_category_id else None,
                "sub_category_name": sub_cat.name if sub_cat else None,
                "item_count": row.item_count,
            })

        return groups

    async def validate_item_sub_category(
        self, collection_id: str, sub_category_id: str
    ) -> None:
        """Validate that an item's sub-category matches collection restriction.

        Raises:
            ValidationError: If the collection is single_category and the
                sub-category doesn't match the restriction.
        """
        collection = await self.get_by_id(collection_id)

        if collection.collection_type == "single_category":
            allowed = allowed_sub_category_ids(collection)
            if str(sub_category_id) not in allowed:
                raise ValidationError(
                    f"Item sub-category '{sub_category_id}' does not match "
                    f"collection sub-categories {sorted(allowed)}"
                )

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    def _validate_type_and_restriction(
        self, collection_type: str, restricted_to_sub_category_id: str | None
    ) -> None:
        """Validate collection type and sub-category restriction.

        Raises:
            ValidationError: If single_category without restriction, or
                if non-single_category with restriction.
        """
        if collection_type not in self.VALID_TYPES:
            raise ValidationError(
                f"Invalid collection type '{collection_type}'. "
                f"Must be one of: {', '.join(sorted(self.VALID_TYPES))}"
            )

        if collection_type == "single_category":
            if restricted_to_sub_category_id is None:
                raise ValidationError(
                    "restricted_to_sub_category_id is required for single_category collections"
                )
        # Note: We allow restricted_to_sub_category_id to be None for other types

    async def _ensure_sub_category_exists(self, sub_category_id: str | None) -> None:
        """Raise ValidationError (422) instead of a foreign-key error (500)."""
        if sub_category_id is None:
            return
        if await self._db.get(SubCategory, sub_category_id) is None:
            raise ValidationError(f"Sub-category '{sub_category_id}' does not exist")

    async def _check_name_unique(
        self, name: str, *, exclude_id: str | None = None
    ) -> None:
        """Raise DuplicateError if an active collection with this name exists."""
        query = select(Collection).where(
            Collection.name == name,
            Collection.is_active.is_(True),
        )
        if exclude_id is not None:
            query = query.where(Collection.id != exclude_id)

        result = await self._db.execute(query)
        if result.scalar_one_or_none() is not None:
            raise DuplicateError(
                f"An active collection named '{name}' already exists"
            )
