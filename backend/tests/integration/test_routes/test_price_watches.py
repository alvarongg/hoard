"""Price watches + extension API (with real token scope enforcement)."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.dependencies import get_db
from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection
from api.models.fx import FxRate
from api.models.user import User
from api.models.wishlist import WishlistItem
from core.database import get_async_session
from core.security import hash_password
from main import app

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)


async def _override() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as s:
        yield s


@pytest.fixture()
async def ids() -> AsyncGenerator[dict, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with _Session() as s:
        mc = MainCategory(id=str(uuid4()), name="M", slug="m")
        s.add(mc)
        await s.flush()
        sc = SubCategory(id=str(uuid4()), main_category_id=mc.id, name="S", slug="s")
        s.add(sc)
        await s.flush()
        cat = Catalog(id=str(uuid4()), sub_category_id=sc.id, name="NES")
        s.add(cat)
        await s.flush()
        item = CatalogItem(id=str(uuid4()), catalog_id=cat.id, title="Zelda II")
        col = Collection(id=str(uuid4()), name="C", collection_type="single_category")
        s.add_all([item, col])
        await s.flush()
        wl = WishlistItem(
            id=str(uuid4()), collection_id=col.id, catalog_item_id=item.id,
            max_price=Decimal("50"), currency="USD",
        )
        s.add_all([wl, User(username="u", password_hash=hash_password("passw0rd1"), role="admin")])
        s.add_all([
            FxRate(rate_date=date.today(), rate_type="blue", buy=1000, sell=1000),
        ])
        await s.commit()
        yield {"wl": wl.id}
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


@pytest.fixture()
async def client(ids) -> AsyncGenerator[AsyncClient, None]:
    app.dependency_overrides[get_async_session] = _override
    app.dependency_overrides[get_db] = _override
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


async def _create(client: AsyncClient, wl: str, url: str = "https://articulo.mercadolibre.com.ar/x"):
    r = await client.post(
        "/api/extension/watches",
        json={"wishlist_item_id": wl, "url": url,
              "selectors": {"price": {"css": ".price"}, "name": {"css": "h1"}}},
    )
    assert r.status_code == 201, r.text
    return r.json()


async def test_candidates_and_create(client: AsyncClient, ids) -> None:
    cands = (await client.get("/api/extension/wishlist?q=zel")).json()
    assert cands[0]["title"] == "Zelda II"
    w = await _create(client, ids["wl"])
    assert w["domain"] == "articulo.mercadolibre.com.ar"
    assert w["currency_hint"] == "ARS" and w["due"] is True and w["item_title"] == "Zelda II"
    # same url again updates instead of duplicating
    await _create(client, ids["wl"])
    assert len((await client.get("/api/price-watches")).json()) == 1


async def test_create_validation(client: AsyncClient, ids) -> None:
    bad_url = await client.post(
        "/api/extension/watches", json={"wishlist_item_id": ids["wl"], "url": "javascript:x"}
    )
    assert bad_url.status_code == 422
    bad_sel = await client.post(
        "/api/extension/watches",
        json={"wishlist_item_id": ids["wl"], "url": "https://a.com/x", "selectors": {"evil": {}}},
    )
    assert bad_sel.status_code == 422
    missing = await client.post(
        "/api/extension/watches",
        json={"wishlist_item_id": str(uuid4()), "url": "https://a.com/x"},
    )
    assert missing.status_code == 404


async def test_observations_convert_and_update_watch(client: AsyncClient, ids) -> None:
    w = await _create(client, ids["wl"])
    r = await client.post(
        f"/api/extension/watches/{w['id']}/observations",
        json={"name_text": "Zelda II NES", "price_text": "$ 45.000", "stock_text": "Disponible"},
    )
    assert r.status_code == 201
    obs = r.json()
    assert Decimal(obs["price"]) == 45000 and obs["currency"] == "ARS" and obs["in_stock"] is True
    assert Decimal(obs["price_usd"]) == 45 and Decimal(obs["price_ars"]) == 45000
    watch = (await client.get("/api/price-watches")).json()[0]
    assert watch["last_status"] == "ok" and watch["due"] is False
    assert Decimal(watch["last_price"]) == 45000


async def test_unreadable_price_marks_error(client: AsyncClient, ids) -> None:
    w = await _create(client, ids["wl"])
    r = await client.post(
        f"/api/extension/watches/{w['id']}/observations", json={"price_text": "consultar"}
    )
    assert r.json()["ok"] is False
    assert (await client.get("/api/price-watches")).json()[0]["last_status"] == "error"


async def test_failed_read_reported_by_extension(client: AsyncClient, ids) -> None:
    w = await _create(client, ids["wl"])
    r = await client.post(
        f"/api/extension/watches/{w['id']}/observations",
        json={"ok": False, "error": "selector not found"},
    )
    assert r.json()["error"] == "selector not found"


async def test_analysis_needs_two_points_then_classifies(client: AsyncClient, ids) -> None:
    w = await _create(client, ids["wl"], "https://www.amazon.com/dp/1")
    url = f"/api/extension/watches/{w['id']}/observations"
    await client.post(url, json={"price_text": "US$ 40"})
    assert (await client.get(f"/api/price-watches/{w['id']}/analysis")).json()["verdict"] == (
        "insufficient_data"
    )
    await client.post(url, json={"price_text": "US$ 50"})
    a = (await client.get(f"/api/price-watches/{w['id']}/analysis")).json()
    assert a["verdict"] == "real_up" and a["points"] == 2
    obs = (await client.get(f"/api/price-watches/{w['id']}/observations")).json()
    assert len(obs) == 2


async def test_request_check_toggle_and_delete(client: AsyncClient, ids) -> None:
    w = await _create(client, ids["wl"])
    await client.post(
        f"/api/extension/watches/{w['id']}/observations", json={"price_text": "$ 10"}
    )
    assert (await client.get("/api/price-watches")).json()[0]["due"] is False
    checked = (await client.post(f"/api/price-watches/{w['id']}/check")).json()
    assert checked["due"] is True
    off = (await client.put(f"/api/price-watches/{w['id']}", json={"enabled": False})).json()
    assert off["enabled"] is False and off["due"] is False
    assert (await client.get("/api/extension/watches")).json() == []
    assert (await client.delete(f"/api/price-watches/{w['id']}")).status_code == 204
    assert (await client.get("/api/price-watches")).json() == []


async def test_watch_exposes_scan_state_and_extension_heartbeat(client: AsyncClient, ids) -> None:
    created = await _create(client, ids["wl"])
    assert created["scan_state"] == "pending"
    assert created["next_check_at"] is None
    assert (await client.get("/api/price-watches/extension-status")).json()["last_seen_at"] is None
    await client.get("/api/extension/watches")
    status = (await client.get("/api/price-watches/extension-status")).json()
    assert status["last_seen_at"] is not None and status["cycle_minutes"] == 5
    assert status["age_minutes"] == 0
    await client.post(
        f"/api/extension/watches/{created['id']}/observations",
        json={"ok": False, "error": "sin permiso para https://x/*"},
    )
    watch = (await client.get("/api/extension/watches")).json()[0]
    assert watch["scan_state"] == "error"
    assert watch["last_error"].startswith("sin permiso")
    assert watch["next_check_at"] is not None


async def test_daily_entry_is_saved_even_when_price_does_not_change(client: AsyncClient, ids) -> None:
    created = await _create(client, ids["wl"])
    obs = {"ok": True, "price_text": "US$ 20.00", "name_text": "Zelda"}
    for _ in range(2):
        r = await client.post(f"/api/extension/watches/{created['id']}/observations", json=obs)
        assert r.status_code == 201
    daily = (await client.get(f"/api/price-watches/{created['id']}/daily")).json()
    assert len(daily) == 1  # idempotent per day
    assert daily[0]["status"] == "first"
    assert daily[0]["reads_count"] == 2
    assert float(daily[0]["price"]) == 20.0


async def test_failed_read_is_retried_after_30_minutes_not_after_the_full_interval(
    client: AsyncClient, ids
) -> None:
    from datetime import timedelta

    from api.services.price_watch_service import ERROR_RETRY_MINUTES, is_due, next_check_at

    created = await _create(client, ids["wl"])
    await client.post(
        f"/api/extension/watches/{created['id']}/observations", json={"ok": False, "error": "x"}
    )
    from api.models.price_watch import PriceWatch

    async with _Session() as s:
        watch = await s.get(PriceWatch, created["id"])
        assert watch.interval_minutes == 360
        later = watch.last_checked_at + timedelta(minutes=ERROR_RETRY_MINUTES + 1)
        assert is_due(watch, later)
        assert next_check_at(watch) == watch.last_checked_at + timedelta(minutes=ERROR_RETRY_MINUTES)
