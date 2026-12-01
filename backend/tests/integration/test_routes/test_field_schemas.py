"""Integration tests for per-category custom field definitions."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.auth import get_current_user
from api.dependencies import get_db
from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection
from api.models.user import User
from main import app

_engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)


async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as session:
        yield session


@pytest.fixture(autouse=True)
async def _setup_db():
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


@pytest.fixture()
async def client() -> AsyncGenerator[AsyncClient, None]:
    app.dependency_overrides[get_db] = _override_get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


@pytest.fixture()
async def world() -> dict[str, str]:
    async with _Session() as db:
        main = MainCategory(id=str(uuid4()), name="M", slug="m")
        db.add(main)
        await db.flush()
        sub = SubCategory(id=str(uuid4()), main_category_id=main.id, name="S", slug="s")
        db.add(sub)
        await db.flush()
        catalog = Catalog(id=str(uuid4()), sub_category_id=sub.id, name="C")
        col = Collection(id=str(uuid4()), name="Col", collection_type="mixed")
        db.add_all([catalog, col])
        await db.flush()
        cat_item = CatalogItem(id=str(uuid4()), catalog_id=catalog.id, title="Alpha")
        db.add(cat_item)
        await db.commit()
        return {"sub": sub.id, "collection": col.id, "catalog_item": cat_item.id}


async def _define(client: AsyncClient, sub: str, name: str, kind: str, **extra) -> dict:
    resp = await client.post(
        "/api/field-schemas",
        json={"sub_category_id": sub, "field_name": name, "field_label": name.title(),
              "field_type": kind, **extra},
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _add_item(client: AsyncClient, world, custom: dict | None):
    return await client.post(
        f"/api/collections/{world['collection']}/items",
        json={"catalog_item_id": world["catalog_item"], "condition": "good",
              "custom_fields": custom},
    )


class TestCrud:
    async def test_create_list_update_delete(self, client: AsyncClient, world) -> None:
        field = await _define(client, world["sub"], "format", "select",
                              field_options={"values": ["CD", "LP"]})
        listed = (await client.get(f"/api/field-schemas?sub_category_id={world['sub']}")).json()
        assert [f["field_name"] for f in listed] == ["format"]
        resp = await client.put(
            f"/api/field-schemas/{field['id']}",
            json={"field_label": "Formato", "field_options": {"values": ["CD", "LP", "K7"]}},
        )
        assert resp.json()["field_label"] == "Formato"
        assert resp.json()["field_options"] == {"values": ["CD", "LP", "K7"]}
        assert (await client.delete(f"/api/field-schemas/{field['id']}")).status_code == 204
        assert (
            await client.get(f"/api/field-schemas?sub_category_id={world['sub']}")
        ).json() == []

    async def test_duplicate_key_is_rejected(self, client: AsyncClient, world) -> None:
        await _define(client, world["sub"], "year", "number")
        resp = await client.post(
            "/api/field-schemas",
            json={"sub_category_id": world["sub"], "field_name": "year",
                  "field_label": "Y", "field_type": "text"},
        )
        assert resp.status_code == 409

    @pytest.mark.parametrize("name", ["Bad Name", "1abc", "", "a-b"])
    async def test_invalid_key_is_rejected(self, client: AsyncClient, world, name) -> None:
        resp = await client.post(
            "/api/field-schemas",
            json={"sub_category_id": world["sub"], "field_name": name,
                  "field_label": "x", "field_type": "text"},
        )
        assert resp.status_code == 422

    async def test_select_without_options_is_rejected(self, client: AsyncClient, world) -> None:
        resp = await client.post(
            "/api/field-schemas",
            json={"sub_category_id": world["sub"], "field_name": "f",
                  "field_label": "F", "field_type": "select"},
        )
        assert resp.status_code == 422

    async def test_unknown_type_is_rejected(self, client: AsyncClient, world) -> None:
        resp = await client.post(
            "/api/field-schemas",
            json={"sub_category_id": world["sub"], "field_name": "f",
                  "field_label": "F", "field_type": "color"},
        )
        assert resp.status_code == 422

    async def test_unknown_sub_category_returns_404(self, client: AsyncClient) -> None:
        resp = await client.post(
            "/api/field-schemas",
            json={"sub_category_id": str(uuid4()), "field_name": "f",
                  "field_label": "F", "field_type": "text"},
        )
        assert resp.status_code == 404

    async def test_writes_require_admin(self, client: AsyncClient, world) -> None:
        user = User(
            id="00000000-0000-0000-0000-000000000002", username="u", password_hash="x",
            role="user", is_active=True, must_change_password=False,
        )
        app.dependency_overrides[get_current_user] = lambda: user
        resp = await client.post(
            "/api/field-schemas",
            json={"sub_category_id": world["sub"], "field_name": "f",
                  "field_label": "F", "field_type": "text"},
        )
        assert resp.status_code == 403
        listed = await client.get(f"/api/field-schemas?sub_category_id={world['sub']}")
        assert listed.status_code == 200


class TestValidationOnItems:
    async def test_valid_values_of_every_type_are_accepted(
        self, client: AsyncClient, world
    ) -> None:
        sub = world["sub"]
        await _define(client, sub, "note", "text")
        await _define(client, sub, "year", "number")
        await _define(client, sub, "bought", "date")
        await _define(client, sub, "signed", "boolean")
        await _define(client, sub, "format", "select", field_options={"values": ["CD", "LP"]})
        resp = await _add_item(client, world, {
            "note": "hi", "year": 1999, "bought": "2020-05-01", "signed": True, "format": "LP",
        })
        assert resp.status_code == 201
        assert resp.json()["custom_fields"]["format"] == "LP"

    @pytest.mark.parametrize(
        ("kind", "value"),
        [("number", "abc"), ("number", True), ("boolean", "yes"), ("date", "01/05/2020"),
         ("text", 5)],
    )
    async def test_wrong_type_returns_422(
        self, client: AsyncClient, world, kind: str, value
    ) -> None:
        await _define(client, world["sub"], "f", kind)
        assert (await _add_item(client, world, {"f": value})).status_code == 422

    async def test_select_value_must_be_an_option(self, client: AsyncClient, world) -> None:
        await _define(client, world["sub"], "format", "select", field_options={"values": ["CD"]})
        assert (await _add_item(client, world, {"format": "DVD"})).status_code == 422

    async def test_required_field_is_enforced_on_create(self, client: AsyncClient, world) -> None:
        await _define(client, world["sub"], "serial", "text", is_required=True)
        assert (await _add_item(client, world, None)).status_code == 422
        assert (await _add_item(client, world, {"serial": "A1"})).status_code == 201

    async def test_unknown_keys_pass_through(self, client: AsyncClient, world) -> None:
        await _define(client, world["sub"], "year", "number")
        assert (await _add_item(client, world, {"other": object.__name__})).status_code == 201

    async def test_update_validates_custom_fields(self, client: AsyncClient, world) -> None:
        await _define(client, world["sub"], "year", "number")
        item_id = (await _add_item(client, world, {"year": 1990})).json()["id"]
        bad = await client.put(f"/api/items/{item_id}", json={"custom_fields": {"year": "x"}})
        assert bad.status_code == 422
        ok = await client.put(f"/api/items/{item_id}", json={"custom_fields": {"year": 2001}})
        assert ok.status_code == 200 and ok.json()["custom_fields"]["year"] == 2001

    async def test_no_definitions_means_no_validation(self, client: AsyncClient, world) -> None:
        assert (await _add_item(client, world, {"anything": [1, 2]})).status_code == 201
