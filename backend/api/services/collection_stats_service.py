"""Business logic for collection statistics."""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import CatalogItem
from api.models.collection import Collection, CollectionItem, membership_filter
from api.schemas.collection import CollectionStats
from api.services.currency_adapter import CurrencyConverter
from api.services.item_money import ItemMoneyService, summarize
from core.dialect import supports_views


class CollectionStatsService:
    """Handles statistics calculations for collections."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def get_collection_stats(
        self, collection_id: str
    ) -> CollectionStats:
        """Return statistics for a collection.

        Args:
            collection_id: UUID of the collection.

        Returns:
            CollectionStats with total_items, categories, investment, value, ROI.

        Raises:
            NotFoundError: If the collection does not exist.
        """
        # Verify collection exists
        collection = await self._db.get(Collection, collection_id)
        if collection is None:
            from core.exceptions import NotFoundError
            raise NotFoundError(f"Collection '{collection_id}' not found")

        if supports_views(self._db):
            return await self._stats_from_view(collection_id)
        else:
            return await self._stats_from_queries(collection_id)

    async def _stats_from_view(self, collection_id: str) -> CollectionStats:
        """Get stats from v_collection_stats view (PostgreSQL)."""
        # For now, fall back to queries since view may not exist
        return await self._stats_from_queries(collection_id)

    async def _stats_from_queries(self, collection_id: str) -> CollectionStats:
        """Calculate stats from direct queries (SQLite fallback)."""
        # Total items
        total_stmt = select(func.count(CollectionItem.id)).where(
            membership_filter(collection_id)
        )
        total_result = await self._db.execute(total_stmt)
        total_items = total_result.scalar() or 0

        # Distinct categories (via Catalog -> SubCategory)
        from api.models.catalog import Catalog

        cat_stmt = (
            select(func.count(func.distinct(Catalog.sub_category_id)))
            .select_from(CollectionItem)
            .join(CatalogItem, CollectionItem.catalog_item_id == CatalogItem.id)
            .join(Catalog, CatalogItem.catalog_id == Catalog.id)
            .where(membership_filter(collection_id))
        )
        cat_result = await self._db.execute(cat_stmt)
        different_categories_count = cat_result.scalar() or 0

        # Money: converted to the display currency item by item (never mixes currencies).
        money = ItemMoneyService(self._db, await CurrencyConverter.for_display(self._db))
        rows = await money.load(membership_filter(collection_id))
        totals = summarize(rows, money.currency)
        has_cost = any(r.invested is not None and r.invested > 0 for r in rows)
        total_invested = float(totals.invested) if has_cost else None
        current_value = float(totals.value) if totals.valued_items else None
        value_gain = (
            float(totals.gain) if has_cost and totals.valued_items else None
        )
        roi = float(totals.roi_percentage) if totals.roi_percentage is not None else None

        # Complete items
        complete_stmt = select(func.count(CollectionItem.id)).where(
            membership_filter(collection_id),
            CollectionItem.is_complete.is_(True),
        )
        complete_result = await self._db.execute(complete_stmt)
        complete_items = complete_result.scalar() or 0

        # Graded items
        graded_stmt = select(func.count(CollectionItem.id)).where(
            membership_filter(collection_id),
            CollectionItem.is_graded.is_(True),
        )
        graded_result = await self._db.execute(graded_stmt)
        graded_items = graded_result.scalar() or 0

        return CollectionStats(
            total_items=total_items,
            different_categories_count=different_categories_count,
            total_invested=total_invested,
            current_value=current_value,
            value_gain=value_gain,
            roi_percentage=roi,
            complete_items=complete_items,
            graded_items=graded_items,
            currency=totals.currency,
            items_without_rate=totals.items_without_rate,
            assumed_currency_items=totals.assumed_currency_items,
        )
