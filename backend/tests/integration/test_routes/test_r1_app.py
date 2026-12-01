"""R1: sources, external links, PriceCharting global price, editable parts."""

from __future__ import annotations

import json
from collections.abc import AsyncGenerator
from datetime import date
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.dependencies import get_db
from api.models.base import Base
from api.models.fx import FxRate
from api.services.catalog_import_service import CatalogImportService
from api.services.catalog_search_service import invalidate_cache
from core.config import Settings, get_settings
from core.database import get_async_session
from core.reference_data import ensure_reference_data
from main import app
from tests.catalog_v2 import default_items, envelope

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)

PC_URL = "https://www.pricecharting.com/game/gameboy/tetris"


async def _override_db() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as s:
        yield s


def _items() -> list[dict]:
    items = default_items()
    items[0]["sources"] = [
        {"name": "Wikipedia: List of Game Boy games",
         "url": "https://en.wikipedia.org/wiki/List_of_Game_Boy_games", "kind": "data"}
    ]
    items[0]["external_links"] = [{"site": "pricecharting", "url": PC_URL, "verified": False}]
    items[0]["images"][0]["page_url"] = "https://github.com/x/y/blob/master/a.png"
    items[0]["images"][0]["license"] = "CC BY-SA 4.0"
    return items


def _envelope(items: list[dict] | None = None, sources: bool = True) -> bytes:
    data = json.loads(envelope(items=items if items is not None else _items()))
    if sources:
        data["catalog"]["sources"] = [
            {"name": "No-Intro DAT", "url": "https://example.test/dat", "kind": "data"}
        ]
    return json.dumps(data).encode()


@pytest.fixture()
async def client(tmp_path: Path) -> AsyncGenerator[AsyncClient, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    invalidate_cache()
    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_async_session] = _override_db
    app.dependency_overrides[get_settings] = lambda: Settings(UPLOAD_DIR=str(tmp_path / "up"))
    async with _Session() as s:
        await CatalogImportService(s).execute(_envelope(), is_official=True)
        await ensure_reference_data(s)
        s.add(FxRate(rate_date=date.today(), rate_type="blue", buy=1000, sell=1000))
        await s.commit()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


async def _item(client: AsyncClient, q: str = "tetris", **params) -> dict:
    r = await client.get("/api/catalog-search/items", params={"q": q, **params})
    return r.json()["items"][0]


