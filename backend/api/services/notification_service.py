"""Builds the in-app reminders (overdue loans, upcoming maintenance).

Computed on demand from the database; no external service involved.
"""

from __future__ import annotations

from datetime import date, timedelta

from sqlalchemy.ext.asyncio import AsyncSession

from api.schemas.notification import NotificationItem, NotificationSummary
from api.services.loan_service import LoanService
from api.services.maintenance_service import MaintenanceService

DEFAULT_LOAN_DAYS_AHEAD = 3
DEFAULT_MAINTENANCE_DAYS_AHEAD = 14


class NotificationService:
    """Aggregates reminders from the loan and maintenance services."""

    def __init__(self, db: AsyncSession) -> None:
        self._loans = LoanService(db)
        self._maintenance = MaintenanceService(db)

    async def summary(
        self,
        loan_days_ahead: int = DEFAULT_LOAN_DAYS_AHEAD,
        maintenance_days_ahead: int = DEFAULT_MAINTENANCE_DAYS_AHEAD,
    ) -> NotificationSummary:
        today = date.today()
        items = [
            *await self._loan_items(today, loan_days_ahead),
            *await self._maintenance_items(today, maintenance_days_ahead),
        ]
        items.sort(key=lambda n: (_SEVERITY_ORDER[n.severity], n.due_date or today))
        return NotificationSummary(
            items=items,
            count=len(items),
            critical_count=sum(1 for n in items if n.severity == "critical"),
        )

    async def _loan_items(self, today: date, ahead: int) -> list[NotificationItem]:
        out: list[NotificationItem] = []
        limit = today + timedelta(days=ahead)
        for loan in await self._loans.list_loans("active"):
            if loan.expected_return is None or loan.expected_return > limit:
                continue
            overdue = loan.is_overdue
            out.append(
                NotificationItem(
                    key=f"loan:{loan.id}:{'overdue' if overdue else 'soon'}",
                    kind="loan_overdue" if overdue else "loan_due_soon",
                    severity="critical" if overdue else "warning",
                    item_title=loan.item_title,
                    collection_id=loan.collection_id,
                    collection_item_id=loan.collection_item_id,
                    related_id=loan.id,
                    due_date=loan.expected_return,
                    days=loan.days_overdue if overdue else (loan.expected_return - today).days,
                    detail=loan.borrower_name,
                )
            )
        return out

    async def _maintenance_items(self, today: date, ahead: int) -> list[NotificationItem]:
        out: list[NotificationItem] = []
        end = today + timedelta(days=ahead)
        for entry in await self._maintenance.list_entries("pending", end=end):
            overdue = entry.is_overdue
            out.append(
                NotificationItem(
                    key=f"maintenance:{entry.id}:{'overdue' if overdue else 'soon'}",
                    kind="maintenance_overdue" if overdue else "maintenance_due_soon",
                    severity="critical" if overdue else "info",
                    item_title=entry.item_title,
                    collection_id=entry.collection_id,
                    collection_item_id=entry.collection_item_id,
                    related_id=entry.id,
                    due_date=entry.due_date,
                    days=-entry.days_until_due if overdue else entry.days_until_due,
                    detail=entry.maintenance_type,
                )
            )
        return out


_SEVERITY_ORDER = {"critical": 0, "warning": 1, "info": 2}
