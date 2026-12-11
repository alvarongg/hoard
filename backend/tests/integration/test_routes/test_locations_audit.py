"""Location tree, QR labels, landing resolution and inventory audits."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.dependencies import get_db
from api.models.base import Base
from api.services.catalog_import_service import CatalogImportService
from api.services.catalog_search_service import invalidate_cache
from api.services.qr_service import qr_png, qr_svg
from core.config import Settings, get_settings
from core.reference_data import ensure_reference_data
from main import app
from tests.catalog_v2 import envelope

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)


async def _override_db() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as s:
        yield s


@pytest.fixture()
async def client(tmp_path: Path) -> AsyncGenerator[AsyncClient, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    invalidate_cache()
    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_settings] = lambda: Settings(
        UPLOAD_DIR=str(tmp_path / "up"), PUBLIC_BASE_URL="http://hoard.lan:8085"
    )
    async with _Session() as s:
        await CatalogImportService(s).execute(envelope(), is_official=True)
        await ensure_reference_data(s)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.pop(get_db, None)
    app.dependency_overrides.pop(get_settings, None)
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


async def _loc(client: AsyncClient, name: str, parent: str | None = None, **extra) -> dict:
    r = await client.post("/api/locations", json={"name": name, "parent_id": parent, **extra})
    assert r.status_code == 201, r.text
    return r.json()


async def _items(client: AsyncClient, n: int = 3) -> list[str]:
    cid = (
        await client.post(
            "/api/collections", json={"name": "C", "collection_type": "multi_category"}
        )
    ).json()["id"]
    catalog = (await client.get("/api/catalog-search/items", params={"q": ""})).json()["items"]
    ids = []
    for i in range(n):
        r = await client.post(
            f"/api/collections/{cid}/items",
            json={"catalog_item_id": catalog[i % len(catalog)]["id"], "condition": "good"},
        )
        assert r.status_code == 201, r.text
        ids.append(r.json()["id"])
    return ids


# --- tree ------------------------------------------------------------------


async def test_tree_nests_arbitrary_depth_and_counts_items(client: AsyncClient) -> None:
    house = await _loc(client, "Casa", kind="house")
    room = await _loc(client, "Sala", house["id"], kind="room")
    shelf = await _loc(client, "Estante", room["id"], kind="furniture")
    box = await _loc(client, "Caja 1", shelf["id"], kind="box")
    deep = await _loc(client, "Sobre", box["id"])
    ids = await _items(client, 3)
    await client.post("/api/locations/move-items", json={"item_ids": ids[:2], "location_id": box["id"]})
    await client.post("/api/locations/move-items", json={"item_ids": ids[2:], "location_id": deep["id"]})

    tree = (await client.get("/api/locations")).json()
    assert len(tree) == 1 and tree[0]["total_item_count"] == 3 and tree[0]["item_count"] == 0
    node = tree[0]
    for name in ("Sala", "Estante", "Caja 1"):
        node = node["children"][0]
        assert node["name"] == name
    assert node["item_count"] == 2 and node["total_item_count"] == 3


async def test_detail_returns_breadcrumbs(client: AsyncClient) -> None:
    a = await _loc(client, "Casa")
    b = await _loc(client, "Sala", a["id"])
    c = await _loc(client, "Caja", b["id"])
    detail = (await client.get(f"/api/locations/{c['id']}")).json()
    assert [x["name"] for x in detail["breadcrumbs"]] == ["Casa", "Sala", "Caja"]


async def test_create_with_unknown_parent_returns_404(client: AsyncClient) -> None:
    r = await client.post(
        "/api/locations", json={"name": "X", "parent_id": "00000000-0000-0000-0000-0000000000aa"}
    )
    assert r.status_code == 404


async def test_move_location_into_own_descendant_is_rejected(client: AsyncClient) -> None:
    a = await _loc(client, "A")
    b = await _loc(client, "B", a["id"])
    r = await client.put(f"/api/locations/{a['id']}", json={"parent_id": b["id"]})
    assert r.status_code == 422
    r = await client.put(f"/api/locations/{a['id']}", json={"parent_id": a["id"]})
    assert r.status_code == 422


async def test_update_reparents_and_renames(client: AsyncClient) -> None:
    a = await _loc(client, "A")
    b = await _loc(client, "B")
    r = await client.put(f"/api/locations/{b['id']}", json={"name": "B2", "parent_id": a["id"]})
    assert r.status_code == 200 and r.json()["parent_id"] == a["id"]
    r = await client.put(f"/api/locations/{b['id']}", json={"parent_id": None})
    assert r.json()["parent_id"] is None


async def test_delete_moves_children_and_items_to_parent(client: AsyncClient) -> None:
    a = await _loc(client, "A")
    b = await _loc(client, "B", a["id"])
    c = await _loc(client, "C", b["id"])
    (item,) = await _items(client, 1)
    await client.post("/api/locations/move-items", json={"item_ids": [item], "location_id": b["id"]})
    assert (await client.delete(f"/api/locations/{b['id']}")).status_code == 204
    assert (await client.get(f"/api/locations/{c['id']}")).json()["parent_id"] == a["id"]
    items = (await client.get(f"/api/locations/{a['id']}/items", params={"include_descendants": False})).json()
    assert [i["id"] for i in items] == [item]


async def test_items_view_honours_include_descendants(client: AsyncClient) -> None:
    a = await _loc(client, "A")
    b = await _loc(client, "B", a["id"])
    i1, i2, _ = await _items(client, 3)
    await client.post("/api/locations/move-items", json={"item_ids": [i1], "location_id": a["id"]})
    await client.post("/api/locations/move-items", json={"item_ids": [i2], "location_id": b["id"]})
    deep = (await client.get(f"/api/locations/{a['id']}/items")).json()
    flat = (await client.get(f"/api/locations/{a['id']}/items", params={"include_descendants": False})).json()
    assert {i["id"] for i in deep} == {i1, i2} and [i["id"] for i in flat] == [i1]
    assert {i["id"]: i["location_path"] for i in deep}[i2] == "A > B"


async def test_batch_move_unknown_item_or_location_returns_404(client: AsyncClient) -> None:
    a = await _loc(client, "A")
    bad = "00000000-0000-0000-0000-0000000000bb"
    r = await client.post("/api/locations/move-items", json={"item_ids": [bad], "location_id": a["id"]})
    assert r.status_code == 404
    (item,) = await _items(client, 1)
    r = await client.post("/api/locations/move-items", json={"item_ids": [item], "location_id": bad})
    assert r.status_code == 404


async def test_batch_move_null_unassigns(client: AsyncClient) -> None:
    a = await _loc(client, "A")
    (item,) = await _items(client, 1)
    await client.post("/api/locations/move-items", json={"item_ids": [item], "location_id": a["id"]})
    r = await client.post("/api/locations/move-items", json={"item_ids": [item], "location_id": None})
    assert r.json() == {"moved": 1}
    assert (await client.get(f"/api/items/{item}")).json()["location_id"] is None


async def test_item_update_sets_location_and_validates(client: AsyncClient) -> None:
    a = await _loc(client, "A")
    (item,) = await _items(client, 1)
    r = await client.put(f"/api/items/{item}", json={"location_id": a["id"]})
    assert r.status_code == 200 and r.json()["location_id"] == a["id"]
    r = await client.put(f"/api/items/{item}", json={"location_id": "00000000-0000-0000-0000-0000000000cc"})
    assert r.status_code == 404


# --- QR --------------------------------------------------------------------


def test_qr_generators_are_local_and_valid() -> None:
    assert qr_svg("http://x/i/1").lstrip().startswith("<?xml") or "<svg" in qr_svg("http://x/i/1")
    assert qr_png("http://x/i/1")[:8] == b"\x89PNG\r\n\x1a\n"


async def test_qr_download_png_and_svg(client: AsyncClient) -> None:
    a = await _loc(client, "Caja")
    png = await client.get(f"/api/qr/location/{a['id']}.png")
    assert png.status_code == 200 and png.headers["content-type"] == "image/png"
    assert png.content[:4] == b"\x89PNG"
    svg = await client.get(f"/api/qr/location/{a['id']}.svg")
    assert svg.headers["content-type"] == "image/svg+xml" and b"<svg" in svg.content
    assert (await client.get(f"/api/qr/location/{a['id']}.gif")).status_code == 422
    assert (await client.get("/api/qr/box/x.png")).status_code == 422
    missing = "00000000-0000-0000-0000-0000000000dd"
    assert (await client.get(f"/api/qr/item/{missing}.png")).status_code == 404


async def test_labels_use_public_base_url_and_include_svg(client: AsyncClient) -> None:
    a = await _loc(client, "Casa")
    b = await _loc(client, "Caja", a["id"])
    (item,) = await _items(client, 1)
    await client.post("/api/locations/move-items", json={"item_ids": [item], "location_id": b["id"]})
    r = await client.post(
        "/api/qr/labels",
        json={"labels": [{"kind": "location", "id": b["id"]}, {"kind": "item", "id": item}]},
    )
    assert r.status_code == 200
    loc, itm = r.json()
    assert loc["url"] == f"http://hoard.lan:8085/l/{b['id']}" and loc["subtitle"] == "Casa"
    assert itm["url"] == f"http://hoard.lan:8085/i/{item}" and itm["subtitle"] == "Casa > Caja"
    assert "<svg" in loc["svg"] and itm["title"]


async def test_labels_fall_back_to_request_origin(client: AsyncClient) -> None:
    app.dependency_overrides[get_settings] = lambda: Settings(PUBLIC_BASE_URL="")
    a = await _loc(client, "Casa")
    r = await client.post("/api/qr/labels", json={"labels": [{"kind": "location", "id": a["id"]}]})
    assert r.json()[0]["url"] == f"http://test/l/{a['id']}"


async def test_resolve_returns_route_for_location_and_item(client: AsyncClient) -> None:
    a = await _loc(client, "Casa")
    (item,) = await _items(client, 1)
    loc = (await client.get(f"/api/resolve/location/{a['id']}")).json()
    assert loc["path"] == f"/locations/{a['id']}"
    itm = (await client.get(f"/api/resolve/item/{item}")).json()
    assert itm["path"].endswith(f"/items/{item}") and itm["path"].startswith("/collections/")
    missing = "00000000-0000-0000-0000-0000000000ee"
    assert (await client.get(f"/api/resolve/item/{missing}")).status_code == 404


# --- audits ----------------------------------------------------------------


async def _audit_setup(client: AsyncClient):
    room = await _loc(client, "Sala")
    box = await _loc(client, "Caja", room["id"])
    other = await _loc(client, "Garage")
    i1, i2, i3 = await _items(client, 3)
    await client.post("/api/locations/move-items", json={"item_ids": [i1, i2], "location_id": room["id"]})
    await client.post("/api/locations/move-items", json={"item_ids": [i3], "location_id": other["id"]})
    return room, box, other, i1, i2, i3


async def test_audit_flow_found_missing_surplus_and_apply(client: AsyncClient) -> None:
    room, _box, other, i1, i2, i3 = await _audit_setup(client)
    audit = (await client.post("/api/audits", json={"location_id": room["id"]})).json()
    assert audit["summary"]["expected"] == 2 and audit["summary"]["pending"] == 2

    r = await client.post(f"/api/audits/{audit['id']}/mark", json={"item_id": i1})
    assert r.json()["summary"]["found"] == 1
    # i3 lives in another location: scanning it here makes it a surplus
    r = await client.post(f"/api/audits/{audit['id']}/scan", json={"code": f"http://x/i/{i3}"})
    body = r.json()
    assert body["summary"]["surplus"] == 1
    surplus = next(e for e in body["entries"] if e["status"] == "surplus")
    assert surplus["item_id"] == i3 and surplus["previous_location_path"] == "Garage"

    closed = (await client.post(f"/api/audits/{audit['id']}/close")).json()
    assert closed["status"] == "closed"
    assert closed["summary"] == {"expected": 2, "found": 1, "missing": 1, "surplus": 1, "pending": 0}

    applied = (
        await client.post(f"/api/audits/{audit['id']}/apply", json={"unassign_missing": True})
    ).json()
    assert applied == {"moved_surplus": 1, "unassigned_missing": 1}
    assert (await client.get(f"/api/items/{i3}")).json()["location_id"] == room["id"]
    assert (await client.get(f"/api/items/{i2}")).json()["location_id"] is None
    assert (await client.get(f"/api/items/{i1}")).json()["location_id"] == room["id"]
    again = await client.post(f"/api/audits/{audit['id']}/apply")
    assert again.status_code == 422


async def test_audit_scope_excludes_descendants_when_requested(client: AsyncClient) -> None:
    room, box, _other, i1, _i2, _i3 = await _audit_setup(client)
    await client.post("/api/locations/move-items", json={"item_ids": [i1], "location_id": box["id"]})
    deep = (await client.post("/api/audits", json={"location_id": room["id"]})).json()
    flat = (
        await client.post(
            "/api/audits", json={"location_id": room["id"], "include_descendants": False}
        )
    ).json()
    assert deep["summary"]["expected"] == 2 and flat["summary"]["expected"] == 1


async def test_audit_scan_accepts_bare_item_id_and_rejects_garbage(client: AsyncClient) -> None:
    room, _b, _o, i1, _i2, _i3 = await _audit_setup(client)
    audit = (await client.post("/api/audits", json={"location_id": room["id"]})).json()
    r = await client.post(f"/api/audits/{audit['id']}/scan", json={"code": i1.upper()})
    assert r.status_code == 200 and r.json()["summary"]["found"] == 1
    assert (await client.post(f"/api/audits/{audit['id']}/scan", json={"code": "hola"})).status_code == 422
    loc_code = f"http://x/l/{room['id']}"
    assert (await client.post(f"/api/audits/{audit['id']}/scan", json={"code": loc_code})).status_code == 422


async def test_audit_cannot_change_after_close_or_apply_before_close(client: AsyncClient) -> None:
    room, _b, _o, i1, _i2, _i3 = await _audit_setup(client)
    audit = (await client.post("/api/audits", json={"location_id": room["id"]})).json()
    assert (await client.post(f"/api/audits/{audit['id']}/apply")).status_code == 422
    await client.post(f"/api/audits/{audit['id']}/close")
    assert (
        await client.post(f"/api/audits/{audit['id']}/mark", json={"item_id": i1})
    ).status_code == 422
    assert (await client.post(f"/api/audits/{audit['id']}/close")).status_code == 422


async def test_audit_mark_missing_pending_and_unknown(client: AsyncClient) -> None:
    room, _b, _o, i1, _i2, _i3 = await _audit_setup(client)
    audit = (await client.post("/api/audits", json={"location_id": room["id"]})).json()
    r = await client.post(f"/api/audits/{audit['id']}/mark", json={"item_id": i1, "status": "missing"})
    assert r.json()["summary"]["missing"] == 1
    r = await client.post(f"/api/audits/{audit['id']}/mark", json={"item_id": i1, "status": "pending"})
    assert r.json()["summary"]["pending"] == 2
    bad = "00000000-0000-0000-0000-0000000000ff"
    assert (await client.post(f"/api/audits/{audit['id']}/mark", json={"item_id": bad})).status_code == 404
    _r, _bx, _ot, _a, _b2, i3 = room, _b, _o, i1, _i2, _i3
    r = await client.post(f"/api/audits/{audit['id']}/mark", json={"item_id": i3, "status": "missing"})
    assert r.status_code == 422


async def test_audit_apply_without_unassign_keeps_missing_location(client: AsyncClient) -> None:
    room, _b, _o, _i1, i2, _i3 = await _audit_setup(client)
    audit = (await client.post("/api/audits", json={"location_id": room["id"]})).json()
    await client.post(f"/api/audits/{audit['id']}/close")
    r = await client.post(f"/api/audits/{audit['id']}/apply")
    assert r.json() == {"moved_surplus": 0, "unassigned_missing": 0}
    assert (await client.get(f"/api/items/{i2}")).json()["location_id"] == room["id"]


async def test_audit_list_get_and_delete(client: AsyncClient) -> None:
    room, *_ = await _audit_setup(client)
    audit = (await client.post("/api/audits", json={"location_id": room["id"]})).json()
    listing = (await client.get("/api/audits", params={"location_id": room["id"]})).json()
    assert [a["id"] for a in listing] == [audit["id"]] and listing[0]["location_path"] == "Sala"
    assert (await client.delete(f"/api/audits/{audit['id']}")).status_code == 204
    assert (await client.get(f"/api/audits/{audit['id']}")).status_code == 404
    assert (await client.post("/api/audits", json={"location_id": "00000000-0000-0000-0000-0000000000ab"})).status_code == 404


async def test_unassigned_items_lists_only_items_without_location(client: AsyncClient) -> None:
    a = await _loc(client, "A")
    i1, i2, _ = await _items(client, 3)
    await client.post("/api/locations/move-items", json={"item_ids": [i1], "location_id": a["id"]})
    rows = (await client.get("/api/locations/unassigned/items")).json()
    assert {r["id"] for r in rows} == {i2, _}
    assert all(r["location_id"] is None for r in rows)
    none = (await client.get("/api/locations/unassigned/items", params={"q": "zzzzqqq"})).json()
    assert none == []


# --- assignable items (picker) ---------------------------------------------


async def test_assignable_items_show_current_location_and_collection_name(
    client: AsyncClient,
) -> None:
    a = await _loc(client, "Casa")
    b = await _loc(client, "Caja 2", a["id"])
    i1, i2, i3 = await _items(client, 3)
    await client.post("/api/locations/move-items", json={"item_ids": [i1], "location_id": b["id"]})
    rows = (await client.get("/api/locations/assignable/items")).json()
    by_id = {r["id"]: r for r in rows}
    assert set(by_id) == {i1, i2, i3}
    assert by_id[i1]["location_path"] == "Casa > Caja 2"
    assert by_id[i2]["location_path"] is None
    assert by_id[i1]["collection_name"] == "C"


async def test_assignable_items_exclude_target_location_and_filter(client: AsyncClient) -> None:
    a = await _loc(client, "A")
    i1, i2, _ = await _items(client, 3)
    await client.post("/api/locations/move-items", json={"item_ids": [i1], "location_id": a["id"]})
    rows = (
        await client.get("/api/locations/assignable/items", params={"exclude_location_id": a["id"]})
    ).json()
    assert i1 not in {r["id"] for r in rows} and i2 in {r["id"] for r in rows}
    none = (await client.get("/api/locations/assignable/items", params={"q": "zzzz-no"})).json()
    assert none == []
    other = (
        await client.get(
            "/api/locations/assignable/items",
            params={"collection_id": "00000000-0000-0000-0000-0000000000aa"},
        )
    ).json()
    assert other == []


async def test_location_counts_stay_consistent_after_unassign(
    client: AsyncClient,
) -> None:
    a = await _loc(client, "A")
    i1, i2 = (await _items(client, 2))[:2]
    await client.post(
        "/api/locations/move-items", json={"item_ids": [i1, i2], "location_id": a["id"]}
    )
    assert (await client.get(f"/api/locations/{a['id']}")).json()["item_count"] == 2
    await client.post("/api/locations/move-items", json={"item_ids": [i1], "location_id": None})
    detail = (await client.get(f"/api/locations/{a['id']}")).json()
    tree = (await client.get("/api/locations")).json()
    assert detail["item_count"] == 1 == tree[0]["item_count"] == tree[0]["total_item_count"]


# --- one source of truth for "where is it" ---------------------------------


async def _shelf(client: AsyncClient, collection_id: str) -> dict:
    r = await client.get(f"/api/collections/{collection_id}/shelf", params={"group_by": "location"})
    assert r.status_code == 200, r.text
    return r.json()


async def test_shelf_groups_by_location_tree_path_not_legacy_text(client: AsyncClient) -> None:
    house = await _loc(client, "Casa")
    box = await _loc(client, "Caja tupper 1", house["id"], kind="box")
    ids = await _items(client, 2)
    await client.post("/api/locations/move-items", json={"item_ids": ids[:1], "location_id": box["id"]})
    cid = (await client.get("/api/collections")).json()[0]["id"]

    shelf = await _shelf(client, cid)

    labels = {g["label"]: g["count"] for g in shelf["groups"]}
    assert labels == {"": 1, "Casa > Caja tupper 1": 1}
    by_id = {i["id"]: i for i in shelf["items"]}
    assert by_id[ids[0]]["group"] == "Casa > Caja tupper 1"
    assert by_id[ids[0]]["location"] == "Casa > Caja tupper 1"
    assert by_id[ids[1]]["group"] == ""


async def test_shelf_falls_back_to_legacy_storage_text_without_location_id(
    client: AsyncClient,
) -> None:
    ids = await _items(client, 1)
    r = await client.put(f"/api/items/{ids[0]}", json={"storage_location": "Cajón"})
    assert r.status_code == 200, r.text
    cid = (await client.get("/api/collections")).json()[0]["id"]

    shelf = await _shelf(client, cid)

    assert [g["label"] for g in shelf["groups"]] == ["Cajón"]


async def test_shelf_and_unassigned_list_agree_on_unplaced_items(client: AsyncClient) -> None:
    box = await _loc(client, "Caja tupper 1")
    ids = await _items(client, 3)
    await client.post("/api/locations/move-items", json={"item_ids": ids[:1], "location_id": box["id"]})
    cid = (await client.get("/api/collections")).json()[0]["id"]

    unassigned = {i["id"] for i in (await client.get("/api/locations/unassigned/items")).json()}
    shelf_unassigned = {
        i["id"] for i in (await _shelf(client, cid))["items"] if i["group"] == ""
    }

    assert unassigned == shelf_unassigned == set(ids[1:])


async def test_create_location_with_legacy_kind_text_stores_stable_key(client: AsyncClient) -> None:
    created = await _loc(client, "Sala", kind="habitación")
    assert created["kind"] == "room"
    custom = await _loc(client, "Rack", kind="bodega")
    assert custom["kind"] == "bodega"
