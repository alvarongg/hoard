"""Business logic for collection-item maintenance schedules."""

from __future__ import annotations

from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from api.models.collection import CollectionItem
from api.models.maintenance import MaintenanceSchedule
from api.schemas.maintenance import (
    MaintenanceComplete,
    MaintenanceCompleteResult,
    MaintenanceCreate,
    MaintenanceEntry,
    MaintenanceResponse,
    MaintenanceUpdate,
    StockDeduction,
)
from api.services.maintenance_link_service import MaintenanceLinkService
from api.services.maintenance_material_service import MaintenanceMaterialService
from core import events
from core.exceptions import NotFoundError, ValidationError

MAINTENANCE_STATES = ("pending", "overdue", "done", "all")


class MaintenanceService:
    """CRUD + due listing for maintenance schedules."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db
        self._materials = MaintenanceMaterialService(db)
        self.links = MaintenanceLinkService(db)

    async def list_for_item(
        self, collection_item_id: str
    ) -> list[MaintenanceSchedule]:
        await self._get_item(collection_item_id)
        result = await self._db.execute(
            select(MaintenanceSchedule)
            .where(
                MaintenanceSchedule.collection_item_id == collection_item_id
            )
            .order_by(MaintenanceSchedule.due_date)
        )
        rows = list(result.scalars().all())
        await self._materials.annotate(rows)
        return rows

    async def create(
        self, collection_item_id: str, data: MaintenanceCreate
    ) -> MaintenanceSchedule:
        await self._get_item(collection_item_id)
        sched = MaintenanceSchedule(
            collection_item_id=collection_item_id,
            **data.model_dump(exclude={"materials", "links"}),
        )
        await self._materials.set_materials(sched, data.materials)
        self.links.attach(sched, data.links)
        self._db.add(sched)
        await self._db.commit()
        await self._db.refresh(sched)
        await self._materials.annotate([sched])
        await events.publish(events.MAINTENANCE_CREATED, self._event(sched))
        return sched

    async def update(
        self, schedule_id: str, data: MaintenanceUpdate
    ) -> MaintenanceSchedule:
        sched = await self._db.get(MaintenanceSchedule, schedule_id)
        if sched is None:
            raise NotFoundError(f"Maintenance '{schedule_id}' not found")
        changes = data.model_dump(exclude_unset=True, exclude={"materials"})
        for field, value in changes.items():
            setattr(sched, field, value)
        if data.materials is not None:
            await self._materials.set_materials(sched, data.materials)
        await self._db.commit()
        await self._db.refresh(sched)
        await self._materials.annotate([sched])
        return sched

    async def delete(self, schedule_id: str) -> None:
        sched = await self._db.get(MaintenanceSchedule, schedule_id)
        if sched is None:
            raise NotFoundError(f"Maintenance '{schedule_id}' not found")
        await self._db.delete(sched)
        await self._db.commit()

    async def list_due(
        self, before: date | None = None
    ) -> list[MaintenanceSchedule]:
        """List pending (not done) reviews, optionally due on/before a date."""
        stmt = select(MaintenanceSchedule).where(
            MaintenanceSchedule.is_done.is_(False)
        )
        if before is not None:
            stmt = stmt.where(MaintenanceSchedule.due_date <= before)
        stmt = stmt.order_by(MaintenanceSchedule.due_date)
        result = await self._db.execute(stmt)
        rows = list(result.scalars().all())
        await self._materials.annotate(rows)
        return rows

    async def complete(
        self, schedule_id: str, data: MaintenanceComplete
    ) -> MaintenanceCompleteResult:
        """Mark done; a recurring schedule spawns the next one (done date + interval)."""
        sched = await self._db.get(MaintenanceSchedule, schedule_id)
        if sched is None:
            raise NotFoundError(f"Maintenance '{schedule_id}' not found")
        if sched.is_done:
            raise ValidationError("This maintenance is already done")
        done_date = data.done_date or date.today()
        sched.is_done = True
        sched.done_date = done_date
        if data.done_notes:
            sched.done_notes = data.done_notes
        following = None
        if sched.interval_days:
            following = MaintenanceSchedule(
                collection_item_id=sched.collection_item_id,
                maintenance_type=sched.maintenance_type,
                due_date=done_date + timedelta(days=sched.interval_days),
                notes=sched.notes,
                interval_days=sched.interval_days,
            )
            self._materials.copy_materials(sched, following)
            self.links.copy_links(sched, following)
            self._db.add(following)
        deduction: StockDeduction | None = None
        if data.deduct_stock:
            deduction = await self._materials.deduct(sched, done_date)
        await self._db.commit()
        await self._db.refresh(sched)
        if following is not None:
            await self._db.refresh(following)
        await self._materials.annotate([s for s in (sched, following) if s is not None])
        await events.publish(events.MAINTENANCE_COMPLETED, self._event(sched))
        return MaintenanceCompleteResult(
            completed=MaintenanceResponse.model_validate(sched),
            next=MaintenanceResponse.model_validate(following) if following else None,
            deduction=deduction,
        )

    async def list_entries(
        self,
        state: str = "pending",
        start: date | None = None,
        end: date | None = None,
    ) -> list[MaintenanceEntry]:
        """Schedules across items, filtered by state and (optionally) due-date range.

        Used by both the list and the calendar views.
        """
        if state not in MAINTENANCE_STATES:
            raise ValidationError(f"state must be one of {', '.join(MAINTENANCE_STATES)}")
        today = date.today()
        # The join keeps schedules of trashed items out (the soft-delete filter hides the item).
        stmt = (
            select(MaintenanceSchedule)
            .join(CollectionItem, CollectionItem.id == MaintenanceSchedule.collection_item_id)
            .options(
                selectinload(MaintenanceSchedule.collection_item).selectinload(
                    CollectionItem.catalog_item
                )
            )
        )
        if state in ("pending", "overdue"):
            stmt = stmt.where(MaintenanceSchedule.is_done.is_(False))
        if state == "overdue":
            stmt = stmt.where(MaintenanceSchedule.due_date < today)
        if state == "done":
            stmt = stmt.where(MaintenanceSchedule.is_done.is_(True))
        if start is not None:
            stmt = stmt.where(MaintenanceSchedule.due_date >= start)
        if end is not None:
            stmt = stmt.where(MaintenanceSchedule.due_date <= end)
        stmt = stmt.order_by(MaintenanceSchedule.due_date)
        rows = list((await self._db.execute(stmt)).scalars().all())
        await self._materials.annotate(rows)
        return [self._entry(sched, today) for sched in rows]

    @staticmethod
    def _entry(sched: MaintenanceSchedule, today: date) -> MaintenanceEntry:
        item = sched.collection_item
        base = MaintenanceResponse.model_validate(sched).model_dump()
        return MaintenanceEntry(
            **base,
            item_title=item.title_override or item.catalog_item.title,
            collection_id=item.collection_id,
            is_overdue=not sched.is_done and sched.due_date < today,
            days_until_due=(sched.due_date - today).days,
        )

    @staticmethod
    def _event(sched: MaintenanceSchedule) -> dict[str, object]:
        return {
            "maintenance_id": sched.id,
            "collection_item_id": sched.collection_item_id,
            "maintenance_type": sched.maintenance_type,
            "due_date": sched.due_date.isoformat(),
        }

    async def _get_item(self, collection_item_id: str) -> CollectionItem:
        item = await self._db.get(CollectionItem, collection_item_id)
        if item is None:
            raise NotFoundError(
                f"Collection item '{collection_item_id}' not found"
            )
        return item
