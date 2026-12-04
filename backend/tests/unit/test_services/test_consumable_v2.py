# ruff: noqa: F811
"""Consumables v2: reusable tools, expiry dates and unit conversion."""

from __future__ import annotations

from datetime import date, timedelta

import pytest
from sqlalchemy import select

from api.models.consumable import ConsumableMovement
from api.schemas.consumable import ConsumableCreate, ConsumableUpdate, MovementCreate
from api.schemas.maintenance import MaintenanceComplete, MaintenanceCreate, MaterialInput
from api.services.consumable_service import ConsumableService, expiry_status
from api.services.maintenance_service import MaintenanceService
from core.exceptions import ValidationError
from tests.unit.test_services.test_consumable_service import (  # noqa: F401, F811
    db_session,
    item_id,
    maintenance,
    service,
)

TODAY = date.today()


async def _make(service: ConsumableService, **extra: object):
    data = {"name": "Item", "category": "batteries", "unit": "u", "quantity": 10}
    return await service.create(ConsumableCreate(**{**data, **extra}))


async def _task(maintenance: MaintenanceService, item_id: str, materials, days: int = 3):
    data = MaintenanceCreate(
        maintenance_type="cleaning", due_date=TODAY + timedelta(days=days), materials=materials
    )
    return await maintenance.create(item_id, data)


class TestReusableTools:
    async def test_tools_category_defaults_to_reusable(self, service) -> None:
        assert (await _make(service, category="tools")).consumes_on_use is False

    async def test_other_categories_default_to_consumable(self, service) -> None:
        assert (await _make(service, category="cleaning")).consumes_on_use is True

    async def test_explicit_flag_overrides_the_category_default(self, service) -> None:
        row = await _make(service, category="tools", consumes_on_use=True)
        assert row.consumes_on_use is True

    async def test_flag_cannot_be_set_to_null(self, service) -> None:
        row = await _make(service)
        with pytest.raises(ValidationError):
            await service.update(row.id, ConsumableUpdate(consumes_on_use=None))

    async def test_completing_does_not_deduct_tools_but_deducts_consumables(
        self, service, maintenance, item_id, db_session
    ) -> None:
        tool = await _make(service, name="Screwdriver", category="tools", quantity=1)
        glue = await _make(service, name="Glue", category="adhesives", quantity=5)
        task = await _task(
            maintenance, item_id,
            [MaterialInput(consumable_id=tool.id, quantity=1),
             MaterialInput(consumable_id=glue.id, quantity=2)],
        )
        result = await maintenance.complete(task.id, MaintenanceComplete(deduct_stock=True))
        assert result.deduction is not None
        assert [d.name for d in result.deduction.deducted] == ["Glue"]
        assert [(r.name, r.available) for r in result.deduction.reusable] == [
            ("Screwdriver", True)
        ]
        assert (await service.get(tool.id)).quantity == 1
        assert (await service.get(glue.id)).quantity == 3
        moves = (await db_session.execute(select(ConsumableMovement.consumable_id)
                 .where(ConsumableMovement.maintenance_id == task.id))).scalars().all()
        assert moves == [glue.id]

    async def test_tool_deduction_is_idempotent(self, service, maintenance, item_id) -> None:
        tool = await _make(service, category="tools", quantity=2)
        task = await _task(maintenance, item_id, [MaterialInput(consumable_id=tool.id, quantity=5)])
        await maintenance.complete(task.id, MaintenanceComplete(deduct_stock=True))
        again = await maintenance._materials.deduct(  # noqa: SLF001
            (await maintenance.list_for_item(item_id))[0], TODAY
        )
        assert again is None
        assert (await service.get(tool.id)).quantity == 2

    async def test_tool_needing_more_than_stock_is_not_a_shortage(
        self, service, maintenance, item_id
    ) -> None:
        tool = await _make(service, category="tools", quantity=1)
        task = await _task(maintenance, item_id, [MaterialInput(consumable_id=tool.id, quantity=3)])
        assert task.has_shortage is False
        assert task.materials[0].reusable is True

    async def test_tool_with_zero_stock_is_flagged_unavailable(
        self, service, maintenance, item_id
    ) -> None:
        tool = await _make(service, category="tools", quantity=0)
        task = await _task(maintenance, item_id, [MaterialInput(consumable_id=tool.id, quantity=1)])
        assert task.has_shortage is True and task.materials[0].reusable is True
        result = await maintenance.complete(task.id, MaintenanceComplete(deduct_stock=True))
        assert result.deduction.reusable[0].available is False
        assert result.deduction.skipped == []


