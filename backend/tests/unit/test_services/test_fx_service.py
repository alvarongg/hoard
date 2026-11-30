"""FX service: storage, conversion and real-vs-nominal analysis."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.models.base import Base
from api.services.fx_service import FxService, analyze_move

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)


@pytest.fixture()
async def session() -> AsyncGenerator[AsyncSession, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with _Session() as s:
        yield s
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


def _fetcher(url: str):
    if url.endswith("/dolares"):
        return [
            {"casa": "blue", "compra": 1660, "venta": 1680,
             "fechaActualizacion": "2026-11-30T17:56:00.000Z"},
            {"casa": "oficial", "compra": 1580, "venta": 1630,
             "fechaActualizacion": "2026-11-30T15:00:00.000Z"},
            {"casa": "desconocida", "compra": 1, "venta": 1,
             "fechaActualizacion": "2026-11-30T15:00:00.000Z"},
        ]
    return [
        {"casa": "blue", "compra": 1000, "venta": 1100, "fecha": "2026-01-01"},
        {"casa": "blue", "compra": 1200, "venta": 1300, "fecha": "2026-06-01"},
    ]


async def test_refresh_stores_known_types_only(session: AsyncSession) -> None:
    svc = FxService(session, fetch=_fetcher)
    assert await svc.refresh_latest() == 2
    latest = await svc.latest()
    assert latest["blue"]["sell"] == 1680 and "desconocida" not in latest
    # idempotent: second refresh updates, does not duplicate
    await svc.refresh_latest()
    assert len(await svc.series("blue", date(2026, 11, 1))) == 1


async def test_backfill_adds_missing_days_only(session: AsyncSession) -> None:
    svc = FxService(session, fetch=_fetcher)
    assert await svc.needs_backfill()
    assert await svc.backfill(("blue",)) == 2
    assert await svc.backfill(("blue",)) == 0
    assert not await svc.needs_backfill()


async def test_rate_on_uses_closest_previous_then_next(session: AsyncSession) -> None:
    svc = FxService(session, fetch=_fetcher)
    await svc.backfill(("blue",))
    assert await svc.rate_on(date(2026, 3, 15), "blue") == Decimal("1100")  # previous
    assert await svc.rate_on(date(2026, 7, 1), "blue", "buy") == Decimal("1200")
    assert await svc.rate_on(date(2025, 1, 1), "blue") == Decimal("1100")  # earliest known
    assert await svc.rate_on(date(2026, 3, 15), "oficial") is None


async def test_convert_usd_and_ars(session: AsyncSession) -> None:
    svc = FxService(session, fetch=_fetcher)
    await svc.backfill(("blue",))
    usd = await svc.convert(Decimal("10"), "USD", date(2026, 1, 5), "blue")
    assert usd["usd"] == 10 and usd["ars"] == 11000
    ars = await svc.convert(Decimal("1100"), "ARS", date(2026, 1, 5), "blue")
    assert ars["usd"] == 1.0 and ars["ars"] == 1100
    other = await svc.convert(Decimal("10"), "EUR", date(2026, 1, 5), "blue")
    assert other["usd"] is None and other["ars"] is None


async def test_settings_roundtrip(session: AsyncSession) -> None:
    svc = FxService(session)
    assert (await svc.get_settings())["rate_type"] == "blue"
    await svc.update_settings({"rate_type": "bolsa", "bogus": "x"})
    cfg = await svc.get_settings()
    assert cfg["rate_type"] == "bolsa" and "bogus" not in cfg


@pytest.mark.parametrize(
    ("first", "last", "verdict"),
    [
        ({"usd": 10, "ars": 10000}, {"usd": 10.1, "ars": 10100}, "flat"),
        ({"usd": 10, "ars": 10000}, {"usd": 12, "ars": 13000}, "real_up"),
        ({"usd": 10, "ars": 10000}, {"usd": 8, "ars": 8500}, "real_down"),
        ({"usd": 10, "ars": 10000}, {"usd": 10, "ars": 13000}, "fx_driven_up"),
        ({"usd": 10, "ars": 10000}, {"usd": 10, "ars": 7000}, "fx_driven_down"),
        ({"usd": 10, "ars": 10000}, {"usd": 12, "ars": 10000}, "real_up"),
        ({"usd": 0, "ars": 0}, {"usd": 1, "ars": 1}, "unknown"),
    ],
)
def test_analyze_move(first, last, verdict) -> None:
    assert analyze_move(first, last)["verdict"] == verdict
