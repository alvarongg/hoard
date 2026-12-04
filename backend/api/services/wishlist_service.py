"""Business logic for wishlist items and sightings."""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import CatalogItem
from api.models.collection import Collection, CollectionItem, membership_filter
from api.models.wishlist import WishlistItem, WishlistSighting
from api.schemas.item_origin import catalog_display_fields
from api.schemas.wishlist import (
    PriceAggregates,
    SightingCreate,
    SightingUpdate,
    WishlistAcquire,
    WishlistAcquireAndAdd,
    WishlistItemCreate,
    WishlistItemDetail,
    WishlistItemUpdate,
)
from api.services.audit_service import AuditService, snapshot
from api.services.collection_auto_assign_service import reports_to_dicts
from api.services.collection_item_service import CollectionItemService
from api.services.cover_resolver import decorate_covers, origin_loader
from api.services.trash_service import TrashService
from api.services.wishlist_collections_service import WishlistCollectionLinks, unique_ids
from api.services.wishlist_lowest_sighting import decorate_lowest_sightings
from api.services.wishlist_offers import decorate_best_offers
from core.dialect import supports_views
from core.exceptions import DuplicateError, NotFoundError, ValidationError
from core.image_roles import count_unassigned

VALID_URGENCY = frozenset({"low", "medium", "high", "critical"})
VALID_DECISIONS = frozenset({"buy", "pass", "wait", "negotiate"})


