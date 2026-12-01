# ruff: noqa: F811  (the imported pytest fixture is used as a test argument)
"""Manual PriceCharting URL per catalog / wishlist / collection item."""

from __future__ import annotations

import socket
from unittest.mock import patch

from httpx import AsyncClient

from tests.integration.test_routes.test_r1_app import (  # noqa: F401  (fixture + helpers)
    PC_URL,
    _collection,
    _item,
    _watches,
    _wish,
    client,
)

FIXED = "https://www.pricecharting.com/game/gameboy/tetris-fixed"
OTHER = "https://www.pricecharting.com/game/gameboy/tetris-other"


async def _put(client: AsyncClient, path: str, url: str | None):
    return await client.put(path, json={"url": url})


async def test_catalog_override_sets_origin_and_resets(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    base = f"/api/catalog-items/{item['id']}"
    state = (await client.get(f"{base}/pricecharting")).json()
    assert (state["url"], state["origin"]) == (PC_URL, "catalog")
    state = (await _put(client, f"{base}/pricecharting-url", FIXED)).json()
    assert (state["url"], state["origin"], state["own_url"]) == (FIXED, "catalog_manual", FIXED)
    assert state["catalog_url"] == FIXED
    state = (await _put(client, f"{base}/pricecharting-url", "")).json()
    assert (state["url"], state["origin"]) == (PC_URL, "catalog")


async def test_invalid_url_is_rejected_with_422(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    r = await _put(client, f"/api/catalog-items/{item['id']}/pricecharting-url",
                   "https://evil.com/game/x/y")
    assert r.status_code == 422


async def test_unknown_item_returns_404(client: AsyncClient) -> None:
    r = await _put(client, "/api/wishlist/00000000-0000-0000-0000-000000000000/"
                   "pricecharting-url", FIXED)
    assert r.status_code == 404


async def test_precedence_wishlist_over_catalog_and_watch_follows(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    wl = await _wish(client, await _collection(client), item["id"])
    await _put(client, f"/api/catalog-items/{item['id']}/pricecharting-url", FIXED)
    assert (await _watches(client, wl["id"]))[0]["url"] == FIXED
    state = (await _put(client, f"/api/wishlist/{wl['id']}/pricecharting-url", OTHER)).json()
    assert (state["url"], state["origin"]) == (OTHER, "wishlist")
    watch = (await _watches(client, wl["id"]))[0]
    assert watch["url"] == OTHER
    # reset the wishlist level: falls back to the catalog override
    state = (await _put(client, f"/api/wishlist/{wl['id']}/pricecharting-url", None)).json()
    assert (state["url"], state["origin"]) == (FIXED, "catalog_manual")
    assert (await _watches(client, wl["id"]))[0]["url"] == FIXED


async def test_collection_item_override_wins(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    cid = await _collection(client)
    r = await client.post(
        f"/api/collections/{cid}/items",
        json={"catalog_item_id": item["id"], "condition": "good"},
    )
    assert r.status_code == 201, r.text
    ci = r.json()["id"]
    await _put(client, f"/api/catalog-items/{item['id']}/pricecharting-url", FIXED)
    state = (await _put(client, f"/api/collection-items/{ci}/pricecharting-url", OTHER)).json()
    assert (state["url"], state["origin"], state["catalog_url"]) == (OTHER, "collection", FIXED)
    state = (await client.get(f"/api/collection-items/{ci}/pricecharting")).json()
    assert state["own_url"] == OTHER


async def test_url_change_cuts_previous_readings(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    wl = await _wish(client, await _collection(client), item["id"])
    watch = (await _watches(client, wl["id"]))[0]
    await client.post(
        f"/api/extension/watches/{watch['id']}/observations",
        json={"ok": True, "name_text": "Old product", "extra_texts": {"cib": "$30.00"}},
    )
    gp = (await client.get(f"/api/catalog-items/{item['id']}/global-price")).json()
    assert gp["state"] == "ok" and gp["latest"]["prices"]["cib"] == 30.0
    await _put(client, f"/api/wishlist/{wl['id']}/pricecharting-url", FIXED)
    gp = (await client.get(f"/api/catalog-items/{item['id']}/global-price")).json()
    assert gp["state"] == "pending" and gp["latest"] is None
    assert gp["url_changed_at"] is not None
    # a fresh reading of the corrected page is shown, with the page name to confirm
    await client.post(
        f"/api/extension/watches/{watch['id']}/observations",
        json={"ok": True, "name_text": "Tetris (fixed)", "extra_texts": {"cib": "$50.00"},
              "resolved_url": OTHER},
    )
    gp = (await client.get(f"/api/catalog-items/{item['id']}/global-price")).json()
    assert gp["latest"]["prices"]["cib"] == 50.0 and gp["page_name"] == "Tetris (fixed)"
    # the manual URL is not replaced by the resolved URL of a reading
    state = (await client.get(f"/api/wishlist/{wl['id']}/pricecharting")).json()
    assert state["url"] == FIXED
    assert (await _watches(client, wl["id"]))[0]["url"] == FIXED


async def test_setting_a_url_never_touches_the_network(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    wl = await _wish(client, await _collection(client), item["id"])
    with patch.object(socket.socket, "connect", side_effect=AssertionError("network used")):
        r = await _put(client, f"/api/wishlist/{wl['id']}/pricecharting-url", FIXED)
    assert r.status_code == 200


async def test_page_name_that_does_not_match_the_item_is_flagged(client: AsyncClient) -> None:
    item = await _item(client, region="NA")
    wl = await _wish(client, await _collection(client), item["id"])
    watch = (await _watches(client, wl["id"]))[0]
    await client.post(
        f"/api/extension/watches/{watch['id']}/observations",
        json={"ok": True, "name_text": "Super Mario Bros 3", "extra_texts": {"cib": "$9.00"}},
    )
    gp = (await client.get(f"/api/catalog-items/{item['id']}/global-price")).json()
    assert gp["name_mismatch"] is True
    state = (await client.get(f"/api/wishlist/{wl['id']}/pricecharting")).json()
    assert state["name_mismatch"] is True and state["page_name"] == "Super Mario Bros 3"
    await client.post(
        f"/api/extension/watches/{watch['id']}/observations",
        json={"ok": True, "name_text": "Tetris\nGameBoy", "extra_texts": {"cib": "$9.00"}},
    )
    gp = (await client.get(f"/api/catalog-items/{item['id']}/global-price")).json()
    assert gp["name_mismatch"] is False
