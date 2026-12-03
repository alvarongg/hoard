"""Schemas for the in-app notification center."""

from __future__ import annotations

from datetime import date

from pydantic import BaseModel


class NotificationItem(BaseModel):
    """One reminder. ``kind`` is a stable code the UI translates."""

    key: str
    # loan_overdue | loan_due_soon | maintenance_overdue | maintenance_due_soon
    # | stock_last_one | stock_back | consumable_low | consumable_out
    # | consumable_expiring | consumable_expired
    kind: str
    severity: str  # critical | warning | info
    item_title: str
    collection_id: str | None = None
    collection_item_id: str | None = None
    wishlist_item_id: str | None = None  # stock alerts: the wishlist item being watched
    watch_id: str | None = None
    related_id: str
    due_date: date | None = None
    days: int = 0  # days overdue (>0) or until due, per kind
    detail: str | None = None  # borrower name or maintenance type


class NotificationSummary(BaseModel):
    items: list[NotificationItem]
    count: int
    critical_count: int
