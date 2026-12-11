"""Integration tests for the ROI and insurance report endpoints."""

from __future__ import annotations

import io
from collections.abc import AsyncGenerator
from decimal import Decimal
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from PIL import Image
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.dependencies import get_db
from api.models.base import Base
from api.models.image import ItemImage
from core.config import Settings, get_settings
from main import app
from tests.report_seed import add_fx, add_item, add_tx, make_collection_with_catalog

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_factory = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)


async def _override_db() -> AsyncGenerator[AsyncSession, None]:
    async with _factory() as session:
        yield session


@pytest.fixture(autouse=True)
async def _schema():
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


@pytest.fixture()
async def db() -> AsyncGenerator[AsyncSession, None]:
    async with _factory() as session:
        yield session


@pytest.fixture()
async def client(tmp_path: Path) -> AsyncGenerator[AsyncClient, None]:
    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_settings] = lambda: Settings(UPLOAD_DIR=str(tmp_path))
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


async def test_roi_empty_returns_200(client):
    resp = await client.get("/api/reports/roi")
    assert resp.status_code == 200
    assert resp.json()["items"] == []


async def test_roi_returns_totals_and_groups(client, db):
    coll, cat = await make_collection_with_catalog(db)
    await add_item(db, coll, cat, purchase_price=Decimal("100"),
                   current_market_value=Decimal("150"))
    data = (await client.get("/api/reports/roi")).json()
    assert Decimal(data["total"]["roi_percentage"]) == Decimal("50.00")
    assert data["by_collection"][0]["group_name"] == "Coll"
    assert data["currency"] == "USD"


async def test_roi_invalid_currency_422(client):
    assert (await client.get("/api/reports/roi?currency=XX1")).status_code == 422


async def test_roi_accepts_any_iso_currency_and_normalizes_case(client):
    data = (await client.get("/api/reports/roi?currency=eur")).json()
    assert data["currency"] == "EUR"


async def test_roi_csv_download(client, db):
    coll, cat = await make_collection_with_catalog(db)
    item = await add_item(db, coll, cat, current_market_value=Decimal("10"))
    await add_tx(db, item.id, "purchase", "5")
    resp = await client.get("/api/reports/roi.csv")
    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("text/csv")
    assert "attachment" in resp.headers["content-disposition"]
    assert resp.text.strip().splitlines()[-1].startswith("TOTAL")


async def test_roi_ars_report_uses_fx(client, db):
    coll, cat = await make_collection_with_catalog(db)
    await add_fx(db, "1000")
    await add_item(db, coll, cat, purchase_price=Decimal("2"), current_market_value=Decimal("4"))
    data = (await client.get("/api/reports/roi?currency=ARS")).json()
    assert Decimal(data["items"][0]["cost"]) == Decimal("2000.00")


async def test_insurance_requires_selection(client):
    # no collection_id nor item_ids
    resp = await client.get("/api/reports/insurance")
    assert resp.status_code in (400, 422)


async def test_insurance_unknown_collection_404(client):
    resp = await client.get(
        "/api/reports/insurance?collection_id=00000000-0000-0000-0000-000000000000"
    )
    assert resp.status_code == 404


async def test_insurance_bad_item_id_rejected(client):
    resp = await client.get("/api/reports/insurance?item_ids=../etc")
    assert resp.status_code in (400, 422)


async def test_insurance_pdf_download(client, db):
    coll, cat = await make_collection_with_catalog(db)
    await add_item(db, coll, cat, title="Zelda <b>", insurance_value=Decimal("80"))
    resp = await client.get(f"/api/reports/insurance?collection_id={coll}")
    assert resp.status_code == 200
    assert resp.headers["content-type"] == "application/pdf"
    assert resp.content.startswith(b"%PDF")


async def test_insurance_html_has_value_total_and_thumbnail(client, db, tmp_path):
    coll, cat = await make_collection_with_catalog(db)
    item = await add_item(db, coll, cat, title="Zelda <b>", insurance_value=Decimal("80"),
                          custom_fields={"serial_number": "SN-42"}, condition="mint")
    await add_item(db, coll, cat, title="Mario", current_market_value=Decimal("20"))
    buf = io.BytesIO()
    Image.new("RGB", (300, 200), "red").save(buf, format="PNG")
    (tmp_path / item.id).mkdir()
    (tmp_path / item.id / "a.png").write_bytes(buf.getvalue())
    db.add(ItemImage(collection_item_id=item.id, file_path=f"{item.id}/a.png",
                     file_name="a.png", is_primary=True))
    await db.commit()
    resp = await client.get(f"/api/reports/insurance?format=html&collection_id={coll}")
    html = resp.text
    assert resp.status_code == 200
    assert "Zelda &lt;b&gt;" in html and "SN-42" in html
    assert "100.00 USD" in html
    assert "data:image/jpeg;base64," in html


async def test_insurance_selection_by_item_ids(client, db):
    coll, cat = await make_collection_with_catalog(db)
    a = await add_item(db, coll, cat, title="A", insurance_value=Decimal("5"))
    await add_item(db, coll, cat, title="B", insurance_value=Decimal("7"))
    html = (await client.get(f"/api/reports/insurance?format=html&item_ids={a.id}")).text
    assert "5.00 USD" in html and "12.00 USD" not in html


async def test_insurance_ignores_image_path_outside_upload_dir(client, db, tmp_path):
    coll, cat = await make_collection_with_catalog(db)
    item = await add_item(db, coll, cat, insurance_value=Decimal("5"))
    db.add(ItemImage(collection_item_id=item.id, file_path="../../etc/passwd",
                     file_name="x", is_primary=True))
    await db.commit()
    resp = await client.get(f"/api/reports/insurance?format=html&collection_id={coll}")
    assert resp.status_code == 200 and "data:image" not in resp.text
