"""Real ROI and P&L per item, collection, category and overall.

Rules:
* cost = purchase-like outflows (amount + shipping + taxes + fees); when the item has no
  purchase/trade_in transaction the item's ``purchase_price`` is used instead.
* proceeds = sale/trade_out transactions net of seller costs (shipping, taxes, fees).
* an item with proceeds is "sold": realized P&L = proceeds - cost.
* a held item is valued at ``current_market_value`` (or its latest catalog price);
  unrealized P&L = value - cost.
* gifts carry no cash flow.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import Catalog, CatalogItem
from api.models.category import SubCategory
from api.models.collection import Collection, CollectionItem
from api.models.price_history import CatalogPriceHistory
from api.models.transaction import ItemTransaction
from api.schemas.reports import GroupPnl, ItemPnl, PnlTotals, RoiReport
from api.services.currency_adapter import CurrencyConverter
from api.services.transaction_service import OUTFLOW_TYPES

ZERO = Decimal("0")
HUNDRED = Decimal("100")
PURCHASE_TYPES = frozenset({"purchase", "trade_in"})
PROCEEDS_TYPES = frozenset({"sale", "trade_out"})
ROUNDING = Decimal("0.01")


def _q(value: Decimal) -> Decimal:
    return value.quantize(ROUNDING)


def _pct(numerator: Decimal, basis: Decimal) -> Decimal | None:
    return None if basis <= ZERO else _q(numerator / basis * HUNDRED)


@dataclass
class _Row:
    item: CollectionItem
    title: str
    collection_name: str
    sub_category_id: str | None
    sub_category_name: str | None
    transactions: list[ItemTransaction] = field(default_factory=list)


class RoiService:
    """Builds the ROI / P&L report."""

    def __init__(self, db: AsyncSession, converter: CurrencyConverter | None = None) -> None:
        self._db = db
        self._conv = converter or CurrencyConverter(db)

    async def report(
        self, collection_id: str | None = None, category_id: str | None = None
    ) -> RoiReport:
        rows = await self._load_rows(collection_id, category_id)
        fallback = await self._latest_prices([r.item.catalog_item_id for r in rows])
        items = [await self._item_pnl(r, fallback) for r in rows]
        ok = [i for i in items if not i.incomplete]
        return RoiReport(
            currency=self._conv.target,
            total=_totals(ok),
            by_collection=_groups(ok, lambda i: (i.collection_id, i.collection_name)),
            by_category=_groups(
                ok, lambda i: (i.sub_category_id, i.sub_category_name or "-")
            ),
            items=items,
            incomplete_items=len(items) - len(ok),
        )

    # ---- loading ----
    async def _load_rows(self, collection_id: str | None, category_id: str | None) -> list[_Row]:
        stmt = (
            select(
                CollectionItem, CatalogItem.title, Collection.name,
                Catalog.sub_category_id, SubCategory.name,
            )
            .join(CatalogItem, CollectionItem.catalog_item_id == CatalogItem.id)
            .join(Catalog, CatalogItem.catalog_id == Catalog.id)
            .join(Collection, CollectionItem.collection_id == Collection.id)
            .outerjoin(SubCategory, Catalog.sub_category_id == SubCategory.id)
            .order_by(Collection.name, CatalogItem.title)
        )
        if collection_id:
            stmt = stmt.where(CollectionItem.collection_id == collection_id)
        if category_id:
            stmt = stmt.where(Catalog.sub_category_id == category_id)
        rows = [
            _Row(item, item.title_override or title, coll, sub_id, sub_name)
            for item, title, coll, sub_id, sub_name in (await self._db.execute(stmt)).all()
        ]
        by_id = {r.item.id: r for r in rows}
        txs = await self._db.execute(
            select(ItemTransaction).where(ItemTransaction.collection_item_id.in_(list(by_id)))
        ) if by_id else None
        for tx in (txs.scalars().all() if txs else []):
            by_id[tx.collection_item_id].transactions.append(tx)
        return rows

    async def _latest_prices(self, catalog_item_ids: list[str]) -> dict[str, CatalogPriceHistory]:
        if not catalog_item_ids:
            return {}
        result = await self._db.execute(
            select(CatalogPriceHistory)
            .where(CatalogPriceHistory.catalog_item_id.in_(catalog_item_ids))
            .order_by(CatalogPriceHistory.price_date.desc())
        )
        latest: dict[str, CatalogPriceHistory] = {}
        for row in result.scalars():
            latest.setdefault(row.catalog_item_id, row)
        return latest

    # ---- per item ----
    async def _item_pnl(self, row: _Row, fallback: dict[str, CatalogPriceHistory]) -> ItemPnl:
        incomplete = False
        cost = ZERO
        proceeds = ZERO
        sold = False
        has_purchase = False
        for tx in row.transactions:
            kind = tx.transaction_type
            if kind in OUTFLOW_TYPES:
                value = await self._conv.convert(
                    Decimal(str(tx.total_amount or 0)), tx.currency, tx.transaction_date
                )
                has_purchase = has_purchase or kind in PURCHASE_TYPES
                cost, incomplete = _add(cost, value, incomplete)
            elif kind in PROCEEDS_TYPES:
                sold = True
                net = _net_proceeds(tx)
                value = await self._conv.convert(net, tx.currency, tx.transaction_date)
                proceeds, incomplete = _add(proceeds, value, incomplete)
        if not has_purchase and row.item.purchase_price is not None:
            value = await self._conv.convert(
                Decimal(str(row.item.purchase_price)),
                row.item.purchase_currency,
                row.item.purchase_date or row.item.acquisition_date or _today(),
            )
            cost, incomplete = _add(cost, value, incomplete)

        current = None if sold else await self._current_value(row.item, fallback)
        return _build_item(row, cost, proceeds, current, sold, incomplete)

    async def _current_value(
        self, item: CollectionItem, fallback: dict[str, CatalogPriceHistory]
    ) -> Decimal | None:
        if item.current_market_value is not None:
            amount, currency = Decimal(str(item.current_market_value)), item.current_value_currency
        elif item.catalog_item_id in fallback:
            price = fallback[item.catalog_item_id]
            amount, currency = Decimal(str(price.price)), price.currency
        else:
            return None
        value = await self._conv.convert(amount, currency, _today())
        return value if value is not None else Decimal("NaN")


def _today() -> date:
    return datetime.now(UTC).date()


def _add(total: Decimal, value: Decimal | None, incomplete: bool) -> tuple[Decimal, bool]:
    return (total, True) if value is None else (total + value, incomplete)


def _net_proceeds(tx: ItemTransaction) -> Decimal:
    gross = Decimal(str(tx.amount or 0))
    costs = sum(
        (Decimal(str(v or 0)) for v in (tx.shipping_cost, tx.tax_amount, tx.other_fees)), ZERO
    )
    return gross - costs


def _build_item(
    row: _Row, cost: Decimal, proceeds: Decimal, current: Decimal | None,
    sold: bool, incomplete: bool,
) -> ItemPnl:
    if current is not None and current.is_nan():
        current, incomplete = None, True
    realized = proceeds - cost if sold else None
    unrealized = current - cost if current is not None else None
    result = realized if sold else unrealized
    return ItemPnl(
        item_id=row.item.id, title=row.title, collection_id=row.item.collection_id,
        collection_name=row.collection_name, sub_category_id=row.sub_category_id,
        sub_category_name=row.sub_category_name, status="sold" if sold else "held",
        cost=_q(cost), proceeds=_q(proceeds),
        current_value=None if current is None else _q(current),
        realized_pnl=None if realized is None else _q(realized),
        unrealized_pnl=None if unrealized is None else _q(unrealized),
        roi_percentage=None if result is None else _pct(result, cost),
        incomplete=incomplete,
    )


def _totals(items: list[ItemPnl]) -> PnlTotals:
    sold = [i for i in items if i.status == "sold"]
    valued = [i for i in items if i.status == "held" and i.current_value is not None]
    cost_sold = sum((i.cost for i in sold), ZERO)
    cost_valued = sum((i.cost for i in valued), ZERO)
    realized = sum((i.realized_pnl or ZERO for i in sold), ZERO)
    unrealized = sum((i.unrealized_pnl or ZERO for i in valued), ZERO)
    return PnlTotals(
        item_count=len(items),
        cost=_q(sum((i.cost for i in items), ZERO)),
        cost_basis=_q(cost_sold + cost_valued),
        proceeds=_q(sum((i.proceeds for i in sold), ZERO)),
        current_value=_q(sum((i.current_value or ZERO for i in valued), ZERO)),
        realized_pnl=_q(realized),
        unrealized_pnl=_q(unrealized),
        total_pnl=_q(realized + unrealized),
        roi_percentage=_pct(realized + unrealized, cost_sold + cost_valued),
        realized_roi_percentage=_pct(realized, cost_sold),
        unrealized_roi_percentage=_pct(unrealized, cost_valued),
    )


def _groups(items: list[ItemPnl], key) -> list[GroupPnl]:  # noqa: ANN001
    buckets: dict[tuple[str | None, str], list[ItemPnl]] = defaultdict(list)
    for item in items:
        buckets[key(item)].append(item)
    return sorted(
        (
            GroupPnl(group_id=gid, group_name=name, **_totals(group).model_dump())
            for (gid, name), group in buckets.items()
        ),
        key=lambda g: g.group_name.lower(),
    )
