"""Per-item money in one display currency: the single source for every aggregate.

Stats, the collection panel and the per-item investment all read their numbers from
:class:`ItemMoneyService`, so they cannot disagree. Amounts in different currencies are never
added: each one is converted first, and an item whose rate is missing is left out of the
totals and counted (``unconverted``) instead of being guessed.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.collection import CollectionItem
from api.models.transaction import ItemTransaction
from api.services.currency_adapter import CurrencyConverter
from api.services.transaction_service import INFLOW_TYPES
from utils.computations import roi_percentage

ZERO = Decimal("0")
CENT = Decimal("0.01")


@dataclass
class ItemMoney:
    """Converted money of one collection item (display currency)."""

    item_id: str
    collection_id: str
    outflow: Decimal = ZERO
    inflow: Decimal = ZERO
    has_cost: bool = False
    value: Decimal | None = None
    unconverted: bool = False  #: some amount had no rate; cost/value are not trustworthy
    assumed_currency: bool = False  #: a currency was missing and the display one was assumed
    source: str = "none"  #: "transactions" | "purchase_price" | "none"

    @property
    def invested(self) -> Decimal | None:
        """Net investment, or None when unknown/incomplete."""
        if self.unconverted or not self.has_cost:
            return None
        return self.outflow - self.inflow


@dataclass
class MoneyTotals:
    """Sum of :class:`ItemMoney` rows, with the data-quality counters."""

    currency: str
    invested: Decimal = ZERO
    value: Decimal = ZERO
    gain: Decimal = ZERO
    roi_percentage: Decimal | None = None
    items_without_rate: int = 0
    assumed_currency_items: int = 0
    valued_items: int = 0


def summarize(rows: list[ItemMoney], currency: str) -> MoneyTotals:
    """Totals plus an ROI computed only over items that have both cost > 0 and a value."""
    totals = MoneyTotals(currency=currency)
    basis_cost = basis_value = ZERO
    for row in rows:
        totals.items_without_rate += int(row.unconverted)
        totals.assumed_currency_items += int(row.assumed_currency)
        invested = row.invested
        if invested is not None:
            totals.invested += invested
        if row.value is not None and not row.unconverted:
            totals.value += row.value
            totals.valued_items += 1
        if invested is not None and invested > ZERO and row.value is not None:
            basis_cost += invested
            basis_value += row.value
    totals.invested = totals.invested.quantize(CENT)
    totals.value = totals.value.quantize(CENT)
    totals.gain = (basis_value - basis_cost).quantize(CENT)
    roi = roi_percentage(basis_cost, basis_value) if basis_cost > ZERO else None
    totals.roi_percentage = None if roi is None else roi.quantize(CENT)
    return totals


def _today() -> date:
    return datetime.now(UTC).date()


def _as_date(value: object) -> date | None:
    if isinstance(value, datetime):
        return value.date()
    return value if isinstance(value, date) else None


class ItemMoneyService:
    """Loads items (and their transactions) and converts them to the display currency."""

    def __init__(self, db: AsyncSession, converter: CurrencyConverter) -> None:
        self._db = db
        self.converter = converter

    @property
    def currency(self) -> str:
        return self.converter.target

    async def load(self, *conditions) -> list[ItemMoney]:  # noqa: ANN002
        """Converted money for every item matching ``conditions`` (soft-deleted ones excluded)."""
        items = (
            await self._db.execute(select(CollectionItem).where(*conditions))
        ).scalars().all()
        by_item: dict[str, list[ItemTransaction]] = {i.id: [] for i in items}
        if by_item:
            txs = await self._db.execute(
                select(ItemTransaction).where(ItemTransaction.collection_item_id.in_(list(by_item)))
            )
            for tx in txs.scalars():
                by_item[tx.collection_item_id].append(tx)
        return [await self._one(item, by_item[item.id]) for item in items]

    async def _one(self, item: CollectionItem, txs: list[ItemTransaction]) -> ItemMoney:
        row = ItemMoney(item_id=item.id, collection_id=item.collection_id)
        if txs:
            row.source = "transactions"
            row.has_cost = True
            for tx in txs:
                await self._add_transaction(row, tx)
        elif item.purchase_price is not None:
            row.source = "purchase_price"
            row.has_cost = True
            day = _as_date(item.purchase_date) or _as_date(item.acquisition_date) or _today()
            amount = await self._convert(row, Decimal(str(item.purchase_price)),
                                         item.purchase_currency, day)
            row.outflow = amount or ZERO
        if item.current_market_value is not None:
            row.value = await self._convert(
                row, Decimal(str(item.current_market_value)), item.current_value_currency, _today()
            )
        return row

    async def _add_transaction(self, row: ItemMoney, tx: ItemTransaction) -> None:
        amount = await self._convert(
            row, Decimal(str(tx.total_amount or 0)), tx.currency, _as_date(tx.transaction_date) or _today()
        )
        if amount is None:
            return
        if tx.transaction_type in INFLOW_TYPES:
            row.inflow += amount
        else:
            row.outflow += amount

    async def _convert(
        self, row: ItemMoney, amount: Decimal, currency: str | None, day: date
    ) -> Decimal | None:
        if not currency:
            row.assumed_currency = True
        value = await self.converter.convert(amount, currency or self.converter.target, day)
        if value is None:
            row.unconverted = True
        return value
