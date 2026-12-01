"""B1: serial/lot/region, warranty alerts, document attachments, item relations."""

from __future__ import annotations

import json
from collections.abc import AsyncGenerator
from datetime import date, timedelta
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi import Depends, FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.dependencies import get_db, get_item_attachment_service
from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection, CollectionItem
from api.services.item_attachment_service import ItemAttachmentService
from main import app

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)

PDF = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
WEBP = b"RIFF\x00\x00\x00\x00WEBPVP8 " + b"\x00" * 16
MAX_MB = 1


def _id() -> str:
    return str(uuid4())


class Seed:
    item_a: str
    item_b: str
    collection: str


async def _override_db() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as session:
        yield session


@pytest.fixture()
async def seed() -> AsyncGenerator[Seed, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    s = Seed()
    async with _Session() as db:
        mc = MainCategory(id=_id(), name="Games", slug="games")
        sub = SubCategory(id=_id(), main_category_id=mc.id, name="N64", slug="n64")
        db.add_all([mc, sub])
        await db.flush()
        cat = Catalog(id=_id(), sub_category_id=sub.id, name="N64", kind="game", platform="N64")
        db.add(cat)
        await db.flush()
        game = CatalogItem(id=_id(), catalog_id=cat.id, title="Zelda OoT", region="NTSC-U")
        manual = CatalogItem(id=_id(), catalog_id=cat.id, title="Zelda OoT manual")
        col = Collection(id=_id(), name="N64", collection_type="mixed")
        db.add_all([game, manual, col])
        await db.flush()
        a = CollectionItem(
            id=_id(), collection_id=col.id, catalog_item_id=game.id, condition="good"
        )
        b = CollectionItem(
            id=_id(), collection_id=col.id, catalog_item_id=manual.id, condition="mint"
        )
        db.add_all([a, b])
        await db.commit()
        s.item_a, s.item_b, s.collection = a.id, b.id, col.id
    yield s
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


@pytest.fixture()
async def upload_dir(tmp_path: Path) -> Path:
    return tmp_path / "uploads"


@pytest.fixture()
async def client(seed: Seed, upload_dir: Path) -> AsyncGenerator[AsyncClient, None]:
    async def _svc(db: AsyncSession = Depends(_override_db)) -> ItemAttachmentService:
        return ItemAttachmentService(db, str(upload_dir), MAX_MB)

    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_item_attachment_service] = _svc
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.pop(get_db, None)
    app.dependency_overrides.pop(get_item_attachment_service, None)


# --- #8 serial / lot / region -------------------------------------------------------------


