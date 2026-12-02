"""Ambiguous '$' prices: the currency is always resolved (and visible), never left NULL."""

# ruff: noqa: F811
from __future__ import annotations

import pytest
from httpx import AsyncClient

from tests.integration.test_routes.test_price_watches import (  # noqa: F401  (fixtures)
    _create,
    client,
    ids,
)

STORE = "https://gorakugamestore.mitiendanube.com/producto"  # no domain hint


async def _read(client: AsyncClient, watch_id: str, **body) -> dict:
    r = await client.post(f"/api/extension/watches/{watch_id}/observations", json=body)
    assert r.status_code == 201, r.text
    return r.json()


async def test_ambiguous_dollar_without_hint_is_assumed_and_converted(client, ids) -> None:
    """Regression: '$95.000,00' on a hint-less store left currency/price_usd NULL."""
    w = await _create(client, ids["wl"], url=STORE)
    obs = await _read(client, w["id"], price_text="$95.000,00", stock_text="Última unidad (1)")
    assert float(obs["price"]) == 95000.0
    assert obs["currency"] == "ARS"
    assert obs["currency_source"] == "assumed"
    assert float(obs["price_usd"]) == 95.0  # blue 1000 ARS/USD in the fixture
    daily = (await client.get(f"/api/price-watches/{w['id']}/daily")).json()
    today = [d for d in daily if d["status"] != "no_reading"][-1]
    assert today["currency"] == "ARS" and float(today["price_usd"]) == 95.0
    watch = (await client.get(f"/api/price-watches?wishlist_item_id={ids['wl']}")).json()[0]
    assert watch["last_currency"] == "ARS"
    assert watch["last_currency_source"] == "assumed"


async def test_dollar_setting_wins_and_is_reported_as_setting(client, ids) -> None:
    await client.put("/api/fx/settings", json={"dollar_sign_currency": "MXN"})
    w = await _create(client, ids["wl"], url=STORE)
    obs = await _read(client, w["id"], price_text="$ 1.299,99")
    assert obs["currency"] == "MXN" and obs["currency_source"] == "setting"
    assert obs["price_usd"] is None  # no MXN rate: the native price is still kept


@pytest.mark.parametrize(
    ("text", "currency", "source"),
    [
        ("US$ 59,99", "USD", "symbol"),
        ("AR$ 95.000", "ARS", "symbol"),
        ("R$ 120,00", "BRL", "symbol"),
        ("€ 49,90", "EUR", "symbol"),
        ("$59.99", "USD", "assumed"),  # US format on a non-LatAm store
    ],
)
async def test_unambiguous_symbols_and_us_format(client, ids, text, currency, source) -> None:
    w = await _create(client, ids["wl"], url="https://shop.example.com/p")
    obs = await _read(client, w["id"], price_text=text)
    assert (obs["currency"], obs["currency_source"]) == (currency, source)


async def test_override_beats_symbol_and_recalculates_history(client, ids) -> None:
    w = await _create(client, ids["wl"], url=STORE)
    await _read(client, w["id"], price_text="$95.000,00")
    r = await client.put(f"/api/price-watches/{w['id']}", json={"currency_override": "CLP"})
    assert r.status_code == 200
    rows = (await client.get(f"/api/price-watches/{w['id']}/observations")).json()
    assert rows and rows[0]["currency"] == "CLP" and rows[0]["currency_source"] == "override"
    daily = [
        d for d in (await client.get(f"/api/price-watches/{w['id']}/daily")).json()
        if d["status"] != "no_reading"
    ]
    assert daily[-1]["currency"] == "CLP"


async def test_analysis_reports_reason_when_currency_or_rate_missing(client, ids) -> None:
    w = await _create(client, ids["wl"], url=STORE)
    await _read(client, w["id"], price_text="95000")  # no symbol at all
    a = (await client.get(f"/api/price-watches/{w['id']}/analysis")).json()
    assert a["verdict"] == "insufficient_data" and a["reason"] == "no_currency"
    other = await _create(client, ids["wl"], url="https://b.mitiendanube.com/p")
    await client.put("/api/fx/settings", json={"dollar_sign_currency": "CLP"})
    await _read(client, other["id"], price_text="$1.000")
    await _read(client, other["id"], price_text="$1.100")
    a = (await client.get(f"/api/price-watches/{other['id']}/analysis")).json()
    assert a["reason"] == "no_fx_rate"


async def test_watch_without_last_currency_falls_back_to_latest_reading(client, ids) -> None:
    """Watches read before the fix have last_currency NULL but resolved observations."""
    from sqlalchemy import update

    from api.models.price_watch import PriceWatch
    from tests.integration.test_routes.test_price_watches import _Session

    w = await _create(client, ids["wl"], url=STORE)
    await _read(client, w["id"], price_text="$95.000,00")
    async with _Session() as s:
        await s.execute(update(PriceWatch).where(PriceWatch.id == w["id"]).values(last_currency=None))
        await s.commit()
    watch = (await client.get(f"/api/price-watches?wishlist_item_id={ids['wl']}")).json()[0]
    assert watch["last_currency"] == "ARS" and watch["currency_assumed"] is True
