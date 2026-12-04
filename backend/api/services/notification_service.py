"""Builds the in-app reminders (overdue loans, upcoming maintenance).

Computed on demand from the database; no external service involved.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import CatalogItem
from api.models.price_watch import PriceWatch
from api.models.wishlist import WishlistItem
from api.schemas.notification import NotificationItem, NotificationSummary
from api.services.consumable_service import ConsumableService, expiry_status
from api.services.loan_service import LoanService
from api.services.maintenance_service import MaintenanceService

DEFAULT_LOAN_DAYS_AHEAD = 3
DEFAULT_MAINTENANCE_DAYS_AHEAD = 14
STOCK_ALERT_DAYS = 7
_STOCK_AVAILABLE = ("in_stock", "low", "last_one")


class NotificationService:
    """Aggregates reminders from the loan and maintenance services."""

    def __init__(self, db: AsyncSession) -> None:
        self._loans = LoanService(db)
        self._maintenance = MaintenanceService(db)
        self._db = db

    async def summary(
        self,
        loan_days_ahead: int = DEFAULT_LOAN_DAYS_AHEAD,
        maintenance_days_ahead: int = DEFAULT_MAINTENANCE_DAYS_AHEAD,
    ) -> NotificationSummary:
        today = date.today()
        items = [
            *await self._loan_items(today, loan_days_ahead),
            *await self._maintenance_items(today, maintenance_days_ahead),
            *await self._stock_items(),
            *await self._consumable_items(),
            *await self._expiry_items(today),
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

    async def _stock_items(self) -> list[NotificationItem]:
        """Watches that just became 'last one' or came back in stock (last week)."""
        since = datetime.now(UTC).replace(tzinfo=None) - timedelta(days=STOCK_ALERT_DAYS)
        rows = await self._db.execute(
            select(PriceWatch, CatalogItem.title)
            .join(WishlistItem, WishlistItem.id == PriceWatch.wishlist_item_id)
            .join(CatalogItem, CatalogItem.id == WishlistItem.catalog_item_id)
            .where(PriceWatch.enabled.is_(True), PriceWatch.stock_changed_at >= since)
        )
        out: list[NotificationItem] = []
        for watch, title in rows.all():
            kind = _stock_kind(watch)
            if kind is None:
                continue
            changed = watch.stock_changed_at
            out.append(
                NotificationItem(
                    key=f"stock:{watch.id}:{kind}:{changed.isoformat()}",
                    kind=kind,
                    severity="warning" if kind == "stock_last_one" else "info",
                    item_title=title,
                    wishlist_item_id=watch.wishlist_item_id,
                    watch_id=watch.id,
                    related_id=watch.id,
                    due_date=changed.date(),
                    days=(date.today() - changed.date()).days,
                    detail=watch.domain,
                )
            )
        return out


    async def _consumable_items(self) -> list[NotificationItem]:
        """Consumables at or below their minimum stock (out of stock is critical)."""
        out: list[NotificationItem] = []
        for row in await ConsumableService(self._db).list(low_only=True, limit=500):
            empty = row.quantity <= 0
            kind = "consumable_out" if empty else "consumable_low"
            out.append(
                NotificationItem(
                    key=f"consumable:{row.id}:{kind}",
                    kind=kind,
                    severity="critical" if empty else "warning",
                    item_title=row.name,
                    related_id=row.id,
                    detail=f"{row.quantity:g}/{row.min_stock:g} {row.unit}",
                )
            )
        return out

    async def _expiry_items(self, today: date) -> list[NotificationItem]:
        """Expired (critical) and soon-to-expire (warning) consumables.

        The key carries the expiry date: one alert per date, a restock with a new date
        raises a new one (computed on demand, so nothing is repeated every day).
        """
        out: list[NotificationItem] = []
        for row in await ConsumableService(self._db).list(expiry="any", limit=2000):
            status = expiry_status(row, today)
            if status not in ("expired", "soon"):
                continue
            kind = "consumable_expired" if status == "expired" else "consumable_expiring"
            out.append(
                NotificationItem(
                    key=f"consumable:{row.id}:{kind}:{row.expires_on.isoformat()}",
                    kind=kind,
                    severity="critical" if status == "expired" else "warning",
                    item_title=row.name,
                    related_id=row.id,
                    due_date=row.expires_on,
                    days=(today - row.expires_on).days if status == "expired"
                    else (row.expires_on - today).days,
                    detail=row.expires_on.isoformat(),
                )
            )
        return out


def _stock_kind(watch: PriceWatch) -> str | None:
    if watch.last_stock_status == "last_one":
        return "stock_last_one"
    came_back = watch.prev_stock_status == "out_of_stock"
    if came_back and watch.last_stock_status in _STOCK_AVAILABLE:
        return "stock_back"
    return None


_SEVERITY_ORDER = {"critical": 0, "warning": 1, "info": 2}
