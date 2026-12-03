"""Integration tests: consumables REST API, maintenance materials and low-stock alerts."""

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


class TestConsumablesApi:
    async def test_create_returns_201_with_quantity_and_flags(self, client: AsyncClient) -> None:
        row = await _create(client, min_stock=2)
        assert (row["quantity"], row["is_low"], row["is_out"], row["has_photo"]) == (
            5, False, False, False,
        )

    async def test_create_with_blank_name_returns_422(self, client: AsyncClient) -> None:
        resp = await client.post("/api/consumables", json={"name": ""})
        assert resp.status_code == 422

    async def test_list_filters_and_low_only(self, client: AsyncClient) -> None:
        await _create(client, name="Alcohol", category="cleaning", quantity=1, min_stock=2)
        await _create(client, name="Cloth", category="cloths", quantity=9)
        assert len((await client.get("/api/consumables")).json()) == 2
        assert [r["name"] for r in (await client.get("/api/consumables?low_only=true")).json()] == [
            "Alcohol"
        ]
        assert len((await client.get("/api/consumables?search=cloth")).json()) == 1
        assert len((await client.get("/api/consumables?category=cleaning")).json()) == 1

    async def test_get_unknown_returns_404(self, client: AsyncClient) -> None:
        resp = await client.get("/api/consumables/00000000-0000-0000-0000-000000000009")
        assert resp.status_code == 404

    async def test_update_then_get_returns_new_values(self, client: AsyncClient) -> None:
        row = await _create(client)
        resp = await client.put(f"/api/consumables/{row['id']}", json={"unit": "ml", "min_stock": 4})
        assert resp.status_code == 200
        assert (resp.json()["unit"], resp.json()["is_low"]) == ("ml", False)

    async def test_delete_is_soft_and_restorable(self, client: AsyncClient) -> None:
        row = await _create(client)
        assert (await client.delete(f"/api/consumables/{row['id']}")).status_code == 204
        assert (await client.get(f"/api/consumables/{row['id']}")).status_code == 404
        assert (await client.post(f"/api/consumables/{row['id']}/restore")).status_code == 200
        assert (await client.get(f"/api/consumables/{row['id']}")).status_code == 200

    async def test_movements_in_out_adjust_and_history(self, client: AsyncClient) -> None:
        row = await _create(client, quantity=0)
        url = f"/api/consumables/{row['id']}/movements"
        assert (await client.post(url, json={"kind": "in", "quantity": 10})).status_code == 201
        assert (await client.post(url, json={"kind": "out", "quantity": 4})).status_code == 201
        adjust = await client.post(url, json={"kind": "adjust", "quantity": 3, "reason": "count"})
        assert adjust.json()["delta"] == -3
        history = (await client.get(url)).json()
        assert [m["kind"] for m in history][:1] == ["adjust"] and len(history) == 3
        assert (await client.get(f"/api/consumables/{row['id']}")).json()["quantity"] == 3

    async def test_out_over_stock_returns_422(self, client: AsyncClient) -> None:
        row = await _create(client, quantity=1)
        resp = await client.post(
            f"/api/consumables/{row['id']}/movements", json={"kind": "out", "quantity": 2}
        )
        assert resp.status_code == 422

    async def test_summary_and_categories(self, client: AsyncClient) -> None:
        await _create(client, quantity=0, min_stock=1, category="glue")
        summary = (await client.get("/api/consumables/summary")).json()
        assert (summary["total"], summary["low_count"], summary["out_count"]) == (1, 1, 1)
        cats = (await client.get("/api/consumables/categories")).json()["categories"]
        assert "batteries" in cats and "glue" in cats

    async def test_categories_include_new_defaults_and_counts(self, client: AsyncClient) -> None:
        await _create(client, name="A", category="button_cell")
        await _create(client, name="B", category="button_cell")
        await _create(client, name="C", category="batteries")
        body = (await client.get("/api/consumables/categories")).json()
        for key in ("batteries", "rechargeable", "cloths", "tools", "other", "packaging"):
            assert key in body["categories"]
        assert len(body["categories"]) == len(set(body["categories"]))
        assert body["counts"] == {"button_cell": 2, "batteries": 1}

    async def test_photo_upload_download_and_delete(self, client: AsyncClient) -> None:
        row = await _create(client)
        url = f"/api/consumables/{row['id']}/photo"
        up = await client.put(url, files={"file": ("p.png", PNG, "image/png")})
        assert up.status_code == 200 and up.json()["has_photo"] is True
        got = await client.get(url)
        assert got.status_code == 200 and got.content == PNG
        assert got.headers["content-type"] == "image/png"
        assert (await client.delete(url)).json()["has_photo"] is False
        assert (await client.get(url)).status_code == 404

    async def test_photo_with_spoofed_content_returns_error(self, client: AsyncClient) -> None:
        row = await _create(client)
        resp = await client.put(
            f"/api/consumables/{row['id']}/photo",
            files={"file": ("p.png", b"not an image at all", "image/png")},
        )
        assert resp.status_code in (400, 422)