class WishlistService:
    """Handles CRUD operations and business rules for wishlist items."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db
        self._links = WishlistCollectionLinks(db)

    # ------------------------------------------------------------------
    # WishlistItem operations
    # ------------------------------------------------------------------

    async def list(
        self,
        *,
        collection_id: str | None = None,
        priority: int | None = None,
        urgency: str | None = None,
        is_active: bool | None = None,
        include_acquired: bool = False,
        skip: int = 0,
        limit: int = 100,
    ) -> list[WishlistItem]:
        """Return wishlist items filtered by optional criteria, with pagination."""
        query = select(WishlistItem).options(origin_loader(WishlistItem.catalog_item))

        if collection_id is not None:
            query = query.where(
                or_(
                    WishlistItem.collection_id == collection_id,
                    WishlistItem.id.in_(self._links.item_ids_for_collection(collection_id)),
                )
            )
        if priority is not None:
            query = query.where(WishlistItem.priority == priority)
        if urgency is not None:
            query = query.where(WishlistItem.urgency == urgency)
        if is_active is not None:
            query = query.where(WishlistItem.is_active.is_(is_active))
        if not include_acquired:
            query = query.where(WishlistItem.is_acquired.is_(False))

        query = (
            query.order_by(WishlistItem.priority, WishlistItem.created_at.desc())
            .offset(skip)
            .limit(limit)
        )

        result = await self._db.execute(query)
        items = list(result.scalars().all())
        await self.decorate_ownership(items)
        await decorate_best_offers(self._db, items)
        await decorate_lowest_sightings(self._db, items)
        return items

    async def ownership_for(self, collection_id: str, catalog_item_id: str) -> dict:
        """Ownership of a catalog item relative to a collection.

        ``owned``: a copy of this exact catalog item exists (``in_collection``
        says whether it already belongs to ``collection_id``). ``edition``: no
        copy of this item, but one of another edition of the same
        ``related_items_group``.
        """
        copies = (
            await self._db.execute(
                select(CollectionItem)
                .where(CollectionItem.catalog_item_id == catalog_item_id)
                .order_by(CollectionItem.created_at)
            )
        ).scalars().all()
        if copies:
            held = (
                await self._db.execute(
                    select(CollectionItem.id).where(
                        CollectionItem.catalog_item_id == catalog_item_id,
                        membership_filter(collection_id),
                    )
                )
            ).scalars().first()
            return {
                "state": "owned",
                "collection_item_id": held or copies[0].id,
                "in_collection": held is not None,
            }
        catalog_item = await self._db.get(CatalogItem, catalog_item_id)
        group = getattr(catalog_item, "related_items_group", None)
        if group:
            row = (
                await self._db.execute(
                    select(CollectionItem.id, CatalogItem)
                    .join(CatalogItem, CollectionItem.catalog_item_id == CatalogItem.id)
                    .where(
                        CatalogItem.related_items_group == group,
                        CatalogItem.id != catalog_item_id,
                    )
                    .order_by(CollectionItem.created_at)
                )
            ).first()
            if row is not None:
                other = row[1]
                label = " · ".join(
                    x for x in (other.region, other.variation) if x
                ) or other.title
                return {
                    "state": "edition",
                    "collection_item_id": row[0],
                    "in_collection": False,
                    "edition_label": label,
                    "edition_catalog_item_id": other.id,
                }
        return {"state": "none"}

    async def decorate_ownership(self, items: list[WishlistItem]) -> None:
        """Attach ``ownership`` and the resolved cover to every wishlist item."""
        for item in items:
            item.ownership = await self.ownership_for(  # type: ignore[attr-defined]
                item.collection_id, item.catalog_item_id
            )
        await self._links.decorate(items)
        await decorate_covers(self._db, items)

    async def acquire_existing(
        self, wishlist_item_id: str, collection_item_id: str
    ) -> WishlistItem:
        """One click: add an owned copy to this wishlist's collection.

        Raises:
            NotFoundError: If the wishlist item or copy does not exist.
            ValidationError: If the copy is not of this catalog item.
        """
        item = await self.get(wishlist_item_id)
        copy = await self._db.get(CollectionItem, collection_item_id)
        if copy is None:
            raise NotFoundError(f"Collection item '{collection_item_id}' not found")
        if copy.catalog_item_id != item.catalog_item_id:
            raise ValidationError("La copia no es de este ítem del catálogo")
        await CollectionItemService(self._db).add_to_collection(
            collection_item_id, item.collection_id
        )
        self._db.expire_all()
        return await self.get(wishlist_item_id)

    async def get(self, wishlist_item_id: str) -> WishlistItem:
        """Return a single wishlist item by id.

        Raises:
            NotFoundError: If the wishlist item does not exist.
        """
        item = (
            await self._db.execute(
                select(WishlistItem)
                .options(origin_loader(WishlistItem.catalog_item))
                .where(WishlistItem.id == wishlist_item_id)
            )
        ).scalar_one_or_none()
        if item is None:
            raise NotFoundError(f"Wishlist item '{wishlist_item_id}' not found")
        await self.decorate_ownership([item])
        await decorate_lowest_sightings(self._db, [item])
        return item

    async def get_with_price_aggregates(
        self, wishlist_item_id: str
    ) -> WishlistItemDetail:
        """Return a wishlist item with price aggregates.

        Raises:
            NotFoundError: If the wishlist item does not exist.
        """
        item = await self.get(wishlist_item_id)
        aggregates = await self._get_price_aggregates(wishlist_item_id)
        return WishlistItemDetail(
            **{
                "id": item.id,
                "collection_id": item.collection_id,
                "catalog_item_id": item.catalog_item_id,
                "collection_ids": getattr(item, "collection_ids", []),
                "collections": getattr(item, "collections", []),
                "desired_condition": item.desired_condition,
                "desired_condition_min": item.desired_condition_min,
                "must_be_complete": item.must_be_complete,
                "desired_completeness_description": item.desired_completeness_description,
                "max_price": item.max_price,
                "currency": item.currency,
                "specific_variant_required": item.specific_variant_required,
                "variant_description": item.variant_description,
                "priority": item.priority,
                "urgency": item.urgency,
                "notes": item.notes,
                "search_notes": item.search_notes,
                "tags": item.tags,
                "is_active": item.is_active,
                "is_acquired": item.is_acquired,
                "acquired_date": item.acquired_date,
                "acquired_collection_item_id": item.acquired_collection_item_id,
                "ownership": getattr(item, "ownership", None),
                "lowest_sighting": getattr(item, "lowest_sighting", None),
                "pricecharting_reference": getattr(item, "pricecharting_reference", None),
                "catalog_title": getattr(item.catalog_item, "title", None),
                **catalog_display_fields(item, item.catalog_item),
                "catalog_id": getattr(item.catalog_item, "catalog_id", None),
                "pending_images": count_unassigned(getattr(item.catalog_item, "images", None)),
                "created_at": item.created_at,
                "updated_at": item.updated_at,
                "price_aggregates": aggregates,
            }
        )

    async def create(self, data: WishlistItemCreate) -> WishlistItem:
        """Create a new wishlist item.

        Raises:
            NotFoundError: If the collection or catalog item does not exist.
            ValidationError: If urgency is not one of the allowed values.
        """
        # Validate references exist
        collection = await self._db.get(Collection, data.collection_id)
        if collection is None:
            raise NotFoundError(f"Collection '{data.collection_id}' not found")

        catalog_item = await self._db.get(CatalogItem, data.catalog_item_id)
        if catalog_item is None:
            raise NotFoundError(f"Catalog item '{data.catalog_item_id}' not found")

        # Validate urgency
        if data.urgency not in VALID_URGENCY:
            allowed = ", ".join(sorted(VALID_URGENCY))
            raise ValidationError(f"urgency must be one of: {allowed}")

        extra_ids = unique_ids(data.collection_ids or [])
        existing = await self._find_open_entry(data.catalog_item_id)
        if existing is not None:
            return await self._merge_into(
                existing, [data.collection_id, *extra_ids]
            )
        item = WishlistItem(**data.model_dump(exclude={"collection_ids"}))
        # Already holding a copy in this collection: it is "Adquirido" at once.
        held = (
            await self._db.execute(
                select(CollectionItem.id).where(
                    CollectionItem.catalog_item_id == data.catalog_item_id,
                    membership_filter(data.collection_id),
                )
            )
        ).scalars().first()
        if held is not None:
            item.is_acquired = True
            item.acquired_date = date.today()
            item.acquired_collection_item_id = held
        self._db.add(item)
        await self._db.flush()
        reports = await self._links.add(item, [data.collection_id, *extra_ids])
        await self._db.commit()
        await self._db.refresh(item)
        await self._sync_global_price(item)
        await self.decorate_ownership([item])
        item.auto_assigned = reports_to_dicts(reports)  # type: ignore[attr-defined]
        return item

    async def _find_open_entry(self, catalog_item_id: str) -> WishlistItem | None:
        """The not-yet-acquired entry already registered for this catalog item."""
        return (
            await self._db.execute(
                select(WishlistItem)
                .where(
                    WishlistItem.catalog_item_id == catalog_item_id,
                    WishlistItem.is_acquired.is_(False),
                    WishlistItem.is_active.is_(True),
                )
                .order_by(WishlistItem.created_at)
            )
        ).scalars().first()

    async def _merge_into(
        self, item: WishlistItem, collection_ids: list[str]
    ) -> WishlistItem:
        """Register once: reuse the open entry and just add the collections."""
        reports = await self._links.add(item, collection_ids)
        await self._db.commit()
        await self._db.refresh(item)
        await self.decorate_ownership([item])
        item.auto_assigned = reports_to_dicts(reports)  # type: ignore[attr-defined]
        return item

    async def update(
        self, wishlist_item_id: str, data: WishlistItemUpdate
    ) -> WishlistItem:
        """Partially update a wishlist item.

        Raises:
            NotFoundError: If the wishlist item does not exist.
            ValidationError: If urgency is not one of the allowed values.
        """
        item = await self.get(wishlist_item_id)
        before = snapshot(item)
        update_data = data.model_dump(exclude_unset=True)
        collection_ids = update_data.pop("collection_ids", None)

        if "urgency" in update_data and update_data["urgency"] is not None:
            if update_data["urgency"] not in VALID_URGENCY:
                allowed = ", ".join(sorted(VALID_URGENCY))
                raise ValidationError(f"urgency must be one of: {allowed}")

        for field, value in update_data.items():
            setattr(item, field, value)
        reports = []
        if collection_ids is not None:
            reports = await self._links.replace(item, collection_ids)

        AuditService(self._db).record_changes(
            "wishlist_item", item.id, before, snapshot(item), item.catalog_item.title
        )
        await self._db.commit()
        await self._db.refresh(item)
        await self._sync_global_price(item)
        await self._links.decorate([item])
        item.auto_assigned = reports_to_dicts(reports)  # type: ignore[attr-defined]
        return item

    async def _sync_global_price(self, item: WishlistItem) -> None:
        """Keep the PriceCharting watch in step with the entry (best effort)."""
        from api.services.pricecharting_service import PriceChartingService

        await PriceChartingService(self._db).sync_wishlist_item(item)
        await self._db.commit()

    async def delete(self, wishlist_item_id: str) -> None:
        """Move a wishlist item to the trash.

        Raises:
            NotFoundError: If the wishlist item does not exist.
        """
        item = await self.get(wishlist_item_id)
        await TrashService(self._db).move_to_trash("wishlist_item", item)
        await self._db.commit()

    async def mark_acquired(
        self, wishlist_item_id: str, data: WishlistAcquire
    ) -> WishlistItem:
        """Mark a wishlist item as acquired.

        Raises:
            NotFoundError: If the wishlist item or collection item does not exist.
            DuplicateError: If the item is already acquired.
        """
        item = await self.get(wishlist_item_id)

        # Check if already acquired
        if item.is_acquired:
            raise DuplicateError(
                f"Wishlist item '{wishlist_item_id}' is already acquired"
            )

        if data.acquired_collection_item_id is not None:
            collection_item = await self._db.get(
                CollectionItem, data.acquired_collection_item_id
            )
            if collection_item is None:
                raise NotFoundError(
                    f"Collection item '{data.acquired_collection_item_id}' not found"
                )

        item.is_acquired = True
        item.acquired_date = date.today()
        item.acquired_collection_item_id = data.acquired_collection_item_id

        await self._db.commit()
        await self._db.refresh(item)
        await self._sync_global_price(item)
        return item

    async def reopen(self, wishlist_item_id: str) -> WishlistItem:
        """Undo "acquired": the search is open again (the collection item is kept).

        Raises:
            NotFoundError: If the wishlist item does not exist.
            ValidationError: If the item is not marked as acquired.
        """
        item = await self.get(wishlist_item_id)
        if not item.is_acquired:
            raise ValidationError("Wishlist item is not marked as acquired")
        item.is_acquired = False
        item.acquired_date = None
        item.acquired_collection_item_id = None
        item.is_active = True
        await self._db.commit()
        await self._db.refresh(item)
        await self._sync_global_price(item)
        return item

    async def acquire_and_create(
        self, wishlist_item_id: str, data: WishlistAcquireAndAdd
    ) -> WishlistItem:
        """"Ya lo conseguí": create a collection item from the wishlist item.

        Creates a CollectionItem in the wishlist item's collection using its
        catalog item, marks the wishlist item acquired, and optionally
        deactivates it.

        Raises:
            NotFoundError: If the wishlist item does not exist.
            DuplicateError: If the wishlist item is already acquired.
        """
        item = await self.get(wishlist_item_id)
        if item.is_acquired:
            raise DuplicateError(
                f"Wishlist item '{wishlist_item_id}' is already acquired"
            )

        target_id = await self._resolve_target(item, data.collection_id)
        create = data.collection_item.model_copy(
            update={"catalog_item_id": item.catalog_item_id}
        )
        collection_item = await CollectionItemService(self._db).add_item(
            target_id, create
        )
        item.collection_id = target_id
        added = list(getattr(collection_item, "auto_assigned", None) or [])

        item.is_acquired = True
        item.acquired_date = date.today()
        item.acquired_collection_item_id = collection_item.id
        if data.remove_from_wishlist:
            item.is_active = False

        await self._db.commit()
        await self._db.refresh(item)
        await self._sync_global_price(item)
        item.auto_assigned = added  # type: ignore[attr-defined]
        return item

    async def _resolve_target(
        self, item: WishlistItem, requested: str | None
    ) -> str:
        """The collection the acquired copy goes to (one of the entry's)."""
        if requested is None:
            return str(item.collection_id)
        if str(requested) not in await self._links.current_ids(item.id):
            raise ValidationError("The collection is not a destination of this item")
        return str(requested)

    # ------------------------------------------------------------------
    # Sighting operations
    # ------------------------------------------------------------------

    async def list_sightings(
        self,
        wishlist_item_id: str,
        *,
        skip: int = 0,
        limit: int = 100,
    ) -> list[WishlistSighting]:
        """Return sightings for a wishlist item, ordered by sighted_at desc."""
        await self.get(wishlist_item_id)  # Ensure wishlist item exists

        result = await self._db.execute(
            select(WishlistSighting)
            .where(WishlistSighting.wishlist_item_id == wishlist_item_id)
            .order_by(WishlistSighting.sighted_at.desc().nulls_last())
            .offset(skip)
            .limit(limit)
        )
        return list(result.scalars().all())

    async def create_sighting(self, data: SightingCreate) -> WishlistSighting:
        """Create a new sighting.

        Raises:
            NotFoundError: If the wishlist item does not exist.
            ValidationError: If decision is not one of the allowed values.
        """
        await self.get(data.wishlist_item_id)  # Ensure wishlist item exists

        # Validate decision
        if data.decision is not None and data.decision not in VALID_DECISIONS:
            allowed = ", ".join(sorted(VALID_DECISIONS))
            raise ValidationError(f"decision must be one of: {allowed}")

        sighting_data = data.model_dump()
        sighting_data["created_at"] = datetime.now()
        sighting = WishlistSighting(**sighting_data)
        self._db.add(sighting)
        await self._db.commit()
        await self._db.refresh(sighting)
        return sighting

    async def update_sighting(
        self, sighting_id: str, data: SightingUpdate
    ) -> WishlistSighting:
        """Partially update a sighting.

        Raises:
            NotFoundError: If the sighting does not exist.
            ValidationError: If decision is not one of the allowed values.
        """
        sighting = await self._db.get(WishlistSighting, sighting_id)
        if sighting is None:
            raise NotFoundError(f"Sighting '{sighting_id}' not found")

        update_data = data.model_dump(exclude_unset=True)

        if "decision" in update_data and update_data["decision"] is not None:
            if update_data["decision"] not in VALID_DECISIONS:
                allowed = ", ".join(sorted(VALID_DECISIONS))
                raise ValidationError(f"decision must be one of: {allowed}")

        for field, value in update_data.items():
            setattr(sighting, field, value)

        await self._db.commit()
        await self._db.refresh(sighting)
        return sighting

    async def delete_sighting(self, sighting_id: str) -> None:
        """Delete a sighting.

        Raises:
            NotFoundError: If the sighting does not exist.
        """
        sighting = await self._db.get(WishlistSighting, sighting_id)
        if sighting is None:
            raise NotFoundError(f"Sighting '{sighting_id}' not found")

        await self._db.delete(sighting)
        await self._db.commit()

    # ------------------------------------------------------------------
    # Price aggregates
    # ------------------------------------------------------------------

    async def _get_price_aggregates(
        self, wishlist_item_id: str
    ) -> PriceAggregates:
        """Calculate price aggregates for a wishlist item.

        Uses a view if PostgreSQL, otherwise falls back to queries.
        """
        if supports_views(self._db):
            return await self._aggregates_from_view(wishlist_item_id)
        return await self._aggregates_from_queries(wishlist_item_id)

    async def _aggregates_from_view(
        self, wishlist_item_id: str
    ) -> PriceAggregates:
        """Get aggregates from the v_wishlist_with_avg_price view.

        Note: This is a placeholder for PostgreSQL view-based queries.
        Falls back to query-based approach for SQLite compatibility.
        """
        return await self._aggregates_from_queries(wishlist_item_id)

    async def _aggregates_from_queries(
        self, wishlist_item_id: str
    ) -> PriceAggregates:
        """Calculate aggregates using standard queries."""
        # Get aggregates
        result = await self._db.execute(
            select(
                func.avg(WishlistSighting.price).label("avg_price"),
                func.min(WishlistSighting.price).label("min_price"),
                func.max(WishlistSighting.price).label("max_price"),
                func.count(WishlistSighting.id).label("total_sightings"),
            ).where(WishlistSighting.wishlist_item_id == wishlist_item_id)
        )
        row = result.one()

        # Count available sightings
        available_result = await self._db.execute(
            select(func.count())
            .select_from(WishlistSighting)
            .where(WishlistSighting.wishlist_item_id == wishlist_item_id)
            .where(WishlistSighting.is_available.is_(True))
        )
        available_sightings = available_result.scalar() or 0

        return PriceAggregates(
            avg_price=row.avg_price,
            min_price=row.min_price,
            max_price=row.max_price,
            total_sightings=row.total_sightings or 0,
            available_sightings=available_sightings,
        )