async def test_update_item_with_serial_lot_region_persists_them(client, seed) -> None:
    resp = await client.put(
        f"/api/items/{seed.item_a}",
        json={"serial_number": "NUS-001-A1", "lot_number": "L42", "region": "PAL"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert (body["serial_number"], body["lot_number"], body["region"]) == (
        "NUS-001-A1", "L42", "PAL",
    )
    assert (await client.get(f"/api/items/{seed.item_a}")).json()["region"] == "PAL"


async def test_search_by_serial_number_finds_the_item(client, seed) -> None:
    await client.put(f"/api/items/{seed.item_a}", json={"serial_number": "ZX-9981"})
    resp = await client.get("/api/my-items/search", params={"q": "ZX-9981"})
    assert resp.status_code == 200
    rows = resp.json()["items"]
    assert [r["id"] for r in rows] == [seed.item_a]
    assert rows[0]["serial_number"] == "ZX-9981"


async def test_search_region_filter_prefers_item_region_over_catalog(client, seed) -> None:
    await client.put(f"/api/items/{seed.item_a}", json={"region": "PAL"})
    pal = (await client.get("/api/my-items/search", params={"region": "PAL"})).json()["items"]
    ntsc = (await client.get("/api/my-items/search", params={"region": "NTSC-U"})).json()["items"]
    assert [r["id"] for r in pal] == [seed.item_a]
    assert ntsc == []


async def test_export_json_and_csv_include_new_fields(client, seed) -> None:
    await client.put(
        f"/api/items/{seed.item_a}",
        json={"serial_number": "S1", "lot_number": "L1", "region": "PAL",
              "warranty_expires_on": "2030-01-31"},
    )
    exported = (await client.get(f"/api/export/collections/{seed.collection}")).json()
    row = next(i for i in exported["items"] if i["id"] == seed.item_a)
    assert row["serial_number"] == "S1" and row["warranty_expires_on"] == "2030-01-31"

    csv_resp = await client.get(f"/api/export/collections/{seed.collection}?format=csv")
    assert csv_resp.status_code == 200
    header, *lines = csv_resp.text.strip().splitlines()
    assert header.startswith("title,serial_number,lot_number,region")
    assert any("S1,L1,PAL" in line for line in lines)


async def test_export_collection_unknown_format_returns_422(client, seed) -> None:
    resp = await client.get(f"/api/export/collections/{seed.collection}?format=xml")
    assert resp.status_code == 422


async def test_import_json_roundtrip_keeps_new_fields(client, seed) -> None:
    await client.put(
        f"/api/items/{seed.item_a}",
        json={"serial_number": "S1", "lot_number": "L1", "region": "PAL",
              "purchase_date": "2024-05-01", "warranty_expires_on": "2026-05-01"},
    )
    exported = (await client.get(f"/api/export/collections/{seed.collection}")).json()
    exported["collection"]["name"] = "Copy of N64"
    resp = await client.post(
        "/api/import/execute",
        files={"file": ("c.json", json.dumps(exported), "application/json")},
    )
    assert resp.status_code == 200, resp.text
    items = (await client.get("/api/my-items/search", params={"q": "S1"})).json()["items"]
    assert {i["collection_id"] for i in items if i["serial_number"] == "S1"} >= {seed.collection}
    copies = [i for i in items if i["serial_number"] == "S1"]
    assert len(copies) == 2


# --- #10 warranty --------------------------------------------------------------------------


async def test_dashboard_alerts_include_warranty_expiring_soon(client, seed) -> None:
    soon = (date.today() + timedelta(days=10)).isoformat()
    far = (date.today() + timedelta(days=400)).isoformat()
    await client.put(f"/api/items/{seed.item_a}", json={"warranty_expires_on": soon})
    await client.put(f"/api/items/{seed.item_b}", json={"warranty_expires_on": far})
    alerts = (await client.get("/api/dashboard/alerts")).json()["items"]
    warranty = [a for a in alerts if a["kind"] == "warranty_expiring"]
    assert [a["item_id"] for a in warranty] == [seed.item_a]
    assert warranty[0]["days_left"] == 10
    assert warranty[0]["title"] == "Zelda OoT"


async def test_dashboard_alerts_skip_expired_warranty(client, seed) -> None:
    past = (date.today() - timedelta(days=1)).isoformat()
    await client.put(f"/api/items/{seed.item_a}", json={"warranty_expires_on": past})
    alerts = (await client.get("/api/dashboard/alerts")).json()["items"]
    assert [a for a in alerts if a["kind"] == "warranty_expiring"] == []


# --- #9 attachments ------------------------------------------------------------------------


def _upload(client, item_id, name, data, mime, **form):
    return client.post(
        f"/api/items/{item_id}/attachments",
        files={"file": (name, data, mime)},
        data=form,
    )


async def test_upload_pdf_attachment_stores_file_and_lists_it(client, seed, upload_dir) -> None:
    resp = await _upload(client, seed.item_a, "factura.pdf", PDF, "application/pdf",
                         kind="invoice", title="Factura ML")
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["kind"] == "invoice" and body["title"] == "Factura ML"
    assert body["file_name"] == "factura.pdf" and body["file_size"] == len(PDF)
    assert "file_path" not in body
    stored = list((upload_dir / "_private" / "attachments" / seed.item_a).iterdir())
    assert len(stored) == 1 and stored[0].suffix == ".pdf"
    listed = (await client.get(f"/api/items/{seed.item_a}/attachments")).json()
    assert [a["id"] for a in listed] == [body["id"]]


async def test_download_attachment_returns_bytes_as_attachment(client, seed) -> None:
    att = (await _upload(client, seed.item_a, "m.pdf", PDF, "application/pdf")).json()
    resp = await client.get(f"/api/attachments/{att['id']}/download")
    assert resp.status_code == 200
    assert resp.content == PDF
    assert resp.headers["content-type"] == "application/pdf"
    assert resp.headers["content-disposition"].startswith("attachment")


async def test_preview_attachment_inline_is_sandboxed(client, seed) -> None:
    att = (await _upload(client, seed.item_a, "c.png", PNG, "image/png", kind="certificate")).json()
    resp = await client.get(f"/api/attachments/{att['id']}/download?inline=true")
    assert resp.headers["content-disposition"].startswith("inline")
    assert resp.headers["content-security-policy"] == "sandbox"
    assert resp.headers["x-content-type-options"] == "nosniff"


async def test_upload_webp_attachment_is_accepted(client, seed) -> None:
    resp = await _upload(client, seed.item_a, "x.webp", WEBP, "image/webp")
    assert resp.status_code == 201


@pytest.mark.parametrize(
    ("name", "data", "mime"),
    [
        ("x.exe", b"MZ\x90\x00", "application/x-msdownload"),
        ("fake.pdf", b"<html>not a pdf</html>", "application/pdf"),
        ("fake.webp", b"RIFF\x00\x00\x00\x00WAVEfmt ", "image/webp"),
        ("empty.pdf", b"", "application/pdf"),
    ],
)
async def test_upload_invalid_file_returns_422(client, seed, name, data, mime) -> None:
    resp = await _upload(client, seed.item_a, name, data, mime)
    assert resp.status_code == 422


async def test_upload_too_large_returns_422(client, seed) -> None:
    big = PDF + b"0" * (MAX_MB * 1024 * 1024)
    resp = await _upload(client, seed.item_a, "big.pdf", big, "application/pdf")
    assert resp.status_code == 422
    assert "maximum" in resp.json()["detail"]


async def test_upload_invalid_kind_returns_422(client, seed) -> None:
    resp = await _upload(client, seed.item_a, "a.pdf", PDF, "application/pdf", kind="bogus")
    assert resp.status_code == 422


async def test_upload_for_unknown_item_returns_404(client) -> None:
    resp = await _upload(client, _id(), "a.pdf", PDF, "application/pdf")
    assert resp.status_code == 404


async def test_delete_attachment_removes_record_and_file(client, seed, upload_dir) -> None:
    att = (await _upload(client, seed.item_a, "a.pdf", PDF, "application/pdf")).json()
    assert (await client.delete(f"/api/attachments/{att['id']}")).status_code == 204
    assert (await client.get(f"/api/attachments/{att['id']}/download")).status_code == 404
    folder = upload_dir / "_private" / "attachments" / seed.item_a
    assert list(folder.iterdir()) == []


async def test_download_unknown_attachment_returns_404(client) -> None:
    assert (await client.get(f"/api/attachments/{_id()}/download")).status_code == 404


async def test_purging_trashed_item_removes_attachment_rows_and_files(
    client, seed, upload_dir, monkeypatch
) -> None:
    monkeypatch.setenv("UPLOAD_DIR", str(upload_dir))
    await _upload(client, seed.item_a, "a.pdf", PDF, "application/pdf")
    folder = upload_dir / "_private" / "attachments" / seed.item_a
    assert folder.is_dir()
    assert (await client.delete(f"/api/items/{seed.item_a}")).status_code == 204
    assert folder.is_dir()  # trashed, still restorable: files are kept
    purge = await client.delete(f"/api/trash/collection_item/{seed.item_a}")
    assert purge.status_code == 204
    assert not folder.exists()


async def test_private_attachment_files_are_not_served_statically(tmp_path) -> None:
    from core.static import PublicUploadFiles

    (tmp_path / "_private" / "attachments").mkdir(parents=True)
    (tmp_path / "_private" / "attachments" / "x.pdf").write_bytes(PDF)
    (tmp_path / "pub.png").write_bytes(PNG)
    static = FastAPI()
    static.mount("/uploads", PublicUploadFiles(directory=str(tmp_path)))
    async with AsyncClient(transport=ASGITransport(app=static), base_url="http://t") as ac:
        assert (await ac.get("/uploads/pub.png")).status_code == 200
        assert (await ac.get("/uploads/_private/attachments/x.pdf")).status_code == 404


# --- #14 relations -------------------------------------------------------------------------


async def test_create_relation_is_visible_from_both_items(client, seed) -> None:
    resp = await client.post(
        f"/api/items/{seed.item_a}/relations",
        json={"related_item_id": seed.item_b, "relation_type": "manual"},
    )
    assert resp.status_code == 201, resp.text
    assert resp.json()["direction"] == "outgoing"
    assert resp.json()["item"]["title"] == "Zelda OoT manual"

    incoming = (await client.get(f"/api/items/{seed.item_b}/relations")).json()
    assert [(r["direction"], r["relation_type"], r["item"]["id"]) for r in incoming] == [
        ("incoming", "manual", seed.item_a)
    ]


async def test_create_relation_to_self_returns_422(client, seed) -> None:
    resp = await client.post(
        f"/api/items/{seed.item_a}/relations",
        json={"related_item_id": seed.item_a, "relation_type": "box"},
    )
    assert resp.status_code == 422


async def test_create_duplicate_relation_returns_409(client, seed) -> None:
    payload = {"related_item_id": seed.item_b, "relation_type": "dlc"}
    assert (await client.post(f"/api/items/{seed.item_a}/relations", json=payload)).status_code == 201
    assert (await client.post(f"/api/items/{seed.item_a}/relations", json=payload)).status_code == 409


async def test_related_type_is_symmetric_so_reverse_is_duplicate(client, seed) -> None:
    await client.post(
        f"/api/items/{seed.item_a}/relations",
        json={"related_item_id": seed.item_b, "relation_type": "related"},
    )
    resp = await client.post(
        f"/api/items/{seed.item_b}/relations",
        json={"related_item_id": seed.item_a, "relation_type": "related"},
    )
    assert resp.status_code == 409


async def test_create_relation_invalid_type_returns_422(client, seed) -> None:
    resp = await client.post(
        f"/api/items/{seed.item_a}/relations",
        json={"related_item_id": seed.item_b, "relation_type": "friend"},
    )
    assert resp.status_code == 422


async def test_create_relation_unknown_item_returns_404(client, seed) -> None:
    resp = await client.post(
        f"/api/items/{seed.item_a}/relations",
        json={"related_item_id": _id(), "relation_type": "box"},
    )
    assert resp.status_code == 404


async def test_delete_relation_removes_it_but_keeps_items(client, seed) -> None:
    rel = (
        await client.post(
            f"/api/items/{seed.item_a}/relations",
            json={"related_item_id": seed.item_b, "relation_type": "box"},
        )
    ).json()
    assert (await client.delete(f"/api/item-relations/{rel['id']}")).status_code == 204
    assert (await client.get(f"/api/items/{seed.item_a}/relations")).json() == []
    assert (await client.get(f"/api/items/{seed.item_b}")).status_code == 200
    assert (await client.delete(f"/api/item-relations/{rel['id']}")).status_code == 404


async def test_list_relations_unknown_item_returns_404(client) -> None:
    assert (await client.get(f"/api/items/{_id()}/relations")).status_code == 404
