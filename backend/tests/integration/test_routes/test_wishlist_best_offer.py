"""Wishlist list exposes the best current offer of the item's price watches."""

# ruff: noqa: F811
from __future__ import annotations

from tests.integration.test_routes.test_price_watches import (  # noqa: F401  (fixtures)
    _create,
    client,
    ids,
)


async def _read(client, watch_id: str, **body) -> None:
    r = await client.post(f"/api/extension/watches/{watch_id}/observations", json=body)
    assert r.status_code == 201, r.text


async def test_list_has_no_offer_without_readings(client, ids) -> None:
    rows = (await client.get("/api/wishlist")).json()
    assert rows[0]["best_offer"] is None and rows[0]["last_read_at"] is None


async def test_list_picks_cheapest_in_stock_offer_in_item_currency(client, ids) -> None:
    dear = await _create(client, ids["wl"], url="https://a.example.com/p")
    cheap = await _create(client, ids["wl"], url="https://b.example.com/p")
    gone = await _create(client, ids["wl"], url="https://c.example.com/p")
    await _read(client, dear["id"], price_text="US$ 40")
    await _read(client, cheap["id"], price_text="US$ 30", stock_text="Última unidad (1)")
    await _read(client, gone["id"], price_text="US$ 10", stock_text="Sin stock")
    row = (await client.get("/api/wishlist")).json()[0]
    offer = row["best_offer"]
    assert offer["domain"] == "b.example.com" and float(offer["price"]) == 30.0
    assert offer["currency"] == "USD" and offer["stock_status"] == "last_one"
    assert row["last_read_at"] is not None