class TestNotifications:
    async def test_low_and_out_consumables_appear_in_notifications(
        self, client: AsyncClient
    ) -> None:
        await _create(client, name="Low", quantity=1, min_stock=2)
        await _create(client, name="Out", quantity=0, min_stock=2)
        await _create(client, name="Fine", quantity=9, min_stock=2)
        data = (await client.get("/api/notifications")).json()
        kinds = {n["item_title"]: (n["kind"], n["severity"]) for n in data["items"]}
        assert kinds == {
            "Low": ("consumable_low", "warning"),
            "Out": ("consumable_out", "critical"),
        }


class TestMaintenanceMaterialsApi:
    async def test_schedule_with_materials_shows_shortage_and_deduct_on_complete(
        self, client: AsyncClient
    ) -> None:
        item_id = await _seed_item()
        battery = await _create(client, quantity=1)
        due = (date.today() + timedelta(days=2)).isoformat()
        resp = await client.post(
            f"/api/collection-items/{item_id}/maintenance",
            json={
                "maintenance_type": "battery", "due_date": due,
                "materials": [{"consumable_id": battery["id"], "quantity": 2}],
            },
        )
        assert resp.status_code == 201, resp.text
        task = resp.json()
        assert task["has_shortage"] is True and task["materials"][0]["name"] == "CR2032"
        entries = (await client.get("/api/maintenance")).json()
        assert entries[0]["materials"][0]["shortage"] is True

        await client.post(
            f"/api/consumables/{battery['id']}/movements", json={"kind": "in", "quantity": 5}
        )
        done = await client.post(
            f"/api/maintenance/{task['id']}/complete", json={"deduct_stock": True}
        )
        assert done.status_code == 200, done.text
        assert done.json()["deduction"]["deducted"][0]["quantity"] == 2
        assert (await client.get(f"/api/consumables/{battery['id']}")).json()["quantity"] == 4
        again = await client.post(f"/api/maintenance/{task['id']}/complete", json={})
        assert again.status_code == 422
        history = (await client.get(f"/api/consumables/{battery['id']}/movements")).json()
        assert sum(1 for m in history if m["maintenance_id"] == task["id"]) == 1

    async def test_schedule_with_unknown_material_returns_404(self, client: AsyncClient) -> None:
        item_id = await _seed_item()
        resp = await client.post(
            f"/api/collection-items/{item_id}/maintenance",
            json={
                "maintenance_type": "x", "due_date": date.today().isoformat(),
                "materials": [
                    {"consumable_id": "00000000-0000-0000-0000-000000000009", "quantity": 1}
                ],
            },
        )
        assert resp.status_code == 404

    async def test_schedule_with_zero_material_quantity_returns_422(
        self, client: AsyncClient
    ) -> None:
        item_id = await _seed_item()
        battery = await _create(client)
        resp = await client.post(
            f"/api/collection-items/{item_id}/maintenance",
            json={
                "maintenance_type": "x", "due_date": date.today().isoformat(),
                "materials": [{"consumable_id": battery["id"], "quantity": 0}],
            },
        )
        assert resp.status_code == 422
