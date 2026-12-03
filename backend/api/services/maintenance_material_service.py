"""Materials (consumables with quantity) attached to maintenance tasks."""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import UTC, date, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.consumable import Consumable
from api.models.maintenance import MaintenanceMaterial, MaintenanceSchedule
from api.schemas.consumable import MovementCreate
from api.schemas.maintenance import (
    DeductedMaterial,
    MaterialInput,
    ReusableMaterial,
    SkippedMaterial,
    StockDeduction,
)
from api.services.consumable_service import ConsumableService
from core.exceptions import NotFoundError, ValidationError
from core.soft_delete import INCLUDE_DELETED
from core.units import convert

REASON_NO_STOCK = "no_stock"
REASON_DELETED = "deleted"


@dataclass(frozen=True)
class StockInfo:
    """Stock facts of a consumable needed to annotate a task's materials."""

    quantity: float
    unit: str
    consumes_on_use: bool
    expires_on: date | None


def available_in(info: StockInfo, unit: str) -> float:
    """Stock expressed in the unit the task asks for (raw when not convertible)."""
    converted = convert(info.quantity, info.unit, unit)
    return info.quantity if converted is None else converted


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
        wanted = {i.consumable_id: i for i in inputs}
        current = {m.consumable_id: m for m in schedule.materials}
        for consumable_id, material in list(current.items()):
            if consumable_id not in wanted and consumable_id is not None:
                schedule.materials.remove(material)
        for consumable_id, wanted_input in wanted.items():
            consumable = await self._consumables.get(consumable_id)
            unit = self._requested_unit(consumable, wanted_input)
            if consumable_id in current:
                current[consumable_id].quantity = wanted_input.quantity
                current[consumable_id].unit = unit
                continue
            schedule.materials.append(
                MaintenanceMaterial(
                    consumable_id=consumable.id,
                    quantity=wanted_input.quantity,
                    name=consumable.name,
                    unit=unit,
                )
            )

    @staticmethod
    def _requested_unit(consumable: Consumable, material: MaterialInput) -> str:
        """The requested unit, or the stock unit; it must be convertible to the stock."""
        unit = material.unit or consumable.unit
        if convert(1.0, unit, consumable.unit) is None:
            raise ValidationError(
                f"Cannot convert '{unit}' to the stock unit '{consumable.unit}' of "
                f"'{consumable.name}'"
            )
        return unit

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
        """Attach transient stock info (available / shortage / expiry) to the responses."""
        schedules = list(schedules)
        ids = {m.consumable_id for s in schedules for m in s.materials if m.consumable_id}
        stock = await self._stock_by_id(ids)
        today = date.today()
        for schedule in schedules:
            for material in schedule.materials:
                self._annotate_material(schedule, material, stock, today)
            schedule.has_shortage = any(m.shortage for m in schedule.materials)
            schedule.has_expired_material = any(m.expired for m in schedule.materials)

    @staticmethod
    def _annotate_material(
        schedule: MaintenanceSchedule,
        material: MaintenanceMaterial,
        stock: dict[str, StockInfo],
        today: date,
    ) -> None:
        info = stock.get(material.consumable_id) if material.consumable_id else None
        pending = not schedule.is_done
        material.consumable_deleted = info is None
        material.available = None if info is None else available_in(info, material.unit)
        material.reusable = info is not None and not info.consumes_on_use
        material.expires_on = None if info is None else info.expires_on
        reference = max(today, schedule.due_date)
        material.expired = bool(
            pending and info and info.expires_on and info.expires_on < reference
        )
        if info is None or not pending:
            material.shortage = False
        elif material.reusable:
            material.shortage = material.available <= 0
        else:
            material.shortage = material.quantity > material.available

    async def deduct(self, schedule: MaintenanceSchedule, on: date) -> StockDeduction | None:
        """Subtract the materials from stock, once (no commit).

        Returns ``None`` when it was already deducted or there is nothing to deduct.
        Never takes stock below zero: what is missing is reported as skipped. Reusable
        materials (tools) are reported but never produce a movement.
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
        if not consumable.consumes_on_use:
            result.reusable.append(
                ReusableMaterial(
                    name=material.name, unit=material.unit, quantity=material.quantity,
                    available=consumable.quantity > 0,
                )
            )
            return
        info = StockInfo(
            consumable.quantity, consumable.unit, consumable.consumes_on_use,
            consumable.expires_on,
        )
        taken = min(material.quantity, available_in(info, material.unit))
        if taken <= 0:
            skipped.reason = REASON_NO_STOCK
            result.skipped.append(skipped)
            return
        in_stock_unit = convert(taken, material.unit, consumable.unit)
        movement_quantity = taken if in_stock_unit is None else in_stock_unit
        movement = MovementCreate(
            kind="out", quantity=min(movement_quantity, consumable.quantity), occurred_on=on,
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

    async def _stock_by_id(self, ids: set[str]) -> dict[str, StockInfo]:
        if not ids:
            return {}
        rows = await self._db.execute(
            select(
                Consumable.id, Consumable.quantity, Consumable.unit,
                Consumable.consumes_on_use, Consumable.expires_on,
            )
            .where(Consumable.id.in_(ids), Consumable.deleted_at.is_(None))
            .execution_options(**{INCLUDE_DELETED: True})
        )
        return {row[0]: StockInfo(*row[1:]) for row in rows.all()}
