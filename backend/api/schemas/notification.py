"""Schemas for the in-app notification center."""

from __future__ import annotations

from datetime import date

from pydantic import BaseModel


class NotificationItem(BaseModel):
    """One reminder. ``kind`` is a stable code the UI translates."""

    key: str
    kind: str  # loan_overdue | loan_due_soon | maintenance_overdue | maintenance_due_soon
    severity: str  # critical | warning | info
    item_title: str
    collection_id: str | None = None
    collection_item_id: str
    related_id: str
    due_date: date | None = None
    days: int = 0  # days overdue (>0) or until due, per kind
    detail: str | None = None  # borrower name or maintenance type


class NotificationSummary(BaseModel):
    items: list[NotificationItem]
    count: int
    critical_count: int
