"""Price watch editing (selectors, url, currency, number format), history and stock."""

# ruff: noqa: F811
from __future__ import annotations

from decimal import Decimal

from httpx import AsyncClient

from tests.integration.test_routes.test_price_watches import (  # noqa: F401  (fixtures)
    _create,
    client,
    ids,
)


def _obs_url(watch_id: str) -> str:
    return f"/api/extension/watches/{watch_id}/observations"


async def _read(client: AsyncClient, watch_id: str, **body):
    r = await client.post(_obs_url(watch_id), json=body)
    assert r.status_code == 201, r.text
    return r.json()


# ----------------------------- editing -----------------------------


async def test_update_selectors_invalidates_old_readings_and_requests_reread(client, ids) -> None:
    w = await _create(client, ids["wl"])
    await _read(client, w["id"], price_text="$ 45.000")
    r = await client.put(
        f"/api/price-watches/{w['id']}",
        json={"selectors": {"price": {"css": ".new-price"}, "name": {"css": "h1"}}},
    )
    assert r.status_code == 200
    edited = r.json()
    assert edited["config_version"] == 2
    assert edited["due"] is True and edited["last_price"] is None
    assert edited["readings_valid_from"] is not None
    assert (await client.get(f"/api/price-watches/{w['id']}/observations")).json() == []
    stale = (await client.get(f"/api/price-watches/{w['id']}/observations?include_stale=true")).json()
    assert len(stale) == 1 and stale[0]["stale"] is True


async def test_update_interval_label_keeps_readings(client, ids) -> None:
    w = await _create(client, ids["wl"])
    await _read(client, w["id"], price_text="$ 45.000")
    r = await client.put(
        f"/api/price-watches/{w['id']}", json={"interval_minutes": 60, "label": "  Tienda X "}
    )
    body = r.json()
    assert body["interval_minutes"] == 60 and body["label"] == "Tienda X"
    assert body["last_price"] is not None and body["readings_valid_from"] is None
    assert len((await client.get(f"/api/price-watches/{w['id']}/observations")).json()) == 1


async def test_update_url_changes_domain_and_rejects_duplicates(client, ids) -> None:
    first = await _create(client, ids["wl"])
    second = await _create(client, ids["wl"], url="https://shop.example.com/zelda")
    moved = await client.put(
        f"/api/price-watches/{first['id']}", json={"url": "https://other.example.org/p"}
    )
    assert moved.json()["domain"] == "other.example.org"
    clash = await client.put(
        f"/api/price-watches/{first['id']}", json={"url": second["url"]}
    )
    assert clash.status_code == 422


async def test_update_rejects_invalid_values(client, ids) -> None:
    w = await _create(client, ids["wl"])
    url = f"/api/price-watches/{w['id']}"
    assert (await client.put(url, json={"number_format": "xx"})).status_code == 422
    assert (await client.put(url, json={"currency_override": "dollars"})).status_code == 422
    assert (await client.put(url, json={"url": "ftp://x"})).status_code == 422
    bad = {"selectors": {"stock_pattern": {"regex": "(oops"}}}
    assert (await client.put(url, json=bad)).status_code == 422


async def test_config_history_archives_each_change(client, ids) -> None:
    w = await _create(client, ids["wl"])
    await client.put(f"/api/price-watches/{w['id']}", json={"currency_override": "eur"})
    await client.put(f"/api/price-watches/{w['id']}", json={"interval_minutes": 30})
    history = (await client.get(f"/api/price-watches/{w['id']}/config-history")).json()
    assert [h["version"] for h in history] == [3, 2, 1]
    assert history[1]["changed_fields"] == ["currency_override"]
    assert history[1]["config"]["currency_override"] == "EUR"
    assert history[0]["config"]["interval_minutes"] == 30


# ----------------------------- currency -----------------------------


async def test_currency_override_wins_over_detected_symbol(client, ids) -> None:
    w = await _create(client, ids["wl"])
    await client.put(f"/api/price-watches/{w['id']}", json={"currency_override": "USD"})
    obs = await _read(client, w["id"], price_text="$ 45.000")
    assert obs["currency"] == "USD" and obs["currency_source"] == "override"
    assert obs["config_version"] == 2
    assert Decimal(obs["price_usd"]) == 45000


async def test_currency_detected_from_text_and_structured(client, ids) -> None:
    w = await _create(client, ids["wl"], url="https://shop.example.com/a")
    plain = await _read(client, w["id"], price_text="US$ 20")
    assert (plain["currency"], plain["currency_source"]) == ("USD", "symbol")
    structured = await _read(
        client, w["id"], price_text="EUR 20.00", structured_price_text="EUR 20.00"
    )
    assert (structured["currency"], structured["currency_source"]) == ("EUR", "symbol")
    jsonld = await _read(client, w["id"], price_text="20.00", price_currency="gbp")
    assert (jsonld["currency"], jsonld["currency_source"]) == ("GBP", "jsonld")


async def test_number_format_eu_and_us_are_applied(client, ids) -> None:
    w = await _create(client, ids["wl"], url="https://shop.example.com/b")
    await client.put(f"/api/price-watches/{w['id']}", json={"number_format": "eu"})
    assert Decimal((await _read(client, w["id"], price_text="1.234"))["price"]) == 1234
    await client.put(f"/api/price-watches/{w['id']}", json={"number_format": "us"})
    assert Decimal((await _read(client, w["id"], price_text="1,234.56"))["price"]) == Decimal("1234.56")


