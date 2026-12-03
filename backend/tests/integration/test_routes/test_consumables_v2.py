"""Integration tests: consumables v2 (tools, expiry, units) over the REST API."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.dependencies import get_db
from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection, CollectionItem
from core.config import get_settings
from main import app

_engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 32


async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as session:
        yield session


@pytest.fixture(autouse=True)
async def _setup_db() -> AsyncGenerator[None, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


@pytest.fixture()
async def client(tmp_path: Path) -> AsyncGenerator[AsyncClient, None]:
    settings = get_settings().model_copy(update={"UPLOAD_DIR": str(tmp_path)})
    app.dependency_overrides[get_db] = _override_get_db
    app.dependency_overrides[get_settings] = lambda: settings
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


async def _seed_item() -> str:
    async with _Session() as s:
        main = MainCategory(name="V", slug="v")
        s.add(main)
        await s.flush()
        sub = SubCategory(main_category_id=main.id, name="NES", slug="nes")
        s.add(sub)
        await s.flush()
        catalog = Catalog(sub_category_id=sub.id, name="NES Games")
        collection = Collection(name="Mine", collection_type="mixed")
        s.add_all([catalog, collection])
        await s.flush()
        cat_item = CatalogItem(catalog_id=catalog.id, title="Zelda")
        s.add(cat_item)
        await s.flush()
        item = CollectionItem(
            collection_id=collection.id, catalog_item_id=cat_item.id, condition="good"
        )
        s.add(item)
        await s.commit()
        return item.id


async def _create(client: AsyncClient, **extra: Any) -> dict[str, Any]:
    body = {"name": "CR2032", "category": "batteries", "unit": "u", "quantity": 5, **extra}
    resp = await client.post("/api/consumables", json=body)
    assert resp.status_code == 201, resp.text
    return resp.json()



def _in(days: int) -> str:
    return (date.today() + timedelta(days=days)).isoformat()


class TestConsumablesV2Api:
    async def test_tools_are_created_reusable_and_flag_is_editable(self, client) -> None:
        tool = await _create(client, name="Pliers", category="tools")
        assert tool["consumes_on_use"] is False
        resp = await client.put(f"/api/consumables/{tool['id']}", json={"consumes_on_use": True})
        assert resp.json()["consumes_on_use"] is True

    async def test_expiry_fields_status_and_filters(self, client) -> None:
        await _create(client, name="old", expires_on=_in(-3))
        await _create(client, name="soon", expires_on=_in(7))
        await _create(client, name="fine", expires_on=_in(300), expiry_warn_days=15)
        rows = {r["name"]: r for r in (await client.get("/api/consumables")).json()}
        assert rows["old"]["expiry_status"] == "expired"
        assert rows["soon"]["expiry_status"] == "soon" and rows["soon"]["days_to_expiry"] == 7
        assert rows["fine"]["expiry_status"] == "ok"
        expired = (await client.get("/api/consumables?expiry=expired")).json()
        assert [r["name"] for r in expired] == ["old"]
        ordered = (await client.get("/api/consumables?sort=expiry")).json()
        assert [r["name"] for r in ordered] == ["old", "soon", "fine"]
        assert (await client.get("/api/consumables?expiry=bogus")).status_code == 422

    async def test_summary_has_expiry_counters(self, client) -> None:
        await _create(client, name="old", expires_on=_in(-1))
        await _create(client, name="soon", expires_on=_in(2))
        summary = (await client.get("/api/consumables/summary")).json()
        assert (summary["expired_count"], summary["expiring_count"]) == (1, 1)

    async def test_restock_with_new_expiry_date_updates_it(self, client) -> None:
        row = await _create(client, expires_on=_in(-1))
        resp = await client.post(
            f"/api/consumables/{row['id']}/movements",
            json={"kind": "in", "quantity": 1, "expires_on": _in(200)},
        )
        assert resp.status_code == 201, resp.text
        assert (await client.get(f"/api/consumables/{row['id']}")).json()["expires_on"] == _in(200)

    async def test_notifications_include_expired_and_expiring_without_duplicates(
        self, client
    ) -> None:
        await _create(client, name="old", expires_on=_in(-1))
        await _create(client, name="soon", expires_on=_in(5))
        first = (await client.get("/api/notifications")).json()["items"]
        second = (await client.get("/api/notifications")).json()["items"]
        kinds = {i["item_title"]: (i["kind"], i["severity"]) for i in first
                 if i["kind"].startswith("consumable_exp")}
        assert kinds == {
            "old": ("consumable_expired", "critical"),
            "soon": ("consumable_expiring", "warning"),
        }
        assert [i["key"] for i in first] == [i["key"] for i in second]

    async def test_calendar_expiry_events_respect_the_window(self, client) -> None:
        row = await _create(client, name="Glue", expires_on=_in(4))
        await _create(client, name="Far", expires_on=_in(90))
        resp = await client.get(f"/api/maintenance/expiries?start={_in(0)}&end={_in(30)}")
        assert resp.status_code == 200
        assert [(e["consumable_id"], e["status"]) for e in resp.json()] == [(row["id"], "soon")]

    async def test_complete_with_tool_and_consumable_reports_both(self, client) -> None:
        item_id = await _seed_item()
        tool = await _create(client, name="Pliers", category="tools", quantity=1)
        glue = await _create(client, name="Glue", category="adhesives", quantity=5)
        resp = await client.post(
            f"/api/collection-items/{item_id}/maintenance",
            json={"maintenance_type": "repair", "due_date": _in(2), "materials": [
                {"consumable_id": tool["id"], "quantity": 1},
                {"consumable_id": glue["id"], "quantity": 2, "unit": "u"},
            ]},
        )
        task = resp.json()
        assert {m["name"]: m["reusable"] for m in task["materials"]} == {
            "Pliers": True, "Glue": False
        }
        done = (await client.post(
            f"/api/maintenance/{task['id']}/complete", json={"deduct_stock": True}
        )).json()
        assert [d["name"] for d in done["deduction"]["deducted"]] == ["Glue"]
        assert [r["name"] for r in done["deduction"]["reusable"]] == ["Pliers"]
        assert (await client.get(f"/api/consumables/{tool['id']}")).json()["quantity"] == 1

    async def test_incompatible_material_unit_returns_422(self, client) -> None:
        item_id = await _seed_item()
        alcohol = await _create(client, name="Alcohol", unit="l", quantity=2)
        resp = await client.post(
            f"/api/collection-items/{item_id}/maintenance",
            json={"maintenance_type": "clean", "due_date": _in(2), "materials": [
                {"consumable_id": alcohol["id"], "quantity": 5, "unit": "g"}]},
        )
        assert resp.status_code == 422

    async def test_expired_material_is_flagged_in_the_planner(self, client) -> None:
        item_id = await _seed_item()
        glue = await _create(client, name="Glue", expires_on=_in(1))
        await client.post(
            f"/api/collection-items/{item_id}/maintenance",
            json={"maintenance_type": "repair", "due_date": _in(10), "materials": [
                {"consumable_id": glue["id"], "quantity": 1}]},
        )
        entry = (await client.get("/api/maintenance")).json()[0]
        assert entry["has_expired_material"] is True
        assert entry["materials"][0]["expired"] is True
