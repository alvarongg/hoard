"""Duplicate detection, copies of the same edition and their comparison."""

from __future__ import annotations

from httpx import AsyncClient

from api.services.item_copies_service import differing_keys
from tests.integration.test_routes.test_item_parts import (  # noqa: F401
    _add,
    _catalog_item,
    _collection,
    client,
)


def test_differing_keys_detects_condition_and_part_changes() -> None:
    def copy(cond: str, box: tuple[bool, str | None]) -> dict:
        return {
            "condition": cond,
            "parts": [
                {"key": "cartridge", "is_present": True, "condition": "good"},
                {"key": "box", "is_present": box[0], "condition": box[1]},
            ],
        }

    assert differing_keys([copy("good", (True, "good"))]) == []
    same = [copy("good", (True, "good")), copy("good", (True, "good"))]
    assert differing_keys(same) == []
    diff = [copy("good", (True, "good")), copy("mint", (False, None))]
    assert differing_keys(diff) == ["condition", "box"]


async def test_duplicate_check_splits_here_and_elsewhere(client: AsyncClient) -> None:  # noqa: F811
    a = await _collection(client, "A")
    b = await _collection(client, "B")
    item = await _catalog_item(client, "tetris", region="NA")
    clear = await client.get(
        f"/api/collections/{b}/duplicate-check", params={"catalog_item_id": item["id"]}
    )
    assert clear.json()["has_duplicates"] is False
    own = await _add(client, a, item["id"])
    r = (await client.get(
        f"/api/collections/{b}/duplicate-check", params={"catalog_item_id": item["id"]}
    )).json()
    assert r["has_duplicates"] and r["in_collection"] == []
    assert [c["id"] for c in r["elsewhere"]] == [own["id"]]
    assert r["elsewhere"][0]["collection_names"] == ["A"]
    # shared with B: now it is "here"
    await client.post(f"/api/items/{own['id']}/collections/{b}")
    r = (await client.get(
        f"/api/collections/{b}/duplicate-check", params={"catalog_item_id": item["id"]}
    )).json()
    assert [c["id"] for c in r["in_collection"]] == [own["id"]] and r["elsewhere"] == []


async def test_duplicate_check_unknown_ids_return_404(client: AsyncClient) -> None:  # noqa: F811
    a = await _collection(client, "A")
    missing = "00000000-0000-0000-0000-000000000000"
    r = await client.get(
        f"/api/collections/{a}/duplicate-check", params={"catalog_item_id": missing}
    )
    assert r.status_code == 404
    item = await _catalog_item(client, "tetris")
    r = await client.get(
        f"/api/collections/{missing}/duplicate-check", params={"catalog_item_id": item["id"]}
    )
    assert r.status_code == 404


async def test_compare_copies_highlights_differences(client: AsyncClient) -> None:  # noqa: F811
    a = await _collection(client, "A")
    item = await _catalog_item(client, "tetris", region="NA")
    first = await _add(client, a, item["id"])
    second = await _add(client, a, item["id"], condition="mint")
    other = await _catalog_item(client, "pok")
    await _add(client, a, other["id"])

    parts = (await client.get(f"/api/items/{second['id']}/parts")).json()["parts"]
    box = next(p for p in parts if p["role"] == "packaging")["key"]
    put = await client.put(
        f"/api/items/{second['id']}/parts",
        json={"parts": [{"key": box, "is_present": True, "condition": "poor"}]},
    )
    assert put.status_code == 200

    r = (await client.get(f"/api/items/{first['id']}/copies")).json()
    assert r["count"] == 2
    assert {c["id"] for c in r["copies"]} == {first["id"], second["id"]}
    assert [c["index"] for c in r["copies"]] == [1, 2]
    assert "condition" in r["differences"] and box in r["differences"]
    assert {p["key"] for p in r["parts"]} == {p["key"] for p in r["copies"][0]["parts"]}


async def test_compare_single_copy_has_no_differences(client: AsyncClient) -> None:  # noqa: F811
    a = await _collection(client, "A")
    item = await _catalog_item(client, "tetris")
    only = await _add(client, a, item["id"])
    r = (await client.get(f"/api/items/{only['id']}/copies")).json()
    assert r["count"] == 1 and r["differences"] == []
    missing = await client.get("/api/items/00000000-0000-0000-0000-000000000000/copies")
    assert missing.status_code == 404
