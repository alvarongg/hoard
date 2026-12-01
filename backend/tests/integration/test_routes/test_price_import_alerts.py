"""Local price import, manual FX endpoints and wishlist alerts from local prices."""

from __future__ import annotations

import json
from collections.abc import AsyncGenerator
from datetime import date
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.dependencies import get_db
from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection, CollectionItem
from api.models.price_history import CatalogPriceHistory
from api.models.wishlist import WishlistItem
from core.database import get_async_session
from main import app

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)
EAN = "4902370500001"


def _id() -> str:
    return str(uuid4())


async def _override() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as s:
        yield s


class Ids:
    tetris: str
    mario: str
    mario2: str
    wishlist: str
    collection: str


@pytest.fixture()
async def ids() -> AsyncGenerator[Ids, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    out = Ids()
    async with _Session() as db:
        mc = MainCategory(id=_id(), name="Games", slug="games")
        sub = SubCategory(id=_id(), main_category_id=mc.id, name="GB", slug="gb")
        db.add_all([mc, sub])
        await db.flush()
        cat = Catalog(id=_id(), sub_category_id=sub.id, name="GB", kind="game")
        db.add(cat)
        await db.flush()
        tetris = CatalogItem(id=_id(), catalog_id=cat.id, title="Tetris", ean=EAN)
        mario = CatalogItem(id=_id(), catalog_id=cat.id, title="Super Mario Land", sku="DMG-ML")
        mario2 = CatalogItem(id=_id(), catalog_id=cat.id, title="super mario land")
        coll = Collection(id=_id(), name="GB", collection_type="mixed")
        db.add_all([tetris, mario, mario2, coll])
        await db.flush()
        wish = WishlistItem(
            id=_id(), collection_id=coll.id, catalog_item_id=tetris.id,
            max_price=20, currency="USD",
        )  # fmt: skip
        db.add(wish)
        await db.commit()
        out.tetris, out.mario, out.mario2 = tetris.id, mario.id, mario2.id
        out.wishlist, out.collection = wish.id, coll.id
    yield out
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


@pytest.fixture()
async def client(ids: Ids) -> AsyncGenerator[AsyncClient, None]:
    app.dependency_overrides[get_async_session] = _override
    app.dependency_overrides[get_db] = _override
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


def _files(text: str, name: str = "prices.csv") -> dict:
    return {"file": (name, text.encode(), "text/plain")}


def _opts(**extra: object) -> dict:
    mapping = extra.pop("mapping", {"ean": "ean", "price": "price"})
    return {"options": json.dumps({"mapping": mapping, **extra})}


CSV_OK = f'ean,price,date\n{EAN},"12,50",2026-11-01\n'
DATED = {"ean": "ean", "price": "price", "price_date": "date"}


async def test_preview_matches_by_ean_and_writes_nothing(client: AsyncClient) -> None:
    resp = await client.post(
        "/api/price-import/preview", files=_files(CSV_OK), data=_opts(mapping=DATED)
    )
    body = resp.json()
    assert resp.status_code == 200
    assert (body["ok"], body["errors"], body["committed"]) == (1, 0, False)
    assert body["rows"][0]["matched_by"] == "ean" and body["rows"][0]["price"] == "12.50"
    async with _Session() as db:
        assert (await db.execute(select(CatalogPriceHistory))).first() is None


async def test_commit_writes_history_and_skips_duplicates_on_second_run(
    client: AsyncClient, ids: Ids
) -> None:
    data = _opts(mapping=DATED, currency="ars")
    first = (await client.post("/api/price-import/commit", files=_files(CSV_OK), data=data)).json()
    second = (await client.post("/api/price-import/commit", files=_files(CSV_OK), data=data)).json()
    assert (first["created"], second["created"], second["duplicates"]) == (1, 0, 1)
    async with _Session() as db:
        row = (await db.execute(select(CatalogPriceHistory))).scalar_one()
    assert row.catalog_item_id == ids.tetris and row.currency == "ARS"
    assert row.source == "import:prices.csv" and row.price_date == date(2026, 11, 1)


async def test_commit_on_duplicate_update_replaces_price(client: AsyncClient) -> None:
    await client.post(
        "/api/price-import/commit", files=_files(CSV_OK), data=_opts(mapping=DATED)
    )
    newer = f"ean,price,date\n{EAN},30,2026-11-01\n"
    body = (
        await client.post(
            "/api/price-import/commit", files=_files(newer),
            data=_opts(mapping=DATED, on_duplicate="update"),
        )  # fmt: skip
    ).json()
    assert body["updated"] == 1
    async with _Session() as db:
        assert float((await db.execute(select(CatalogPriceHistory.price))).scalar_one()) == 30.0


async def test_report_lists_errors_unknown_ambiguous_and_invalid_price(
    client: AsyncClient,
) -> None:
    text = "name,price\nTetris,5\nNo Such Game,5\nsuper mario land,5\nTetris,abc\nTetris,-3\n"
    body = (
        await client.post(
            "/api/price-import/preview", files=_files(text),
            data=_opts(mapping={"name": "name", "price": "price"}),
        )  # fmt: skip
    ).json()
    assert (body["total"], body["ok"], body["errors"]) == (5, 1, 4)
    errors = {r["row"]: r["error"] for r in body["rows"] if r["status"] == "error"}
    assert "no catalog item" in errors[3]
    assert "ambiguous" in errors[4]
    assert errors[5].startswith("invalid") and errors[6].startswith("invalid")


async def test_match_by_item_id_and_sku_and_json_file(client: AsyncClient, ids: Ids) -> None:
    payload = [{"id": ids.tetris, "p": 10, "cur": "EUR"}, {"id": "nope", "p": 10}]
    body = (
        await client.post(
            "/api/price-import/preview", files=_files(json.dumps(payload), "x.json"),
            data=_opts(mapping={"item_id": "id", "price": "p", "currency": "cur"}),
        )  # fmt: skip
    ).json()
    assert (body["ok"], body["errors"]) == (1, 1)
    sku = (
        await client.post(
            "/api/price-import/preview", files=_files("sku;price\nDMG-ML;7,5\n"),
            data=_opts(mapping={"sku": "sku", "price": "price"}),
        )  # fmt: skip
    ).json()
    assert sku["ok"] == 1 and sku["rows"][0]["matched_by"] == "sku"


@pytest.mark.parametrize(
    "mapping",
    [{"ean": "ean"}, {"price": "price"}, {"ean": "missing", "price": "price"},
     {"bogus": "ean", "ean": "ean", "price": "price"}],
)  # fmt: skip
async def test_bad_mapping_is_rejected_with_422(client: AsyncClient, mapping: dict) -> None:
    resp = await client.post(
        "/api/price-import/preview", files=_files(CSV_OK), data=_opts(mapping=mapping)
    )
    assert resp.status_code == 422


async def test_malformed_options_and_empty_file_are_rejected(client: AsyncClient) -> None:
    bad = await client.post(
        "/api/price-import/preview", files=_files(CSV_OK), data={"options": "{nope"}
    )
    empty = await client.post(
        "/api/price-import/preview", files=_files("ean,price\n"), data=_opts()
    )
    assert bad.status_code == 422 and empty.status_code == 422


async def test_manual_fx_endpoints_roundtrip_and_settings(client: AsyncClient) -> None:
    created = await client.post(
        "/api/fx/manual",
        json={"rate_date": "2026-11-30", "base": "eur", "quote": "usd", "rate": "1.08"},
    )
    assert created.status_code == 201 and created.json()["base"] == "EUR"
    listed = (await client.get("/api/fx/manual")).json()
    assert len(listed) == 1
    settings = (await client.put("/api/fx/settings", json={"base_currency": "EUR"})).json()
    assert settings["base_currency"] == "EUR" and settings["online_provider"] == "off"
    latest = (await client.get("/api/fx/latest")).json()
    assert "EUR" in latest["currencies"] and latest["offline"] is False
    conv = (await client.get("/api/fx/convert", params={"amount": 108, "currency": "USD"})).json()
    assert conv["base_currency"] == "EUR" and round(conv["base"], 2) == 100.0
    assert (await client.delete(f"/api/fx/manual/{listed[0]['id']}")).status_code == 204
    assert (await client.delete(f"/api/fx/manual/{listed[0]['id']}")).status_code == 404


async def test_manual_fx_invalid_rate_is_422(client: AsyncClient) -> None:
    resp = await client.post(
        "/api/fx/manual",
        json={"rate_date": "2026-11-30", "base": "EUR", "quote": "EUR", "rate": "1"},
    )
    assert resp.status_code == 422


async def test_refresh_when_provider_off_is_503(client: AsyncClient) -> None:
    assert (await client.post("/api/fx/refresh")).status_code == 503


async def test_refresh_when_offline_mode_is_503(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    await client.put("/api/fx/settings", json={"online_provider": "dolarapi"})
    monkeypatch.setattr("core.offline.get_settings", lambda: type("S", (), {"OFFLINE_MODE": True})())
    assert (await client.post("/api/fx/refresh")).status_code == 503
    assert (await client.get("/api/fx/latest")).json()["offline"] is True


async def _alerts(client: AsyncClient) -> list[dict]:
    return (await client.get("/api/dashboard/alerts")).json()["items"]


async def test_imported_price_under_target_raises_in_app_alert(
    client: AsyncClient, ids: Ids
) -> None:
    assert await _alerts(client) == []
    await client.post(
        "/api/price-import/commit", files=_files(f"ean,price\n{EAN},15\n"),
        data=_opts(source="Shop list"),
    )  # fmt: skip
    items = await _alerts(client)
    assert [a["kind"] for a in items] == ["under_target"]
    assert items[0]["shop"] == "Shop list" and items[0]["wishlist_item_id"] == ids.wishlist


async def test_imported_price_over_target_raises_no_alert(client: AsyncClient) -> None:
    await client.post(
        "/api/price-import/commit", files=_files(f"ean,price\n{EAN},99\n"), data=_opts()
    )
    assert await _alerts(client) == []


async def test_imported_foreign_currency_alerts_using_manual_rate(client: AsyncClient) -> None:
    await client.post(
        "/api/fx/manual",
        json={"rate_date": "2026-01-01", "base": "USD", "quote": "ARS", "rate": "1000"},
    )
    await client.post(
        "/api/price-import/commit",
        files=_files(f"ean,price\n{EAN},15000\n"),
        data=_opts(currency="ARS"),
    )
    assert [a["kind"] for a in await _alerts(client)] == ["under_target"]


async def test_imported_price_values_owned_copy_in_usd(client: AsyncClient, ids: Ids) -> None:
    from api.services.valuation_service import Valuation

    async with _Session() as db:
        db.add(
            CollectionItem(
                id=_id(), collection_id=ids.collection, catalog_item_id=ids.tetris,
                condition="good",
            )  # fmt: skip
        )
        await db.commit()
    await client.post(
        "/api/fx/manual",
        json={"rate_date": "2026-01-01", "base": "EUR", "quote": "USD", "rate": "2"},
    )
    await client.post(
        "/api/price-import/commit", files=_files(f"ean,price\n{EAN},10\n"),
        data=_opts(currency="EUR", condition="good"),
    )  # fmt: skip
    async with _Session() as db:
        item = (await db.execute(select(CollectionItem))).scalar_one()
        val = await Valuation.load(db, [item])
        got = val.value(item)
    assert (got.source, round(got.usd or 0, 2)) == ("imported", 20.0)
    assert val.to_usd(10, "EUR", None) == 20.0 and val.to_usd(10, "XXX", None) is None
