"""FX HTTP endpoints."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from datetime import date

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.models.base import Base
from api.models.fx import FxRate
from core.database import get_async_session
from main import app

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)


async def _override() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as s:
        yield s


@pytest.fixture()
async def client() -> AsyncGenerator[AsyncClient, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    app.dependency_overrides[get_async_session] = _override
    async with _Session() as s:
        s.add(FxRate(rate_date=date.today(), rate_type="blue", buy=1000, sell=1100))
        await s.commit()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


async def test_latest_and_settings(client: AsyncClient) -> None:
    body = (await client.get("/api/fx/latest")).json()
    assert body["rates"]["blue"]["sell"] == 1100
    assert body["settings"]["rate_type"] == "blue"
    put = await client.put("/api/fx/settings", json={"rate_type": "bolsa", "display": "ars"})
    assert put.json()["rate_type"] == "bolsa" and put.json()["display"] == "ars"
    assert (await client.put("/api/fx/settings", json={"rate_type": "nope"})).status_code == 422


async def test_series_and_convert(client: AsyncClient) -> None:
    series = (await client.get("/api/fx/series?rate_type=blue&days=30")).json()
    assert len(series) == 1
    assert (await client.get("/api/fx/series?rate_type=zzz")).status_code == 422
    conv = (await client.get("/api/fx/convert?amount=2&currency=USD")).json()
    assert conv["ars"] == 2200


async def test_settings_reject_unknown_currency_codes(client: AsyncClient) -> None:
    bad_base = await client.put("/api/fx/settings", json={"base_currency": "XX1"})
    assert bad_base.status_code == 422
    bad_sign = await client.put("/api/fx/settings", json={"dollar_sign_currency": "QQQ"})
    assert bad_sign.status_code == 422
    ok = await client.put("/api/fx/settings", json={"base_currency": "eur"})
    assert ok.json()["base_currency"] == "EUR"


async def test_manual_rate_rejects_unknown_currency_codes(client: AsyncClient) -> None:
    payload = {"rate_date": "2026-01-01", "base": "usd", "quote": "XX1", "rate": "1.5"}
    assert (await client.post("/api/fx/manual", json=payload)).status_code == 422
