"""Stage 2/3: parts, authenticity, purchase source, photos, memberships, goals."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.dependencies import get_db
from api.models.base import Base
from api.services.catalog_import_service import CatalogImportService
from api.services.catalog_search_service import invalidate_cache
from api.services.item_parts_service import compute_summary
from core.bootstrap import ensure_schema
from core.config import Settings, get_settings
from core.reference_data import ensure_reference_data
from main import app
from tests.catalog_v2 import envelope, png_bytes, vinyl_envelope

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
    app.dependency_overrides[get_settings] = lambda: Settings(UPLOAD_DIR=str(tmp_path / "up"))
    async with _Session() as s:
        svc = CatalogImportService(s)
        await svc.execute(envelope(), is_official=True)
        await svc.execute(vinyl_envelope(), is_official=True)
        await ensure_reference_data(s)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.pop(get_db, None)
    app.dependency_overrides.pop(get_settings, None)
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


async def _catalog_item(client: AsyncClient, q: str, **params) -> dict:
    r = await client.get("/api/catalog-search/items", params={"q": q, **params})
    return r.json()["items"][0]


async def _collection(client: AsyncClient, name: str) -> str:
    r = await client.post(
        "/api/collections", json={"name": name, "collection_type": "multi_category"}
    )
    assert r.status_code == 201, r.text
    return r.json()["id"]


async def _add(client: AsyncClient, cid: str, catalog_item_id: str, **extra) -> dict:
    body = {"catalog_item_id": catalog_item_id, "condition": "good", **extra}
    r = await client.post(f"/api/collections/{cid}/items", json=body)
    assert r.status_code == 201, r.text
    return r.json()


# ----------------------------------------------------------------------
# Summary per kind (pure)
# ----------------------------------------------------------------------


def _tpl(name: str) -> list[dict]:
    from api.services.component_templates import named_template

    return named_template(name)


def test_summary_cartridge_game() -> None:
    t = _tpl("videogame_cartridge")
    assert compute_summary(t, ["cartridge", "box", "manual"])["code"] == "cib"
    assert compute_summary(t, ["cartridge", "box"])["code"] == "complete_no_manual"
    assert compute_summary(t, ["cartridge"])["code"] == "loose"
    assert compute_summary(t, ["box"])["code"] == "box_only"
    assert compute_summary(t, ["manual"])["code"] == "manual_only"
    assert compute_summary(t, ["cartridge", "manual"])["code"] == "custom"
    assert compute_summary(t, ["cartridge", "box", "manual"], overall_condition="sealed")[
        "code"
    ] == "sealed"
    s = compute_summary(t, ["cartridge", "box"], {"cartridge": "sealed", "box": "sealed"})
    assert s["code"] == "sealed" and s["held"] == ["cartridge", "box"]
    assert "manual" in s["missing"]


def test_summary_disc_console_vinyl_book_use_roles() -> None:
    assert compute_summary(_tpl("videogame_disc"), ["disc", "case", "manual"])["code"] == "cib"
    assert compute_summary(_tpl("videogame_disc"), ["disc"])["code"] == "loose"
    assert compute_summary(_tpl("console"), ["console", "box", "manual"])["code"] == "cib"
    assert compute_summary(_tpl("console"), ["console", "power_supply"])["code"] == "custom"
    # vinyl has no documentation role: primary + packaging is complete
    assert compute_summary(_tpl("music_vinyl"), ["record", "jacket"])["code"] == "cib"
    assert compute_summary(_tpl("music_vinyl"), ["record"])["code"] == "loose"
    assert compute_summary(_tpl("book"), ["book"])["code"] == "loose"
    assert compute_summary(_tpl("book"), ["book", "dust_jacket"])["code"] == "cib"
    assert compute_summary(_tpl("book"), [])["code"] == "custom"


# ----------------------------------------------------------------------
# Simple / advanced add
# ----------------------------------------------------------------------


async def test_simple_add_creates_parts_from_template_defaults(client: AsyncClient) -> None:
    cid = await _collection(client, "Simple")
    tetris = await _catalog_item(client, "tetris", region="NA")
    item = await _add(client, cid, tetris["id"], condition="sealed")
    assert item["authenticity"] == "original" and item["is_authentic"] is True
    assert item["collection_ids"] == [cid]
    parts = (await client.get(f"/api/items/{item['id']}/parts")).json()
    by_key = {p["key"]: p for p in parts["parts"]}
    assert by_key["cartridge"]["is_present"] and by_key["box"]["is_present"]
    assert not by_key["inserts"]["is_present"]  # template default: False
    assert parts["summary"]["code"] == "sealed"  # overall condition sealed


async def test_advanced_parts_edit_and_summary(client: AsyncClient) -> None:
    cid = await _collection(client, "Adv")
    tetris = await _catalog_item(client, "tetris", region="NA")
    item = await _add(
        client, cid, tetris["id"],
        parts=[
            {"key": "cartridge", "is_present": True, "condition": "good"},
            {"key": "box", "is_present": False},
            {"key": "manual", "is_present": False},
        ],
    )
    assert item["parts_summary"]["code"] == "loose"
    r = await client.put(
        f"/api/items/{item['id']}/parts",
        json={"parts": [
            {"key": "box", "is_present": True, "condition": "fair", "condition_notes": "dented"},
            {"key": "manual", "is_present": True, "condition": "good"},
        ]},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["summary"]["code"] == "cib"
    box = next(p for p in body["parts"] if p["key"] == "box")
    assert box["condition"] == "fair" and box["condition_notes"] == "dented"
    got = (await client.get(f"/api/items/{item['id']}")).json()
    assert got["parts_summary"]["code"] == "cib"
    bad = await client.put(
        f"/api/items/{item['id']}/parts", json={"parts": [{"key": "nope", "is_present": True}]}
    )
    assert bad.status_code == 422 or bad.status_code == 400


async def test_vinyl_parts_use_vinyl_template(client: AsyncClient) -> None:
    cid = await _collection(client, "Vinyl")
    vinyl = await _catalog_item(client, "kind of blue")
    item = await _add(client, cid, vinyl["id"])
    parts = (await client.get(f"/api/items/{item['id']}/parts")).json()
    assert [p["key"] for p in parts["parts"]][:3] == ["record", "jacket", "inner_sleeve"]
    assert parts["summary"]["code"] == "cib"


async def test_legacy_item_without_parts_gets_them_lazily(client: AsyncClient) -> None:
    cid = await _collection(client, "Legacy")
    tetris = await _catalog_item(client, "tetris", region="NA")
    item = await _add(client, cid, tetris["id"])
    async with _Session() as s:
        await s.execute(text("DELETE FROM item_components"))
        await s.commit()
    parts = (await client.get(f"/api/items/{item['id']}/parts")).json()
    assert len(parts["parts"]) >= 3 and parts["summary"]["code"] == "cib"


# ----------------------------------------------------------------------
# Authenticity, purchase source
# ----------------------------------------------------------------------


async def test_authenticity_values_and_legacy_flag_stay_in_sync(client: AsyncClient) -> None:
    cid = await _collection(client, "Auth")
    tetris = await _catalog_item(client, "tetris", region="NA")
    repro = await _add(client, cid, tetris["id"], authenticity="repro")
    assert repro["authenticity"] == "repro" and repro["is_authentic"] is False
    legacy = await _add(client, cid, tetris["id"], is_authentic=False)
    assert legacy["authenticity"] == "bootleg"
    r = await client.put(f"/api/items/{legacy['id']}", json={"authenticity": "original"})
    assert r.json()["is_authentic"] is True
    r = await client.put(f"/api/items/{legacy['id']}", json={"is_authentic": False})
    assert r.json()["authenticity"] == "bootleg"
    only = (await client.get(f"/api/collections/{cid}/items", params={"authenticity": "repro"})).json()
    assert [i["id"] for i in only] == [repro["id"]]


async def test_authenticity_migration_backfill(client: AsyncClient) -> None:
    cid = await _collection(client, "Mig")
    tetris = await _catalog_item(client, "tetris", region="NA")
    item = await _add(client, cid, tetris["id"])
    async with _Session() as s:
        await s.execute(
            text("UPDATE collection_items SET is_authentic = 0, authenticity = 'original'")
        )
        await s.execute(text("DELETE FROM collection_item_memberships"))
        await s.commit()
    async with _engine.begin() as conn:
        await ensure_schema_on(conn)
    got = (await client.get(f"/api/items/{item['id']}")).json()
    assert got["authenticity"] == "bootleg"
    assert got["collection_ids"] == [cid]


async def ensure_schema_on(conn) -> None:  # noqa: ANN001
    from core.bootstrap import BACKFILLS, _add_missing_columns

    await conn.run_sync(_add_missing_columns)
    for stmt in BACKFILLS:
        await conn.execute(text(stmt), {"f": False} if ":f" in stmt else {})


async def test_ensure_schema_adds_columns_idempotently() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", poolclass=StaticPool)
    await ensure_schema(engine)
    await ensure_schema(engine)
    async with engine.connect() as c:
        cols = {r[1] for r in (await c.execute(text("PRAGMA table_info(collection_items)"))).all()}
    assert {"authenticity", "to_complete", "to_improve", "parts_summary"} <= cols
    await engine.dispose()


async def test_purchase_source_marketplace_creates_supplier_once(client: AsyncClient) -> None:
    cid = await _collection(client, "Src")
    tetris = await _catalog_item(client, "tetris", region="NA")
    a = await _add(client, cid, tetris["id"], purchase_source="mercadolibre")
    b = await _add(client, cid, tetris["id"], purchase_source="mercadolibre")
    assert a["supplier_id"] == b["supplier_id"] and a["supplier_name"] == "Mercado Libre"
    sup = (await client.get("/api/suppliers")).json()
    assert [s["name"] for s in sup].count("Mercado Libre") == 1
    gift = await _add(client, cid, tetris["id"], purchase_source="gift")
    assert gift["acquisition_source"] == "Regalo" and gift["acquisition_type"] == "gift"
    assert gift["supplier_id"] is None
    other = await _add(
        client, cid, tetris["id"], purchase_source="other", acquisition_source="Primo Juan"
    )
    assert other["acquisition_source"] == "Primo Juan"
    fair = await _add(client, cid, tetris["id"], purchase_source="fair")
    assert fair["acquisition_source"] == "Feria / convención"


async def test_edition_change_must_share_related_group(client: AsyncClient) -> None:
    cid = await _collection(client, "Ed")
    na = await _catalog_item(client, "tetris", region="NA")
    pal = await _catalog_item(client, "tetris", region="PAL")
    pokemon = await _catalog_item(client, "pok")
    item = await _add(client, cid, na["id"])
    ok = await client.put(f"/api/items/{item['id']}", json={"catalog_item_id": pal["id"]})
    assert ok.status_code == 200 and ok.json()["catalog_item_id"] == pal["id"]
    bad = await client.put(f"/api/items/{item['id']}", json={"catalog_item_id": pokemon["id"]})
    assert bad.status_code in (400, 422)


# ----------------------------------------------------------------------
# Photos
# ----------------------------------------------------------------------


async def test_photos_upload_tag_primary_reorder_delete(client: AsyncClient) -> None:
    cid = await _collection(client, "Ph")
    tetris = await _catalog_item(client, "tetris", region="NA")
    item = await _add(client, cid, tetris["id"])
    iid = item["id"]
    ids = []
    for tag in ("box", None, "cartridge"):
        r = await client.post(
            f"/api/items/{iid}/images",
            params={"component_key": tag} if tag else None,
            files={"file": ("p.png", png_bytes(size=(40, 30)), "image/png")},
        )
        assert r.status_code == 201, r.text
        ids.append(r.json()["id"])
    imgs = (await client.get(f"/api/items/{iid}/images")).json()
    assert [i["component_key"] for i in imgs] == ["box", None, "cartridge"]
    assert imgs[0]["is_primary"] is True
    upd = await client.patch(f"/api/images/{ids[1]}", json={"component_key": "manual"})
    assert upd.json()["component_key"] == "manual"
    prim = await client.patch(f"/api/images/{ids[2]}", json={"is_primary": True})
    assert prim.json()["is_primary"] is True
    imgs = (await client.get(f"/api/items/{iid}/images")).json()
    assert [i["is_primary"] for i in imgs] == [False, False, True]
    order = await client.put(f"/api/items/{iid}/images/order", json={"ids": ids[::-1]})
    assert [i["id"] for i in order.json()] == ids[::-1]
    # item exposes its primary photo
    assert (await client.get(f"/api/items/{iid}")).json()["primary_image_path"].startswith(iid)
    assert (await client.delete(f"/api/images/{ids[2]}")).status_code == 204
    imgs = (await client.get(f"/api/items/{iid}/images")).json()
    assert len(imgs) == 2 and sum(i["is_primary"] for i in imgs) == 1
    assert (await client.patch("/api/images/does-not-exist", json={})).status_code == 404


# ----------------------------------------------------------------------
# Memberships, wishlist, goals
# ----------------------------------------------------------------------


async def test_membership_add_remove_listing_and_stats(client: AsyncClient) -> None:
    a = await _collection(client, "A")
    b = await _collection(client, "B")
    tetris = await _catalog_item(client, "tetris", region="NA")
    item = await _add(client, a, tetris["id"], purchase_price="10")
    shared = await client.post(f"/api/items/{item['id']}/collections/{b}")
    assert shared.status_code == 200 and set(shared.json()["collection_ids"]) == {a, b}
    assert [i["id"] for i in (await client.get(f"/api/collections/{b}/items")).json()] == [item["id"]]
    assert (await client.get(f"/api/collections/{b}/stats")).json()["total_items"] == 1
    # idempotent
    again = await client.post(f"/api/items/{item['id']}/collections/{b}")
    assert again.status_code == 200
    # removing the home collection moves the home
    rm = await client.delete(f"/api/items/{item['id']}/collections/{a}")
    assert rm.status_code == 200 and rm.json()["collection_ids"] == [b]
    assert rm.json()["collection_id"] == b
    assert (await client.get(f"/api/collections/{a}/items")).json() == []
    assert (await client.get(f"/api/collections/{a}/stats")).json()["total_items"] == 0
    # the last collection cannot be removed, only the copy deleted
    last = await client.delete(f"/api/items/{item['id']}/collections/{b}")
    assert last.status_code in (400, 422)
    missing = await client.delete(f"/api/items/{item['id']}/collections/{a}")
    assert missing.status_code == 404
    assert (await client.delete(f"/api/items/{item['id']}")).status_code == 204
    assert (await client.get(f"/api/collections/{b}/items")).json() == []


async def test_deleting_home_collection_keeps_shared_copy(client: AsyncClient) -> None:
    a = await _collection(client, "A")
    b = await _collection(client, "B")
    tetris = await _catalog_item(client, "tetris", region="NA")
    item = await _add(client, a, tetris["id"])
    await client.post(f"/api/items/{item['id']}/collections/{b}")
    assert (await client.delete(f"/api/collections/{a}")).status_code == 204
    got = await client.get(f"/api/items/{item['id']}")
    assert got.status_code == 200 and got.json()["collection_ids"] == [b]


async def test_wishlist_ownership_same_item_and_edition(client: AsyncClient) -> None:
    a = await _collection(client, "A")
    b = await _collection(client, "B")
    na = await _catalog_item(client, "tetris", region="NA")
    pal = await _catalog_item(client, "tetris", region="PAL")
    pokemon = await _catalog_item(client, "pok")
    own = await _add(client, a, na["id"])

    # same catalog item, other collection: owned, one click to add
    r = await client.get(
        "/api/wishlist/ownership", params={"collection_id": b, "catalog_item_id": na["id"]}
    )
    assert r.json() == {
        "state": "owned", "collection_item_id": own["id"], "in_collection": False,
        "edition_label": None, "edition_catalog_item_id": None,
    }
    wish = (await client.post(
        "/api/wishlist", json={"collection_id": b, "catalog_item_id": na["id"]}
    )).json()
    assert wish["is_acquired"] is False and wish["ownership"]["state"] == "owned"
    done = await client.post(
        f"/api/wishlist/{wish['id']}/acquire-existing", json={"collection_item_id": own["id"]}
    )
    assert done.status_code == 200
    assert done.json()["is_acquired"] is True
    assert done.json()["acquired_collection_item_id"] == own["id"]
    assert (await client.get(f"/api/collections/{b}/items")).json()[0]["from_wishlist"] is True
    only = (await client.get(f"/api/collections/{b}/items", params={"from_wishlist": True})).json()
    assert len(only) == 1
    assert (await client.get(f"/api/collections/{a}/items", params={"from_wishlist": True})).json() == []

    # already held in the collection: acquired at creation
    held = (await client.post(
        "/api/wishlist", json={"collection_id": a, "catalog_item_id": na["id"]}
    )).json()
    assert held["is_acquired"] is True

    # other edition of the same group: notice only, never acquired
    ed = (await client.post(
        "/api/wishlist", json={"collection_id": b, "catalog_item_id": pal["id"]}
    )).json()
    assert ed["is_acquired"] is False
    assert ed["ownership"]["state"] == "edition" and "NA" in ed["ownership"]["edition_label"]
    # unrelated item
    none = (await client.post(
        "/api/wishlist", json={"collection_id": b, "catalog_item_id": pokemon["id"]}
    )).json()
    assert none["ownership"]["state"] == "none"
    # wrong copy
    bad = await client.post(
        f"/api/wishlist/{none['id']}/acquire-existing", json={"collection_item_id": own["id"]}
    )
    assert bad.status_code in (400, 422)


async def test_goals_badges_and_filters(client: AsyncClient) -> None:
    cid = await _collection(client, "Goals")
    tetris = await _catalog_item(client, "tetris", region="NA")
    pokemon = await _catalog_item(client, "pok")
    incomplete = await _add(
        client, cid, tetris["id"], to_complete=True,
        parts=[
            {"key": "cartridge", "is_present": True},
            {"key": "box", "is_present": False},
            {"key": "manual", "is_present": False},
        ],
    )
    assert incomplete["to_complete"] is True
    assert incomplete["parts_summary"]["held"] == ["cartridge"]
    improve = await _add(
        client, cid, pokemon["id"], to_improve=True,
        improve_parts=[{"key": "box", "target_condition": "good"}],
    )
    assert improve["improve_parts"] == [{"key": "box", "target_condition": "good"}]
    both = await client.put(
        f"/api/items/{incomplete['id']}", json={"to_improve": True, "improve_parts": [{"key": "cartridge"}]}
    )
    assert both.json()["to_complete"] and both.json()["to_improve"]
    plain = await _add(client, cid, pokemon["id"])
    assert not plain["to_complete"] and not plain["to_improve"]

    def ids(r) -> set[str]:
        return {i["id"] for i in r.json()}

    r = await client.get(f"/api/collections/{cid}/items", params={"to_complete": True})
    assert ids(r) == {incomplete["id"]}
    r = await client.get(f"/api/collections/{cid}/items", params={"to_improve": True})
    assert ids(r) == {incomplete["id"], improve["id"]}
    # shared copy: the goal is visible in every collection holding it
    other = await _collection(client, "Other")
    await client.post(f"/api/items/{incomplete['id']}/collections/{other}")
    r = await client.get(f"/api/collections/{other}/items", params={"to_complete": True})
    assert ids(r) == {incomplete["id"]}
    off = await client.put(f"/api/items/{incomplete['id']}", json={"to_complete": False})
    assert off.json()["to_complete"] is False


async def test_catalog_search_limited_to_collection_catalogs(client: AsyncClient) -> None:
    cid = await _collection(client, "Limited")
    # no linked catalog and no restriction: everything is searchable
    everything = (await client.get(
        "/api/catalog-search/items", params={"collection_id": cid}
    )).json()
    assert everything["total"] == 6
    tetris = await _catalog_item(client, "tetris", region="NA")
    await _add(client, cid, tetris["id"])  # links the Game Boy catalog
    scoped = (await client.get(
        "/api/catalog-search/items", params={"collection_id": cid}
    )).json()
    assert scoped["total"] == 4 and {i["kind"] for i in scoped["items"]} == {"videogame"}
    missing = await client.get(
        "/api/catalog-search/items", params={"collection_id": "00000000-0000-0000-0000-0000000000aa"}
    )
    assert missing.status_code == 404


async def test_goal_listing_across_collections(client: AsyncClient) -> None:
    a = await _collection(client, "GA")
    b = await _collection(client, "GB")
    tetris = await _catalog_item(client, "tetris", region="NA")
    flagged = await _add(client, a, tetris["id"], to_complete=True)
    await _add(client, b, tetris["id"])
    allg = (await client.get("/api/items")).json()
    assert [i["id"] for i in allg] == [flagged["id"]]
    assert (await client.get("/api/items", params={"collection_id": b})).json() == []
    assert (await client.get("/api/items", params={"collection_id": "x" * 36})).status_code == 404