async def test_analysis_does_not_mix_currencies(client, ids) -> None:
    w = await _create(client, ids["wl"])
    await _read(client, w["id"], price_text="US$ 30")
    await _read(client, w["id"], price_text="AR$ 45.000")
    await _read(client, w["id"], price_text="AR$ 40.000")
    analysis = (await client.get(f"/api/price-watches/{w['id']}/analysis")).json()
    assert analysis["currency"] == "ARS"
    assert analysis["excluded_other_currency"] == 1 and analysis["points"] == 2


async def test_preview_parses_without_storing(client, ids) -> None:
    r = await client.post(
        "/api/price-watches/preview",
        json={"price_text": "1.299,90 €", "stock_text": "text=Quedan 2", "number_format": "eu"},
    )
    body = r.json()
    assert body["price"] == 1299.9 and body["currency"] == "EUR"
    assert body["currency_source"] == "symbol"
    assert body["stock"]["status"] == "low" and body["stock"]["quantity"] == 2
    forced = await client.post(
        "/api/price-watches/preview", json={"price_text": "10", "currency_override": "brl"}
    )
    assert forced.json()["currency"] == "BRL"
    assert forced.json()["currency_source"] == "override"


# ------------------------------ stock ------------------------------


async def test_observation_stores_status_quantity_and_reason(client, ids) -> None:
    w = await _create(client, ids["wl"])
    obs = await _read(client, w["id"], price_text="$ 10", stock_text="ld=In stock | text=Only 2 left")
    assert obs["stock_status"] == "low" and obs["stock_quantity"] == 2
    assert obs["stock_source"] == "text" and obs["stock_reason"] == "only 2 left"
    watch = (await client.get("/api/price-watches")).json()[0]
    assert watch["last_stock_status"] == "low" and watch["last_stock_quantity"] == 2
    assert watch["last_stock_reason"] == "only 2 left"


async def test_stock_is_recorded_even_when_price_is_missing(client, ids) -> None:
    w = await _create(client, ids["wl"])
    obs = await _read(client, w["id"], ok=False, error="selector de precio no encontrado",
                      stock_text="text=Sold out")
    assert obs["ok"] is False and obs["stock_status"] == "out_of_stock"
    watch = (await client.get("/api/price-watches")).json()[0]
    assert watch["last_stock_status"] == "out_of_stock" and watch["last_status"] == "error"


async def test_unknown_stock_keeps_last_known_status(client, ids) -> None:
    w = await _create(client, ids["wl"])
    await _read(client, w["id"], price_text="$ 10", stock_text="text=Sold out")
    await _read(client, w["id"], price_text="$ 10")
    watch = (await client.get("/api/price-watches")).json()[0]
    assert watch["last_stock_status"] == "out_of_stock"


async def test_custom_stock_pattern_is_used(client, ids) -> None:
    w = await _create(client, ids["wl"])
    pattern = {"regex": r"Restan (?P<qty>\d+) pzs", "group": "qty"}
    await client.put(
        f"/api/price-watches/{w['id']}",
        json={"selectors": {"price": {"css": ".p"}, "stock_pattern": pattern}},
    )
    obs = await _read(client, w["id"], price_text="$ 10", stock_text="text=Restan 4 pzs")
    assert (obs["stock_status"], obs["stock_quantity"], obs["stock_source"]) == ("low", 4, "custom")


async def test_stock_alerts_last_one_and_back_in_stock(client, ids) -> None:
    w = await _create(client, ids["wl"])
    await _read(client, w["id"], price_text="$ 10", stock_text="text=Sold out")
    assert (await client.get("/api/notifications")).json()["items"] == []
    await _read(client, w["id"], price_text="$ 10", stock_text="text=In stock")
    items = (await client.get("/api/notifications")).json()["items"]
    assert [i["kind"] for i in items] == ["stock_back"]
    assert items[0]["watch_id"] == w["id"] and items[0]["item_title"] == "Zelda II"
    await _read(client, w["id"], price_text="$ 10", stock_text="text=Last one!")
    items = (await client.get("/api/notifications")).json()["items"]
    assert [i["kind"] for i in items] == ["stock_last_one"]


async def test_daily_entry_carries_stock_and_currency(client, ids) -> None:
    w = await _create(client, ids["wl"])
    await _read(client, w["id"], price_text="US$ 10", stock_text="text=Only 3 left")
    rows = (await client.get(f"/api/price-watches/{w['id']}/daily")).json()
    assert rows[-1]["stock_status"] == "low" and rows[-1]["stock_quantity"] == 3
    assert rows[-1]["currency"] == "USD"


async def test_extension_can_update_watch_and_preview(client, ids) -> None:
    w = await _create(client, ids["wl"])
    sel = {"price": {"css": ".x", "xpath": "", "sample": "", "attr": None}}
    r = await client.put(f"/api/extension/watches/{w['id']}", json={"selectors": sel})
    assert r.status_code == 200 and r.json()["config_version"] == 2
    p = await client.post("/api/extension/preview", json={"price_text": "US$ 5", "stock_text": "last one"})
    assert p.json()["currency"] == "USD" and p.json()["stock"]["status"] == "last_one"
