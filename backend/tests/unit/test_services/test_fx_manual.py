"""Manual exchange rates, arbitrary currencies, base currency and opt-in providers."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.models.base import Base
from api.models.fx import FxRate
from api.services.fx_service import FxService
from core.exceptions import ToolUnavailableError, ValidationError
from core.offline import OfflineModeError

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)
DAY = date(2026, 11, 30)


@pytest.fixture()
async def session() -> AsyncGenerator[AsyncSession, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with _Session() as s:
        yield s
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


async def test_defaults_when_untouched_base_is_usd_and_providers_are_off(
    session: AsyncSession,
) -> None:
    cfg = await FxService(session).get_settings()
    assert cfg["base_currency"] == "USD"
    assert cfg["online_provider"] == "off"


async def test_manual_rate_converts_arbitrary_currency_to_usd_and_inverse(
    session: AsyncSession,
) -> None:
    svc = FxService(session)
    await svc.add_manual_rate(DAY, "EUR", "USD", Decimal("1.10"), "bank sheet")
    assert await svc.rate_between("EUR", "USD", DAY) == Decimal("1.10")
    inverse = await svc.rate_between("USD", "EUR", DAY)
    assert round(inverse, 4) == Decimal("0.9091")
    assert await svc.rate_between("EUR", "EUR", DAY) == 1


async def test_cross_rate_goes_through_usd(session: AsyncSession) -> None:
    svc = FxService(session)
    await svc.add_manual_rate(DAY, "EUR", "USD", Decimal("2"))
    await svc.add_manual_rate(DAY, "USD", "JPY", Decimal("150"))
    assert await svc.rate_between("EUR", "JPY", DAY) == Decimal("300")


async def test_manual_rate_is_replaced_for_same_day_and_pair(session: AsyncSession) -> None:
    svc = FxService(session)
    await svc.add_manual_rate(DAY, "EUR", "USD", Decimal("1.1"))
    await svc.add_manual_rate(DAY, "eur", "usd", Decimal("1.2"), "fix")
    rows = await svc.list_manual_rates()
    assert len(rows) == 1 and rows[0].rate == Decimal("1.2") and rows[0].source == "fix"


async def test_rate_uses_closest_earlier_day_then_later(session: AsyncSession) -> None:
    svc = FxService(session)
    await svc.add_manual_rate(date(2026, 1, 1), "EUR", "USD", Decimal("1"))
    await svc.add_manual_rate(date(2026, 6, 1), "EUR", "USD", Decimal("2"))
    assert await svc.rate_between("EUR", "USD", date(2026, 3, 1)) == Decimal("1")
    assert await svc.rate_between("EUR", "USD", date(2025, 1, 1)) == Decimal("1")
    assert await svc.rate_between("EUR", "USD", date(2026, 9, 1)) == Decimal("2")


@pytest.mark.parametrize(
    ("base", "quote", "rate"),
    [("EUR", "EUR", "1"), ("EU", "USD", "1"), ("EUR", "USD", "0"), ("E1R", "USD", "1")],
)
async def test_manual_rate_rejects_invalid_input(
    session: AsyncSession, base: str, quote: str, rate: str
) -> None:
    with pytest.raises(ValidationError):
        await FxService(session).add_manual_rate(DAY, base, quote, Decimal(rate))


async def test_manual_usd_ars_is_used_without_provider_data(session: AsyncSession) -> None:
    svc = FxService(session)
    await svc.add_manual_rate(DAY, "USD", "ARS", Decimal("1000"))
    out = await svc.convert(Decimal("50"), "USD", DAY, "blue")
    assert out["ars"] == 50000 and out["usd"] == 50
    out = await svc.convert(Decimal("50000"), "ARS", DAY, "blue")
    assert out["usd"] == 50


async def test_convert_reports_amount_in_configured_base_currency(session: AsyncSession) -> None:
    svc = FxService(session)
    await svc.add_manual_rate(DAY, "EUR", "USD", Decimal("2"))
    await svc.update_settings({"base_currency": "eur"})
    out = await svc.convert(Decimal("30"), "USD", DAY, "blue")
    assert out["base_currency"] == "EUR" and out["base"] == 15
    other = await svc.convert(Decimal("10"), "XYZ", DAY, "blue")
    assert other["usd"] is None and other["base"] is None


async def test_provider_data_is_used_for_usd_ars_when_no_manual_rate(
    session: AsyncSession,
) -> None:
    session.add(FxRate(rate_date=DAY, rate_type="blue", buy=900, sell=1000))
    await session.commit()
    out = await FxService(session).convert(Decimal("10"), "USD", DAY, "blue", "sell")
    assert out["ars"] == 10000


async def test_update_settings_rejects_unknown_provider(session: AsyncSession) -> None:
    with pytest.raises(ValidationError):
        await FxService(session).update_settings({"online_provider": "mystery"})


async def test_refresh_online_when_provider_off_raises_unavailable(session: AsyncSession) -> None:
    with pytest.raises(ToolUnavailableError):
        await FxService(session, fetch=lambda url: []).refresh_online()
    assert await FxService(session).online_enabled() is False


async def test_refresh_online_with_provider_on_fetches(session: AsyncSession) -> None:
    def fetch(url: str) -> list[dict]:
        return [{"casa": "blue", "compra": 1, "venta": 2, "fechaActualizacion": "2026-11-30T00:00:00Z"}]

    svc = FxService(session, fetch=fetch)
    await svc.update_settings({"online_provider": "dolarapi"})
    assert await svc.online_enabled() is True
    assert (await svc.refresh_online())["updated"] == 1


async def test_refresh_when_offline_mode_raises_even_with_provider_on(
    session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    svc = FxService(session, fetch=lambda url: [])
    await svc.update_settings({"online_provider": "dolarapi"})
    monkeypatch.setattr("core.offline.get_settings", lambda: type("S", (), {"OFFLINE_MODE": True})())
    assert await svc.online_enabled() is False
    with pytest.raises(OfflineModeError):
        await svc.refresh_online()
    with pytest.raises(OfflineModeError):
        await svc.backfill()


async def test_delete_manual_rate_removes_it_and_unknown_id_is_not_found(
    session: AsyncSession,
) -> None:
    from core.exceptions import NotFoundError

    svc = FxService(session)
    row = await svc.add_manual_rate(DAY, "EUR", "USD", Decimal("1.1"))
    await svc.delete_manual_rate(row.id)
    assert await svc.list_manual_rates() == []
    with pytest.raises(NotFoundError):
        await svc.delete_manual_rate(row.id)


async def test_currencies_lists_pivot_base_and_manual_pairs(session: AsyncSession) -> None:
    svc = FxService(session)
    await svc.add_manual_rate(DAY, "EUR", "JPY", Decimal("160"))
    assert await svc.currencies() == ["EUR", "JPY", "USD"]
