"""Unit tests for ConsumableService and MaintenanceMaterialService (SQLite)."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from datetime import date, timedelta

import pytest
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection, CollectionItem
from api.models.consumable import ConsumableMovement
from api.models.location import Location
from api.schemas.consumable import (
    DEFAULT_CONSUMABLE_CATEGORIES,
    ConsumableCreate,
    ConsumableUpdate,
    MovementCreate,
)
from api.schemas.maintenance import (
    MaintenanceComplete,
    MaintenanceCreate,
    MaintenanceUpdate,
    MaterialInput,
)
from api.services.consumable_service import ConsumableService
from api.services.maintenance_service import MaintenanceService
from core.exceptions import NotFoundError, ValidationError


@pytest.fixture()
async def db_session() -> AsyncGenerator[AsyncSession, None]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    async with engine.begin() as conn:
        await conn.execute(text("PRAGMA foreign_keys=ON"))
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    async with factory() as session:
        yield session
    await engine.dispose()


@pytest.fixture()
def service(db_session: AsyncSession) -> ConsumableService:
    return ConsumableService(db_session)


@pytest.fixture()
def maintenance(db_session: AsyncSession) -> MaintenanceService:
    return MaintenanceService(db_session)


@pytest.fixture()
async def item_id(db_session: AsyncSession) -> str:
    main = MainCategory(name="V", slug="v")
    db_session.add(main)
    await db_session.flush()
    sub = SubCategory(main_category_id=main.id, name="NES", slug="nes")
    db_session.add(sub)
    await db_session.flush()
    catalog = Catalog(sub_category_id=sub.id, name="NES")
    collection = Collection(name="Mine", collection_type="mixed")
    db_session.add_all([catalog, collection])
    await db_session.flush()
    cat_item = CatalogItem(catalog_id=catalog.id, title="Zelda")
    db_session.add(cat_item)
    await db_session.flush()
    item = CollectionItem(
        collection_id=collection.id, catalog_item_id=cat_item.id, condition="good"
    )
    db_session.add(item)
    await db_session.commit()
    return item.id


async def _make(service: ConsumableService, **extra: object):
    data = {"name": "AA battery", "category": "batteries", "unit": "u", "quantity": 10}
    return await service.create(ConsumableCreate(**{**data, **extra}))


class TestConsumableCrud:
    async def test_create_with_quantity_records_initial_movement(
        self, service: ConsumableService
    ) -> None:
        row = await _make(service, quantity=4)
        movements = await service.list_movements(row.id)
        assert row.quantity == 4
        assert [(m.kind, m.delta, m.quantity_after) for m in movements] == [("in", 4, 4)]

    async def test_create_with_zero_quantity_has_no_movements(
        self, service: ConsumableService
    ) -> None:
        row = await _make(service, quantity=0)
        assert await service.list_movements(row.id) == []

    async def test_create_with_unknown_location_raises_not_found(
        self, service: ConsumableService
    ) -> None:
        with pytest.raises(NotFoundError):
            await _make(service, location_id="00000000-0000-0000-0000-000000000009")

    async def test_update_changes_fields_but_not_quantity(
        self, service: ConsumableService
    ) -> None:
        row = await _make(service)
        updated = await service.update(
            row.id, ConsumableUpdate(name="AAA", category="custom", min_stock=3)
        )
        assert (updated.name, updated.category, updated.min_stock) == ("AAA", "custom", 3)
        assert updated.quantity == 10

    async def test_update_with_null_name_raises_validation_error(
        self, service: ConsumableService
    ) -> None:
        row = await _make(service)
        with pytest.raises(ValidationError):
            await service.update(row.id, ConsumableUpdate.model_construct(name=None))

    async def test_delete_hides_the_consumable_and_restore_brings_it_back(
        self, service: ConsumableService
    ) -> None:
        row = await _make(service)
        await service.delete(row.id)
        with pytest.raises(NotFoundError):
            await service.get(row.id)
        assert await service.list() == []
        restored = await service.restore(row.id)
        assert restored.deleted_at is None
        assert len(await service.list()) == 1

    async def test_list_filters_by_search_category_and_low_only(
        self, service: ConsumableService
    ) -> None:
        await _make(service, name="Alcohol", category="cleaning", quantity=1, min_stock=2)
        await _make(service, name="CR2032", category="batteries", quantity=9, min_stock=2)
        assert [c.name for c in await service.list(search="alc")] == ["Alcohol"]
        assert [c.name for c in await service.list(category="batteries")] == ["CR2032"]
        assert [c.name for c in await service.list(low_only=True)] == ["Alcohol"]

    async def test_categories_include_defaults_and_custom_ones(
        self, service: ConsumableService
    ) -> None:
        await _make(service, category="custom_glue")
        cats = await service.categories()
        assert "batteries" in cats and cats[-1] == "custom_glue"

    async def test_category_counts_group_rows_by_category(
        self, service: ConsumableService
    ) -> None:
        await _make(service, name="A", category="tools")
        await _make(service, name="B", category="tools")
        await _make(service, name="C", category="custom_glue")
        assert await service.category_counts() == {"tools": 2, "custom_glue": 1}

    async def test_legacy_category_keys_remain_defaults(self) -> None:
        legacy = {"batteries", "rechargeable", "cleaning", "tools", "cloths", "other"}
        assert legacy <= set(DEFAULT_CONSUMABLE_CATEGORIES)
        assert len(DEFAULT_CONSUMABLE_CATEGORIES) == len(set(DEFAULT_CONSUMABLE_CATEGORIES))

    async def test_response_has_location_path(
        self, service: ConsumableService, db_session: AsyncSession
    ) -> None:
        room = Location(name="Office")
        db_session.add(room)
        await db_session.flush()
        shelf = Location(name="Shelf", parent_id=room.id)
        db_session.add(shelf)
        await db_session.commit()
        row = await _make(service, location_id=shelf.id)
        response = await service.to_response(row)
        assert response.location_path == "Office > Shelf"


class TestMovements:
    async def test_out_larger_than_stock_raises_validation_error(
        self, service: ConsumableService
    ) -> None:
        row = await _make(service, quantity=2)
        with pytest.raises(ValidationError):
            await service.add_movement(row.id, MovementCreate(kind="out", quantity=3))

    async def test_in_and_out_update_quantity_and_history(
        self, service: ConsumableService
    ) -> None:
        row = await _make(service, quantity=5)
        await service.add_movement(row.id, MovementCreate(kind="in", quantity=3))
        out = await service.add_movement(
            row.id, MovementCreate(kind="out", quantity=1.5, reason="used")
        )
        assert out.quantity_after == 6.5 and out.delta == -1.5
        assert (await service.get(row.id)).quantity == 6.5

    async def test_adjust_sets_absolute_level_and_records_delta(
        self, service: ConsumableService
    ) -> None:
        row = await _make(service, quantity=5)
        movement = await service.add_movement(row.id, MovementCreate(kind="adjust", quantity=2))
        assert movement.delta == -3 and movement.quantity_after == 2

    async def test_zero_in_movement_raises_validation_error(
        self, service: ConsumableService
    ) -> None:
        row = await _make(service)
        with pytest.raises(ValidationError):
            await service.add_movement(row.id, MovementCreate(kind="in", quantity=0))

    async def test_movement_on_deleted_consumable_raises_not_found(
        self, service: ConsumableService
    ) -> None:
        row = await _make(service)
        await service.delete(row.id)
        with pytest.raises(NotFoundError):
            await service.add_movement(row.id, MovementCreate(kind="in", quantity=1))

    async def test_summary_counts_low_and_out(self, service: ConsumableService) -> None:
        await _make(service, name="A", quantity=0, min_stock=1)
        await _make(service, name="B", quantity=1, min_stock=1)
        await _make(service, name="C", quantity=9, min_stock=1)
        await _make(service, name="D", quantity=0, min_stock=0)  # no threshold: no alert
        summary = await service.summary()
        assert (summary.total, summary.low_count, summary.out_count) == (4, 2, 1)
        assert {c.name for c in summary.low} == {"A", "B"}


class TestMaintenanceMaterials:
    async def _task(self, maintenance, item_id, materials, **extra):
        data = MaintenanceCreate(
            maintenance_type="battery", due_date=date.today() + timedelta(days=3),
            materials=materials, **extra,
        )
        return await maintenance.create(item_id, data)

    async def test_create_task_with_materials_snapshots_name_and_unit(
        self, service, maintenance, item_id
    ) -> None:
        battery = await _make(service, name="CR2032", unit="u", quantity=5)
        task = await self._task(
            maintenance, item_id, [MaterialInput(consumable_id=battery.id, quantity=2)]
        )
        assert [(m.name, m.unit, m.quantity, m.available) for m in task.materials] == [
            ("CR2032", "u", 2, 5)
        ]
        assert task.has_shortage is False

    async def test_task_flags_shortage_when_stock_is_not_enough(
        self, service, maintenance, item_id
    ) -> None:
        battery = await _make(service, quantity=1)
        task = await self._task(
            maintenance, item_id, [MaterialInput(consumable_id=battery.id, quantity=3)]
        )
        assert task.has_shortage is True and task.materials[0].shortage is True

    async def test_duplicate_material_raises_validation_error(
        self, service, maintenance, item_id
    ) -> None:
        battery = await _make(service)
        dup = [MaterialInput(consumable_id=battery.id, quantity=1)] * 2
        with pytest.raises(ValidationError):
            await self._task(maintenance, item_id, dup)

    async def test_unknown_material_raises_not_found(self, maintenance, item_id) -> None:
        bad = [MaterialInput(consumable_id="00000000-0000-0000-0000-000000000009", quantity=1)]
        with pytest.raises(NotFoundError):
            await self._task(maintenance, item_id, bad)

    async def test_update_replaces_materials_keeping_unchanged_ones(
        self, service, maintenance, item_id
    ) -> None:
        a = await _make(service, name="A")
        b = await _make(service, name="B")
        task = await self._task(
            maintenance, item_id,
            [MaterialInput(consumable_id=a.id, quantity=1), MaterialInput(consumable_id=b.id, quantity=1)],
        )
        updated = await maintenance.update(
            task.id, MaintenanceUpdate(materials=[MaterialInput(consumable_id=a.id, quantity=4)])
        )
        assert [(m.name, m.quantity) for m in updated.materials] == [("A", 4)]

    async def test_deleted_consumable_does_not_break_the_task(
        self, service, maintenance, item_id
    ) -> None:
        battery = await _make(service, name="CR2032")
        task = await self._task(
            maintenance, item_id, [MaterialInput(consumable_id=battery.id, quantity=1)]
        )
        await service.delete(battery.id)
        rows = await maintenance.list_for_item(item_id)
        material = rows[0].materials[0]
        assert rows[0].id == task.id
        assert (material.name, material.consumable_deleted, material.shortage) == (
            "CR2032", True, False,
        )

    async def test_complete_with_deduct_creates_linked_out_movements(
        self, service, maintenance, item_id, db_session
    ) -> None:
        battery = await _make(service, quantity=5)
        task = await self._task(
            maintenance, item_id, [MaterialInput(consumable_id=battery.id, quantity=2)]
        )
        result = await maintenance.complete(task.id, MaintenanceComplete(deduct_stock=True))
        assert result.deduction is not None
        assert [(d.quantity, d.requested) for d in result.deduction.deducted] == [(2, 2)]
        assert (await service.get(battery.id)).quantity == 3
        moves = (
            await db_session.execute(
                select(ConsumableMovement).where(ConsumableMovement.maintenance_id == task.id)
            )
        ).scalars().all()
        assert [(m.kind, m.delta) for m in moves] == [("out", -2)]
        assert result.completed.stock_deducted_at is not None

    async def test_complete_without_deduct_leaves_stock_untouched(
        self, service, maintenance, item_id
    ) -> None:
        battery = await _make(service, quantity=5)
        task = await self._task(
            maintenance, item_id, [MaterialInput(consumable_id=battery.id, quantity=2)]
        )
        result = await maintenance.complete(task.id, MaintenanceComplete())
        assert result.deduction is None
        assert (await service.get(battery.id)).quantity == 5

    async def test_deduction_never_takes_stock_below_zero(
        self, service, maintenance, item_id
    ) -> None:
        battery = await _make(service, quantity=1)
        empty = await _make(service, name="Empty", quantity=0)
        task = await self._task(
            maintenance, item_id,
            [MaterialInput(consumable_id=battery.id, quantity=3),
             MaterialInput(consumable_id=empty.id, quantity=1)],
        )
        result = await maintenance.complete(task.id, MaintenanceComplete(deduct_stock=True))
        assert result.deduction is not None
        assert [(d.requested, d.quantity) for d in result.deduction.deducted] == [(3, 1)]
        assert [(s.name, s.reason) for s in result.deduction.skipped] == [("Empty", "no_stock")]
        assert (await service.get(battery.id)).quantity == 0

    async def test_deduction_skips_deleted_consumable(
        self, service, maintenance, item_id
    ) -> None:
        battery = await _make(service, name="Gone", quantity=5)
        task = await self._task(
            maintenance, item_id, [MaterialInput(consumable_id=battery.id, quantity=1)]
        )
        await service.delete(battery.id)
        result = await maintenance.complete(task.id, MaintenanceComplete(deduct_stock=True))
        assert result.deduction is not None
        assert [(s.name, s.reason) for s in result.deduction.skipped] == [("Gone", "deleted")]

    async def test_deduction_is_idempotent(
        self, service, maintenance, item_id, db_session
    ) -> None:
        battery = await _make(service, quantity=5)
        task = await self._task(
            maintenance, item_id, [MaterialInput(consumable_id=battery.id, quantity=2)]
        )
        await maintenance.complete(task.id, MaintenanceComplete(deduct_stock=True))
        sched = await maintenance._materials.deduct(  # noqa: SLF001
            (await maintenance.list_for_item(item_id))[0], date.today()
        )
        assert sched is None
        assert (await service.get(battery.id)).quantity == 3

    async def test_recurring_task_copies_materials_to_the_next_one(
        self, service, maintenance, item_id
    ) -> None:
        battery = await _make(service, quantity=5)
        task = await self._task(
            maintenance, item_id, [MaterialInput(consumable_id=battery.id, quantity=2)],
            interval_days=30,
        )
        result = await maintenance.complete(task.id, MaintenanceComplete(deduct_stock=True))
        assert result.next is not None
        assert [(m.name, m.quantity) for m in result.next.materials] == [("AA battery", 2)]
        assert result.next.stock_deducted_at is None

    async def test_entries_expose_materials_and_shortage(
        self, service, maintenance, item_id
    ) -> None:
        battery = await _make(service, quantity=1)
        await self._task(
            maintenance, item_id, [MaterialInput(consumable_id=battery.id, quantity=2)]
        )
        entries = await maintenance.list_entries("pending")
        assert entries[0].has_shortage is True
        assert entries[0].materials[0].name == "AA battery"