class TestExpiry:
    async def test_status_covers_none_ok_soon_expired(self, service) -> None:
        none = await _make(service, name="a")
        ok = await _make(service, name="b", expires_on=TODAY + timedelta(days=90))
        soon = await _make(service, name="c", expires_on=TODAY + timedelta(days=30))
        old = await _make(service, name="d", expires_on=TODAY - timedelta(days=1))
        assert [expiry_status(r) for r in (none, ok, soon, old)] == [
            "none", "ok", "soon", "expired"
        ]

    async def test_custom_warn_days_changes_the_soon_window(self, service) -> None:
        row = await _make(service, expires_on=TODAY + timedelta(days=30), expiry_warn_days=10)
        assert expiry_status(row) == "ok"

    async def test_filters_and_sort_by_expiry(self, service) -> None:
        await _make(service, name="late", expires_on=TODAY + timedelta(days=200))
        await _make(service, name="old", expires_on=TODAY - timedelta(days=5))
        await _make(service, name="soon", expires_on=TODAY + timedelta(days=5))
        await _make(service, name="none")
        assert [r.name for r in await service.list(expiry="expired")] == ["old"]
        assert [r.name for r in await service.list(expiry="expiring")] == ["soon"]
        ordered = [r.name for r in await service.list(sort="expiry")]
        assert ordered == ["old", "soon", "late", "none"]

    async def test_summary_counts_expired_and_expiring(self, service) -> None:
        await _make(service, name="old", expires_on=TODAY - timedelta(days=5))
        await _make(service, name="soon", expires_on=TODAY + timedelta(days=5))
        summary = await service.summary()
        assert (summary.expired_count, summary.expiring_count) == (1, 1)

    async def test_restock_movement_updates_the_expiry_date(self, service) -> None:
        row = await _make(service, expires_on=TODAY - timedelta(days=1))
        new_date = TODAY + timedelta(days=400)
        await service.add_movement(
            row.id, MovementCreate(kind="in", quantity=2, expires_on=new_date)
        )
        assert (await service.get(row.id)).expires_on == new_date

    async def test_out_movement_ignores_expiry_date(self, service) -> None:
        old = TODAY + timedelta(days=10)
        row = await _make(service, expires_on=old)
        await service.add_movement(
            row.id, MovementCreate(kind="out", quantity=1, expires_on=TODAY)
        )
        assert (await service.get(row.id)).expires_on == old

    async def test_expiry_events_only_inside_the_window(self, service) -> None:
        await _make(service, name="in", expires_on=TODAY + timedelta(days=3))
        await _make(service, name="out", expires_on=TODAY + timedelta(days=60))
        events = await service.expiry_events(TODAY, TODAY + timedelta(days=10))
        assert [(e.name, e.status, e.days_to_expiry) for e in events] == [("in", "soon", 3)]

    async def test_expired_material_is_flagged_on_the_task(
        self, service, maintenance, item_id
    ) -> None:
        glue = await _make(service, expires_on=TODAY + timedelta(days=2))
        task = await _task(
            maintenance, item_id, [MaterialInput(consumable_id=glue.id, quantity=1)], days=5
        )
        assert task.has_expired_material is True and task.materials[0].expired is True

    async def test_unexpired_material_is_not_flagged(self, service, maintenance, item_id) -> None:
        glue = await _make(service, expires_on=TODAY + timedelta(days=20))
        task = await _task(
            maintenance, item_id, [MaterialInput(consumable_id=glue.id, quantity=1)], days=5
        )
        assert task.has_expired_material is False


class TestUnitConversion:
    async def test_request_in_ml_against_stock_in_litres_shows_available_in_ml(
        self, service, maintenance, item_id
    ) -> None:
        alcohol = await _make(service, unit="l", quantity=2)
        task = await _task(
            maintenance, item_id,
            [MaterialInput(consumable_id=alcohol.id, quantity=250, unit="ml")],
        )
        material = task.materials[0]
        assert (material.unit, material.available, material.shortage) == ("ml", 2000, False)

    async def test_deduction_converts_to_the_stock_unit(
        self, service, maintenance, item_id
    ) -> None:
        alcohol = await _make(service, unit="l", quantity=2)
        task = await _task(
            maintenance, item_id,
            [MaterialInput(consumable_id=alcohol.id, quantity=250, unit="ml")],
        )
        result = await maintenance.complete(task.id, MaintenanceComplete(deduct_stock=True))
        assert result.deduction.deducted[0].quantity == 250
        assert (await service.get(alcohol.id)).quantity == pytest.approx(1.75)

    async def test_shortage_compares_in_the_requested_unit(
        self, service, maintenance, item_id
    ) -> None:
        wire = await _make(service, unit="m", quantity=1)
        task = await _task(
            maintenance, item_id, [MaterialInput(consumable_id=wire.id, quantity=150, unit="cm")]
        )
        assert task.has_shortage is True

    async def test_incompatible_unit_raises_validation_error(
        self, service, maintenance, item_id
    ) -> None:
        alcohol = await _make(service, unit="l", quantity=2)
        with pytest.raises(ValidationError):
            await _task(
                maintenance, item_id,
                [MaterialInput(consumable_id=alcohol.id, quantity=5, unit="g")],
            )

    async def test_legacy_material_without_unit_uses_the_stock_unit(
        self, service, maintenance, item_id
    ) -> None:
        battery = await _make(service, unit="u", quantity=5)
        task = await _task(
            maintenance, item_id, [MaterialInput(consumable_id=battery.id, quantity=2)]
        )
        assert task.materials[0].unit == "u"
