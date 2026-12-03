"""Materials (consumables with quantity) attached to maintenance tasks."""

from __future__ import annotations

from collections.abc import Iterable
from datetime import UTC, date, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.consumable import Consumable
from api.models.maintenance import MaintenanceMaterial, MaintenanceSchedule
from api.schemas.consumable import MovementCreate
from api.schemas.maintenance import (
    DeductedMaterial,
    MaterialInput,
    SkippedMaterial,
    StockDeduction,
)
from api.services.consumable_service import ConsumableService
from core.exceptions import NotFoundError, ValidationError
from core.soft_delete import INCLUDE_DELETED

REASON_NO_STOCK = "no_stock"
REASON_DELETED = "deleted"


class MaintenanceMaterialService:
    """Set, annotate, copy and deduct the materials of maintenance tasks."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db
        self._consumables = ConsumableService(db)

    async def set_materials(
        self, schedule: MaintenanceSchedule, inputs: list[MaterialInput]
    ) -> None:
        """Make the task's materials equal to ``inputs`` (diff, no commit).

        Raises:
            ValidationError: The same consumable appears twice.
            NotFoundError: A consumable does not exist (or is deleted).
        """
        ids = [i.consumable_id for i in inputs]
        if len(set(ids)) != len(ids):
            raise ValidationError("A material can only appear once per task")
        wanted = {i.consumable_id: i.quantity for i in inputs}
        current = {m.consumable_id: m for m in schedule.materials}
        for consumable_id, material in list(current.items()):
            if consumable_id not in wanted and consumable_id is not None:
                schedule.materials.remove(material)
        for consumable_id, quantity in wanted.items():
            if consumable_id in current:
                current[consumable_id].quantity = quantity
                continue
            consumable = await self._consumables.get(consumable_id)
            schedule.materials.append(
                MaintenanceMaterial(
                    consumable_id=consumable.id,
                    quantity=quantity,
                    name=consumable.name,
                    unit=consumable.unit,
                )
            )

    @staticmethod
    def copy_materials(source: MaintenanceSchedule, target: MaintenanceSchedule) -> None:
        """Give a recurring task's next occurrence the same materials."""
        for material in source.materials:
            target.materials.append(
                MaintenanceMaterial(
                    consumable_id=material.consumable_id,
                    quantity=material.quantity,
                    name=material.name,
                    unit=material.unit,
                )
            )

    async def annotate(self, schedules: Iterable[MaintenanceSchedule]) -> None:
        """Attach transient stock info (available / shortage) used by the responses."""
        schedules = list(schedules)
        ids = {m.consumable_id for s in schedules for m in s.materials if m.consumable_id}
        stock = await self._stock_by_id(ids)
        for schedule in schedules:
            shortage = False
            for material in schedule.materials:
                available = stock.get(material.consumable_id) if material.consumable_id else None
                material.available = available
                material.consumable_deleted = available is None
                material.shortage = (
                    not schedule.is_done and available is not None and material.quantity > available
                )
                shortage = shortage or material.shortage
            schedule.has_shortage = shortage

    async def deduct(self, schedule: MaintenanceSchedule, on: date) -> StockDeduction | None:
        """Subtract the materials from stock, once (no commit).

        Returns ``None`` when it was already deducted or there is nothing to deduct.
        Never takes stock below zero: what is missing is reported as skipped.
        """
        if schedule.stock_deducted_at is not None or not schedule.materials:
            return None
        result = StockDeduction()
        for material in schedule.materials:
            await self._deduct_one(schedule, material, on, result)
        schedule.stock_deducted_at = datetime.now(UTC).replace(tzinfo=None)
        return result

    async def _deduct_one(
        self,
        schedule: MaintenanceSchedule,
        material: MaintenanceMaterial,
        on: date,
        result: StockDeduction,
    ) -> None:
        skipped = SkippedMaterial(
            name=material.name, unit=material.unit, requested=material.quantity,
            reason=REASON_DELETED,
        )
        if material.consumable_id is None:
            result.skipped.append(skipped)
            return
        try:
            consumable = await self._consumables.get(material.consumable_id)
        except NotFoundError:
            result.skipped.append(skipped)
            return
        taken = min(material.quantity, consumable.quantity)
        if taken <= 0:
            skipped.reason = REASON_NO_STOCK
            result.skipped.append(skipped)
            return
        movement = MovementCreate(
            kind="out", quantity=taken, occurred_on=on,
            reason=f"Maintenance: {schedule.maintenance_type}",
        )
        await self._consumables.add_movement(
            consumable.id, movement, maintenance_id=schedule.id, commit=False
        )
        result.deducted.append(
            DeductedMaterial(
                consumable_id=consumable.id, name=material.name, unit=material.unit,
                requested=material.quantity, quantity=taken,
            )
        )

    async def _stock_by_id(self, ids: set[str]) -> dict[str, float]:
        if not ids:
            return {}
        rows = await self._db.execute(
            select(Consumable.id, Consumable.quantity)
            .where(Consumable.id.in_(ids), Consumable.deleted_at.is_(None))
            .execution_options(**{INCLUDE_DELETED: True})
        )
        return {cid: qty for cid, qty in rows.all()}
