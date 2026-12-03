"""Lowest sighted price (and PriceCharting-only reference) on wishlist items."""

# ruff: noqa: F811
from __future__ import annotations

from datetime import date
from decimal import Decimal

from api.models.price_history import CatalogPriceHistory
from api.models.wishlist import WishlistItem
from tests.integration.test_routes.test_price_watches import (  # noqa: F401  (fixtures)
    _create,
    _Session,
    client,
    ids,
)

WISHLIST = "/api/wishlist"
STORE_A = "https://tienda-a.example/x"
STORE_B = "https://tienda-b.example/x"


async def _read(client, watch_id, text, **extra):
    r = await client.post(
        f"/api/extension/watches/{watch_id}/observations", json={"price_text": text, **extra}
    )
    assert r.status_code == 201, r.text


async def _reference(wl: str, key: str, price: str) -> None:
    async with _Session() as s:
        item_id = (await s.get(WishlistItem, wl)).catalog_item_id
        s.add(CatalogPriceHistory(
            catalog_item_id=item_id, condition=key, is_complete=key != "loose",
            price=Decimal(price), currency="USD", source="PriceCharting",
            source_url="https://www.pricecharting.com/game/x", price_date=date.today(),
        ))
        await s.commit()


async def _item(client, wl: str) -> dict:
    listed = (await client.get(WISHLIST)).json()
    detail = (await client.get(f"{WISHLIST}/{wl}")).json()
    from_list = next(i for i in listed if i["id"] == wl)
    assert from_list["lowest_sighting"] == detail["lowest_sighting"]
    assert from_list["pricecharting_reference"] == detail["pricecharting_reference"]
    return detail


async def test_item_without_watches_has_no_sighting_nor_reference(client, ids) -> None:
    item = await _item(client, ids["wl"])
    assert item["lowest_sighting"] is None and item["pricecharting_reference"] is None


async def test_lowest_sighting_picks_cheapest_shop_in_usd(client, ids) -> None:
    a = await _create(client, ids["wl"], STORE_A)
    b = await _create(client, ids["wl"], STORE_B)
    await _read(client, a["id"], "US$ 50.00")
    await _read(client, b["id"], "US$ 42.00", stock_text="Disponible")
    await client.put(f"/api/price-watches/{b['id']}",
                     json={"item_condition": "used", "item_completeness": "loose", "label": "B"})
    low = (await _item(client, ids["wl"]))["lowest_sighting"]
    assert low["price"] == 42.0 and low["price_usd"] == 42.0 and low["watch_id"] == b["id"]
    assert low["condition"] == "used" and low["completeness"] == "loose"
    assert low["store"] == "B" and low["domain"] == "tienda-b.example" and low["read_at"]


async def test_out_of_stock_is_skipped_unless_all_are(client, ids) -> None:
    a = await _create(client, ids["wl"], STORE_A)
    b = await _create(client, ids["wl"], STORE_B)
    await _read(client, a["id"], "US$ 50.00", stock_text="Disponible")
    await _read(client, b["id"], "US$ 30.00", stock_text="Agotado")
    assert (await _item(client, ids["wl"]))["lowest_sighting"]["price"] == 50.0
    await _read(client, a["id"], "US$ 50.00", stock_text="Sin stock")
    low = (await _item(client, ids["wl"]))["lowest_sighting"]
    assert low["price"] == 30.0 and low["stock"] == "out_of_stock"


async def test_pricecharting_watch_is_not_a_sighting_and_gives_reference(client, ids) -> None:
    r = await client.post("/api/extension/watches", json={
        "wishlist_item_id": ids["wl"], "url": "https://www.pricecharting.com/game/x",
        "source": "pricecharting", "selectors": {"price": {"css": ".p"}},
    })
    assert r.status_code == 201, r.text
    await _read(client, r.json()["id"], "US$ 20.00")
    await _reference(ids["wl"], "loose", "20.00")
    await _reference(ids["wl"], "cib", "35.00")
    item = await _item(client, ids["wl"])
    assert item["lowest_sighting"] is None
    ref = item["pricecharting_reference"]
    assert ref["price"] == 35.0 and ref["condition"] == "cib" and ref["currency"] == "USD"


async def test_reference_is_hidden_once_a_shop_sights_the_item(client, ids) -> None:
    await _reference(ids["wl"], "loose", "20.00")
    shop = await _create(client, ids["wl"], STORE_A)
    await _read(client, shop["id"], "US$ 18.00")
    item = await _item(client, ids["wl"])
    assert item["lowest_sighting"]["price"] == 18.0 and item["pricecharting_reference"] is None


async def test_sighting_carries_pricecharting_percentage(client, ids) -> None:
    shop = await _create(client, ids["wl"], STORE_A)
    await _read(client, shop["id"], "US$ 44.00")
    await _reference(ids["wl"], "loose", "50.00")
    await client.put(f"/api/price-watches/{shop['id']}",
                     json={"item_condition": "used", "item_completeness": "loose"})
    cmp = (await _item(client, ids["wl"]))["lowest_sighting"]["comparison"]
    assert cmp["pct"] == -12.0 and cmp["verdict"] == "below"


async def test_foreign_currency_without_rate_keeps_original_price(client, ids) -> None:
    shop = await _create(client, ids["wl"], STORE_A)
    await _read(client, shop["id"], "€ 40,00")
    low = (await _item(client, ids["wl"]))["lowest_sighting"]
    assert low["price"] == 40.0 and low["currency"] == "EUR"
    assert low["price_usd"] is None


async def test_disabled_watch_is_ignored(client, ids) -> None:
    shop = await _create(client, ids["wl"], STORE_A)
    await _read(client, shop["id"], "US$ 18.00")
    await client.put(f"/api/price-watches/{shop['id']}", json={"enabled": False})
    assert (await _item(client, ids["wl"]))["lowest_sighting"] is None


async def test_collection_filtered_list_carries_sighting_and_reference(client, ids) -> None:
    """The collection view lists wishlist items with ?collection_id=: same decorated payload."""
    async with _Session() as s:
        collection_id = (await s.get(WishlistItem, ids["wl"])).collection_id
    watch = await _create(client, ids["wl"], STORE_A)
    await _read(client, watch["id"], "US$ 42.00")
    rows = (await client.get(WISHLIST, params={"collection_id": collection_id})).json()
    row = next(i for i in rows if i["id"] == ids["wl"])
    assert row["lowest_sighting"]["price"] == 42.0
    assert row["pricecharting_reference"] is None


async def test_collection_filtered_list_falls_back_to_pricecharting_reference(client, ids) -> None:
    async with _Session() as s:
        collection_id = (await s.get(WishlistItem, ids["wl"])).collection_id
    await _reference(ids["wl"], "loose", "30.00")
    rows = (await client.get(WISHLIST, params={"collection_id": collection_id})).json()
    row = next(i for i in rows if i["id"] == ids["wl"])
    assert row["lowest_sighting"] is None
    assert row["pricecharting_reference"]["price"] == 30.0
