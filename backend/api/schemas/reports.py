"""Pydantic v2 schemas for the ROI / P&L report."""

from __future__ import annotations

from decimal import Decimal

from pydantic import BaseModel, Field

from api.schemas._types import StrUUID


class PnlTotals(BaseModel):
    """Aggregated profit and loss figures for a group of items."""

    item_count: int = 0
    cost: Decimal = Decimal("0")
    cost_basis: Decimal = Field(
        Decimal("0"), description="Cost of the items used to compute ROI (sold or valued)."
    )
    proceeds: Decimal = Decimal("0")
    current_value: Decimal = Decimal("0")
    realized_pnl: Decimal = Decimal("0")
    unrealized_pnl: Decimal = Decimal("0")
    total_pnl: Decimal = Decimal("0")
    roi_percentage: Decimal | None = None
    realized_roi_percentage: Decimal | None = None
    unrealized_roi_percentage: Decimal | None = None


class ItemPnl(BaseModel):
    """P&L of a single collection item."""

    item_id: StrUUID
    title: str
    collection_id: StrUUID
    collection_name: str
    sub_category_id: StrUUID | None = None
    sub_category_name: str | None = None
    status: str = Field(description="'sold' or 'held'")
    cost: Decimal
    proceeds: Decimal
    current_value: Decimal | None = None
    realized_pnl: Decimal | None = None
    unrealized_pnl: Decimal | None = None
    roi_percentage: Decimal | None = None
    incomplete: bool = Field(False, description="True when an amount could not be converted.")


class GroupPnl(PnlTotals):
    """P&L totals of a collection or category."""

    group_id: StrUUID | None = None
    group_name: str


class RoiReport(BaseModel):
    """Full ROI / P&L report."""

    currency: str
    total: PnlTotals
    by_collection: list[GroupPnl]
    by_category: list[GroupPnl]
    items: list[ItemPnl]
    incomplete_items: int = 0
