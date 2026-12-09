"""Business logic for aggregate statistics across the collection."""

from __future__ import annotations

from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import Catalog, CatalogItem
from api.models.category import SubCategory
from api.models.collection import Collection, CollectionItem
from api.schemas.stats import (
    CategoryStatsEntry,
    CollectionStatsEntry,
    DashboardStats,
    TimelineEntry,
    TimelinePeriod,
    ValuationStats,
)
from api.services.currency_adapter import CurrencyConverter
from api.services.item_money import ItemMoney, ItemMoneyService, MoneyTotals, summarize

ZERO = Decimal("0")


class StatsService:
    """Aggregate statistics; every amount is converted to the display currency first."""

    def __init__(self, db: AsyncSession, converter: CurrencyConverter | None = None) -> None:
        self._db = db
        self._converter = converter

    async def _money(self) -> ItemMoneyService:
        if self._converter is None:
            self._converter = await CurrencyConverter.for_display(self._db)
        return ItemMoneyService(self._db, self._converter)

    async def _count(self, *conditions) -> int:  # noqa: ANN002
        stmt = select(func.count(CollectionItem.id)).where(*conditions)
        return (await self._db.execute(stmt)).scalar() or 0

    async def get_dashboard(self) -> DashboardStats:
        collections = (
            await self._db.execute(select(func.count(Collection.id)))
        ).scalar() or 0
        money = await self._money()
        totals = summarize(await money.load(), money.currency)
        return DashboardStats(
            total_collections=collections,
            total_items=await self._count(),
            complete_items=await self._count(CollectionItem.is_complete.is_(True)),
            graded_items=await self._count(CollectionItem.is_graded.is_(True)),
            **_totals_fields(totals),
        )

    async def get_valuation(self) -> ValuationStats:
        money = await self._money()
        return ValuationStats(**_totals_fields(summarize(await money.load(), money.currency)))

    async def get_by_collection(self) -> list[CollectionStatsEntry]:
        money = await self._money()
        by_collection: dict[str, list[ItemMoney]] = {}
        for row in await money.load():
            by_collection.setdefault(row.collection_id, []).append(row)
        result = await self._db.execute(
            select(Collection.id, Collection.name).where(Collection.is_active.is_(True))
        )
        entries: list[CollectionStatsEntry] = []
        for coll_id, name in result.all():
            rows = by_collection.get(coll_id, [])
            entries.append(
                CollectionStatsEntry(
                    collection_id=coll_id,
                    collection_name=name,
                    total_items=len(rows),
                    **_totals_fields(summarize(rows, money.currency)),
                )
            )
        return entries

    async def get_by_category(self) -> list[CategoryStatsEntry]:
        money = await self._money()
        value_by_item = {r.item_id: r for r in await money.load()}
        result = await self._db.execute(
            select(CollectionItem.id, Catalog.sub_category_id, SubCategory.name)
            .select_from(CollectionItem)
            .join(CatalogItem, CollectionItem.catalog_item_id == CatalogItem.id)
            .join(Catalog, CatalogItem.catalog_id == Catalog.id)
            .join(SubCategory, Catalog.sub_category_id == SubCategory.id)
        )
        groups: dict[tuple[str | None, str], list[ItemMoney]] = {}
        for item_id, sub_id, name in result.all():
            groups.setdefault((sub_id, name), []).append(value_by_item[item_id])
        return [
            CategoryStatsEntry(
                sub_category_id=sub_id,
                sub_category_name=name,
                item_count=len(rows),
                current_value=summarize(rows, money.currency).value,
                currency=money.currency,
                items_without_rate=sum(1 for r in rows if r.unconverted),
            )
            for (sub_id, name), rows in groups.items()
        ]

    async def get_timeline(
        self, period: TimelinePeriod
    ) -> list[TimelineEntry]:
        money = await self._money()
        invested_by_item = {r.item_id: r.invested for r in await money.load()}
        result = await self._db.execute(
            select(CollectionItem.id, CollectionItem.acquisition_date).where(
                CollectionItem.acquisition_date.isnot(None)
            )
        )
        buckets: dict[str, dict[str, Decimal | int]] = {}
        for item_id, acq_date in result.all():
            key = self._period_key(str(acq_date), period)
            b = buckets.setdefault(key, {"item_count": 0, "invested": Decimal("0")})
            b["item_count"] = int(b["item_count"]) + 1
            b["invested"] = Decimal(str(b["invested"])) + (invested_by_item.get(item_id) or ZERO)
        return [
            TimelineEntry(
                period=k,
                item_count=int(v["item_count"]),
                invested=Decimal(str(v["invested"])).quantize(Decimal("0.01")),
                currency=money.currency,
            )
            for k, v in sorted(buckets.items())
        ]

    @staticmethod
    def _period_key(date_str: str, period: TimelinePeriod) -> str:
        # date_str is ISO YYYY-MM-DD
        year = date_str[:4]
        month = int(date_str[5:7]) if len(date_str) >= 7 else 1
        if period is TimelinePeriod.YEAR:
            return year
        if period is TimelinePeriod.QUARTER:
            q = (month - 1) // 3 + 1
            return f"{year}-Q{q}"
        return date_str[:7]  # YYYY-MM


def _totals_fields(totals: MoneyTotals) -> dict[str, object]:
    """Schema fields shared by the dashboard, valuation and per-collection entries."""
    return {
        "currency": totals.currency,
        "total_invested": totals.invested,
        "current_value": totals.value,
        "value_gain": totals.gain,
        "roi_percentage": totals.roi_percentage,
        "valued_items": totals.valued_items,
        "items_without_rate": totals.items_without_rate,
        "assumed_currency_items": totals.assumed_currency_items,
    }