async def _collection(client: AsyncClient, name: str = "C") -> str:
    r = await client.post(
        "/api/collections", json={"name": name, "collection_type": "multi_category"}
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def _wish(client: AsyncClient, cid: str, item_id: str) -> dict:
    r = await client.post(
        "/api/wishlist", json={"collection_id": cid, "catalog_item_id": item_id}
    )
    assert r.status_code == 201, r.text
    return r.json()


async def _watches(client: AsyncClient, wl: str) -> list[dict]:
    return (await client.get("/api/price-watches", params={"wishlist_item_id": wl})).json()


# ----------------------------------------------------------------------
# Sources
# ----------------------------------------------------------------------


async def test_sources_and_links_are_imported_and_served(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    full = (await client.get(f"/api/catalog-items/{item['id']}")).json()
    assert full["sources"][0]["kind"] == "data"
    assert full["external_links"][0]["site"] == "pricecharting"
    first = full["images"][0]
    assert first["page_url"].startswith("https://github.com/")
    assert first["license"] == "CC BY-SA 4.0"
    catalogs = (await client.get("/api/catalogs")).json()
    assert catalogs[0]["sources"][0]["name"] == "No-Intro DAT"


async def test_files_without_sources_still_import(client: AsyncClient) -> None:
    async with _Session() as s:
        res = await CatalogImportService(s).execute(
            envelope(cat_id="nes", name="NES", sub_category="NES", platform="NES"),
            is_official=True,
        )
    assert res.created_count > 0 and res.error_count == 0


async def test_admin_link_edit_survives_reimport(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    new_link = [{"site": "pricecharting", "url": "https://www.pricecharting.com/game/x/y",
                 "verified": True}]
    r = await client.put(f"/api/catalog-items/{item['id']}", json={"external_links": new_link})
    assert r.status_code == 200, r.text
    async with _Session() as s:
        await CatalogImportService(s).execute(_envelope(), is_official=True)
    full = (await client.get(f"/api/catalog-items/{item['id']}")).json()
    assert full["external_links"] == new_link


async def test_external_links_reject_non_http(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    r = await client.put(
        f"/api/catalog-items/{item['id']}",
        json={"external_links": [{"site": "pricecharting", "url": "javascript:alert(1)"}]},
    )
    assert r.status_code == 422


# ----------------------------------------------------------------------
# PriceCharting global price
# ----------------------------------------------------------------------


async def test_wishlist_creates_idempotent_pricecharting_watch(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    cid = await _collection(client)
    wl = await _wish(client, cid, item["id"])
    watches = await _watches(client, wl["id"])
    assert len(watches) == 1
    w = watches[0]
    assert w["source"] == "pricecharting" and w["enabled"] is True
    assert w["url"] == PC_URL and w["interval_minutes"] == 1440
    assert w["selectors"]["adapter"] == "pricecharting"
    assert w["selectors"]["extra"]["loose"]["css"] == "#used_price .price"
    gp = (await client.get(f"/api/catalog-items/{item['id']}/global-price")).json()
    assert gp["state"] == "pending" and gp["in_wishlist"] is True
    assert gp["watch_id"] == w["id"]
    # idempotent: saving the entry again does not duplicate it
    await client.put(f"/api/wishlist/{wl['id']}", json={"notes": "x"})
    assert len(await _watches(client, wl["id"])) == 1


async def test_item_without_link_uses_search_url(client: AsyncClient) -> None:
    item = await _item(client, region="PAL")
    cid = await _collection(client)
    wl = await _wish(client, cid, item["id"])
    w = (await _watches(client, wl["id"]))[0]
    assert w["url"].startswith("https://www.pricecharting.com/search-products?type=prices&q=")


async def test_deactivating_disables_and_reactivating_enables(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    cid = await _collection(client)
    wl = await _wish(client, cid, item["id"])
    await client.put(f"/api/wishlist/{wl['id']}", json={"is_active": False})
    assert (await _watches(client, wl["id"]))[0]["enabled"] is False
    gp = (await client.get(f"/api/catalog-items/{item['id']}/global-price")).json()
    assert gp["state"] == "none" and gp["in_wishlist"] is False
    await client.put(f"/api/wishlist/{wl['id']}", json={"is_active": True})
    assert (await _watches(client, wl["id"]))[0]["enabled"] is True


async def test_observation_stores_extras_history_and_link(client: AsyncClient) -> None:
    item = await _item(client, region="PAL")
    cid = await _collection(client)
    wl = await _wish(client, cid, item["id"])
    watch = (await _watches(client, wl["id"]))[0]
    resolved = "https://www.pricecharting.com/game/pal-gameboy/tetris"
    r = await client.post(
        f"/api/extension/watches/{watch['id']}/observations",
        json={
            "ok": True, "name_text": "Tetris",
            "extra_texts": {"loose": "$12.34", "cib": "$30.00", "new": "$1,234.50",
                            "graded": "N/A"},
            "resolved_url": resolved,
        },
    )
    assert r.status_code == 201, r.text
    obs = r.json()
    assert obs["extra_prices"] == {"loose": 12.34, "cib": 30.0, "new": 1234.5, "graded": None}
    assert obs["currency"] == "USD" and float(obs["price"]) == 30.0
    assert float(obs["price_usd"]) == 30.0 and float(obs["price_ars"]) == 30000.0
    gp = (await client.get(f"/api/catalog-items/{item['id']}/global-price")).json()
    assert gp["state"] == "ok"
    assert gp["link"] == {"site": "pricecharting", "url": resolved, "verified": True}
    assert gp["latest"]["prices"]["cib"] == 30.0
    conds = {(h["condition"], h["price"]) for h in gp["history"]}
    assert ("cib", 30.0) in conds and ("loose", 12.34) in conds
    # same-day second reading updates, never duplicates
    await client.post(
        f"/api/extension/watches/{watch['id']}/observations",
        json={"ok": True, "extra_texts": {"cib": "$31.00"}},
    )
    gp = (await client.get(f"/api/catalog-items/{item['id']}/global-price")).json()
    assert [h for h in gp["history"] if h["condition"] == "cib"] == [
        {"date": date.today().isoformat(), "condition": "cib", "price": 31.0,
         "previous_url": False}
    ]


async def test_loose_is_the_main_price_without_cib(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    wl = await _wish(client, await _collection(client), item["id"])
    watch = (await _watches(client, wl["id"]))[0]
    r = await client.post(
        f"/api/extension/watches/{watch['id']}/observations",
        json={"ok": True, "extra_texts": {"loose": "$5.00", "cib": ""}},
    )
    assert float(r.json()["price"]) == 5.0


async def test_browser_verification_error_state(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    wl = await _wish(client, await _collection(client), item["id"])
    watch = (await _watches(client, wl["id"]))[0]
    await client.post(
        f"/api/extension/watches/{watch['id']}/observations",
        json={"ok": False, "error": "requiere verificación del navegador"},
    )
    gp = (await client.get(f"/api/catalog-items/{item['id']}/global-price")).json()
    assert gp["state"] == "verifying"
    await client.post(
        f"/api/extension/watches/{watch['id']}/observations",
        json={"ok": False, "error": "selector no encontrado"},
    )
    gp = (await client.get(f"/api/catalog-items/{item['id']}/global-price")).json()
    assert gp["state"] == "error" and gp["error"] == "selector no encontrado"


async def test_observation_validation_caps(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    wl = await _wish(client, await _collection(client), item["id"])
    watch = (await _watches(client, wl["id"]))[0]
    url = f"/api/extension/watches/{watch['id']}/observations"
    too_many = {f"k{i}": "$1" for i in range(21)}
    assert (await client.post(url, json={"extra_texts": too_many})).status_code == 422
    assert (await client.post(url, json={"extra_texts": {"a": "x" * 201}})).status_code == 422
    assert (await client.post(url, json={"resolved_url": "ftp://x"})).status_code == 422


async def test_selectors_accept_extra_and_adapter_but_cap_size(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    wl = await _wish(client, await _collection(client), item["id"])
    ok = await client.post(
        "/api/extension/watches",
        json={"wishlist_item_id": wl["id"], "url": "https://shop.example.test/p",
              "selectors": {"price": {"css": ".p"}, "extra": {"a": {"css": ".a"}},
                            "adapter": "x"}},
    )
    assert ok.status_code == 201, ok.text
    big = await client.post(
        "/api/extension/watches",
        json={"wishlist_item_id": wl["id"], "url": "https://shop.example.test/q",
              "selectors": {"extra": {f"k{i}": {"css": "x" * 600} for i in range(18)}}},
    )
    assert big.status_code == 422


async def test_server_never_fetches_pricecharting(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    r = await client.post(
        f"/api/catalog-items/{item['id']}/price-lookup", json={"url": PC_URL}
    )
    assert r.status_code in (404, 405)


async def test_backfill_creates_missing_watches(client: AsyncClient) -> None:
    from sqlalchemy import delete

    from api.models.price_watch import PriceWatch
    from api.services.pricecharting_service import PriceChartingService

    item = await _item(client, region="NA")
    wl = await _wish(client, await _collection(client), item["id"])
    async with _Session() as s:
        await s.execute(delete(PriceWatch))
        await s.commit()
    assert await _watches(client, wl["id"]) == []
    async with _Session() as s:
        assert await PriceChartingService(s).backfill() == 1
        assert await PriceChartingService(s).backfill() == 0
    assert len(await _watches(client, wl["id"])) == 1


# ----------------------------------------------------------------------
# Editable parts
# ----------------------------------------------------------------------


async def test_part_types_seeded_and_protected(client: AsyncClient) -> None:
    types = (await client.get("/api/part-types")).json()
    keys = {t["key"] for t in types}
    for k in ("cartridge", "box", "manual", "warranty_card", "slipcase", "extras", "poster"):
        assert k in keys
    box = next(t for t in types if t["key"] == "box")
    assert (await client.delete(f"/api/part-types/{box['id']}")).status_code == 422
    created = await client.post(
        "/api/part-types", json={"name_es": "Funda de tela", "role": "accessory"}
    )
    assert created.status_code == 201, created.text
    ct = created.json()
    assert ct["key"] == "funda_de_tela" and ct["is_builtin"] is False
    dup = await client.post("/api/part-types", json={"name_es": "Funda de tela"})
    assert dup.status_code == 409
    renamed = await client.put(f"/api/part-types/{ct['id']}", json={"name_es": "Funda textil"})
    assert renamed.json()["name_es"] == "Funda textil"
    assert (await client.post(
        "/api/part-types", json={"name_es": "X", "role": "nope"}
    )).status_code == 422
    assert (await client.delete(f"/api/part-types/{ct['id']}")).status_code == 204
    found = (await client.get("/api/part-types", params={"q": "garant"})).json()
    assert {t["key"] for t in found} == {"registration_card", "warranty_card"}


async def test_override_validation_and_persistence_across_reimport(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    url = f"/api/catalog-items/{item['id']}/components"
    base = (await client.get(url)).json()["components"]
    assert base[0]["key"] == "cartridge"
    parts = [
        {"key": "cartridge", "role": "primary"},
        {"key": "box", "role": "packaging"},
        {"key": "manual", "role": "documentation", "default": False},
        {"key": "warranty_card", "role": "documentation", "default": False},
    ]
    r = await client.put(url, json={"components": parts})
    assert r.status_code == 200, r.text
    assert r.json()["source"] == "item"
    assert [p["key"] for p in r.json()["components"]] == [
        "cartridge", "box", "manual", "warranty_card"
    ]
    assert r.json()["components"][2]["default"] is False
    # validation
    assert (await client.put(url, json={"components": [{"key": "nope"}]})).status_code == 422
    two = [{"key": "cartridge", "role": "primary"}, {"key": "disc", "role": "primary"}]
    assert (await client.put(url, json={"components": two})).status_code == 422
    none = [{"key": "box", "role": "packaging"}]
    assert (await client.put(url, json={"components": none})).status_code == 422
    dup = [{"key": "cartridge", "role": "primary"}, {"key": "cartridge", "role": "primary"}]
    assert (await client.put(url, json={"components": dup})).status_code == 422
    assert (await client.put(url, json={"components": []})).status_code == 422
    # re-import keeps the override
    async with _Session() as s:
        await CatalogImportService(s).execute(_envelope(), is_official=True)
    after = (await client.get(url)).json()
    assert after["source"] == "item" and len(after["components"]) == 4
    # reset restores the template and lets re-import own the field again
    reset = (await client.delete(url)).json()
    assert reset["source"] != "item" and len(reset["components"]) == len(base)


async def test_cap_of_40_parts(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    url = f"/api/catalog-items/{item['id']}/components"
    for i in range(41):
        await client.post("/api/part-types", json={"name_es": f"Parte {i}"})
    types = (await client.get("/api/part-types")).json()
    custom = [t for t in types if not t["is_builtin"]]
    parts = [{"key": "cartridge", "role": "primary"}] + [
        {"key": t["key"], "role": "accessory"} for t in custom[:40]
    ]
    assert len(parts) == 41
    assert (await client.put(url, json={"components": parts})).status_code == 422


async def test_catalog_template_edit_applies_to_items_without_override(
    client: AsyncClient,
) -> None:
    item = await _item(client, region="NA")
    other = await _item(client, region="PAL")
    catalog_id = item["catalog_id"]
    r = await client.put(
        f"/api/catalogs/{catalog_id}/components",
        json={"components": [{"key": "cartridge", "role": "primary"},
                             {"key": "warranty_card", "role": "documentation"}]},
    )
    assert r.status_code == 200, r.text
    got = (await client.get(f"/api/catalog-items/{other['id']}/components")).json()
    assert got["source"] == "catalog" and len(got["components"]) == 2
    await client.put(
        f"/api/catalog-items/{item['id']}/components",
        json={"components": [{"key": "cartridge", "role": "primary"}]},
    )
    r = await client.put(
        f"/api/catalogs/{catalog_id}/components",
        params={"clear_item_overrides": True},
        json={"components": [{"key": "cartridge", "role": "primary"}]},
    )
    assert r.json()["cleared_overrides"] >= 1


async def test_add_to_collection_with_per_part_state_and_catalog_changes(
    client: AsyncClient,
) -> None:
    item = await _item(client, region="NA")
    iurl = f"/api/catalog-items/{item['id']}/components"
    await client.put(
        iurl,
        json={"components": [
            {"key": "cartridge", "role": "primary"},
            {"key": "box", "role": "packaging"},
            {"key": "manual", "role": "documentation"},
            {"key": "warranty_card", "role": "documentation", "default": False},
        ]},
    )
    cid = await _collection(client)
    r = await client.post(
        f"/api/collections/{cid}/items",
        json={"catalog_item_id": item["id"], "condition": "good", "parts": [
            {"key": "cartridge", "is_present": True, "condition": "good"},
            {"key": "box", "is_present": True, "condition": "good"},
            {"key": "manual", "is_present": False},
            {"key": "warranty_card", "is_present": True, "condition": "fair"},
        ]},
    )
    assert r.status_code == 201, r.text
    copy = r.json()
    parts = (await client.get(f"/api/items/{copy['id']}/parts")).json()["parts"]
    by = {p["key"]: p for p in parts}
    assert by["box"]["is_present"] and by["box"]["condition"] == "good"
    assert by["manual"]["is_present"] is False
    assert by["warranty_card"]["is_present"] and by["warranty_card"]["condition"] == "fair"
    # the catalog later drops "box" and adds "poster": nothing breaks
    await client.put(
        iurl,
        json={"components": [
            {"key": "cartridge", "role": "primary"},
            {"key": "manual", "role": "documentation"},
            {"key": "warranty_card", "role": "documentation"},
            {"key": "poster", "role": "accessory"},
        ]},
    )
    parts = (await client.get(f"/api/items/{copy['id']}/parts")).json()["parts"]
    by = {p["key"]: p for p in parts}
    assert by["poster"]["is_present"] is False and by["poster"]["retired"] is False
    assert by["box"]["retired"] is True and by["box"]["is_present"] is True
    assert by["warranty_card"]["is_present"] is True


async def test_diagnostic_price_texts_and_fallback_order(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    wl = await _wish(client, await _collection(client), item["id"])
    r = await client.post(
        "/api/extension/watches",
        json={"wishlist_item_id": wl["id"], "url": "https://shop.example.test/p",
              "selectors": {"price": {"css": ".p"}}, "currency_hint": "USD"},
    )
    url = f"/api/extension/watches/{r.json()['id']}/observations"
    # structured wins over picked when price_text is missing
    o = (await client.post(url, json={
        "ok": True, "structured_price_text": "USD 10.00", "picked_price_text": "USD 99.00",
        "stock_text": "In stock"})).json()
    assert float(o["price"]) == 10.0 and o["structured_price_text"] == "USD 10.00"
    assert o["picked_price_text"] == "USD 99.00" and o["in_stock"] is True
    # picked is the last resort
    o = (await client.post(url, json={"ok": True, "picked_price_text": "USD 7.00",
                                      "stock_text": "Out of stock"})).json()
    assert float(o["price"]) == 7.0 and o["in_stock"] is False
    # price_text wins over both
    o = (await client.post(url, json={"ok": True, "price_text": "USD 1.00",
                                      "structured_price_text": "USD 10.00"})).json()
    assert float(o["price"]) == 1.0
    # limits
    assert (await client.post(url, json={"structured_price_text": "x" * 201})).status_code == 422
    assert (await client.post(url, json={"picked_price_text": "x" * 201})).status_code == 422
    assert (await client.post(url, json={"price_text": "x" * 201})).status_code == 422
    assert (await client.post(url, json={"stock_text": "x" * 301})).status_code == 422


async def test_other_currencies_keep_their_original_price(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    wl = await _wish(client, await _collection(client), item["id"])
    r = await client.post(
        "/api/extension/watches",
        json={"wishlist_item_id": wl["id"], "url": "https://shop.example.test/p",
              "selectors": {"price": {"css": ".p"}}},
    )
    url = f"/api/extension/watches/{r.json()['id']}/observations"
    o = (await client.post(url, json={"ok": True, "price_text": "MXN $1,299.00"})).json()
    assert o["currency"] == "MXN" and float(o["price"]) == 1299.0
    assert o["price_usd"] is None


async def test_pricecharting_only_extra_texts_without_price_text(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    wl = await _wish(client, await _collection(client), item["id"])
    watch = (await _watches(client, wl["id"]))[0]
    o = (await client.post(
        f"/api/extension/watches/{watch['id']}/observations",
        json={"ok": True, "extra_texts": {"cib": "$20.00", "loose": "$8.00"}},
    )).json()
    assert float(o["price"]) == 20.0 and o["price_text"] == "$20.00"
