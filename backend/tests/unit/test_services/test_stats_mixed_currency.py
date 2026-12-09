"""Stats never add different currencies: ARS+USD rows are converted, unrated rows are reported."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest

from api.models.transaction import ItemTransaction
from api.schemas.stats import TimelinePeriod
from api.services.collection_stats_service import CollectionStatsService
from api.services.fx_service import FxService
from api.services.stats_service import StatsService
from api.services.transaction_service import TransactionService
from tests.unit.test_services.test_stats_service import (  # noqa: F401
    _add_item,
    _make_catalog_item,
    _make_collection,
    db_session,
    engine,
)

ARS_PER_USD = Decimal("1000")


@pytest.fixture
async def mixed(db_session):
    """One ARS item (30000 ARS = 30 USD) and one USD item (55 USD), manual USD->ARS rate."""
    await FxService(db_session).add_manual_rate(date(2020, 1, 1), "USD", "ARS", ARS_PER_USD)
    coll = await _make_collection(db_session)
    ci = await _make_catalog_item(db_session)
    ars = await _add_item(
        db_session, coll, ci, purchase_price=Decimal("30000"), purchase_currency="ARS",
        current_market_value=Decimal("60000"), current_value_currency="ARS",
    )
    usd = await _add_item(
        db_session, coll, ci, purchase_price=Decimal("55"), purchase_currency="USD",
        current_market_value=Decimal("66"), current_value_currency="USD",
    )
    return coll, ars, usd


async def test_dashboard_converts_ars_before_summing(db_session, mixed):
    dash = await StatsService(db_session).get_dashboard()
    assert dash.currency == "USD"
    assert dash.total_invested == Decimal("85")  # 30 + 55, not 30055
    assert dash.current_value == Decimal("126")  # 60 + 66
    assert dash.value_gain == Decimal("41")
    assert dash.roi_percentage == Decimal("48.24")  # 41 / 85
    assert dash.items_without_rate == 0


async def test_item_without_rate_is_excluded_and_counted(db_session):
    coll = await _make_collection(db_session)
    ci = await _make_catalog_item(db_session)
    await _add_item(db_session, coll, ci, purchase_price=Decimal("50"), purchase_currency="USD",
                    current_market_value=Decimal("75"), current_value_currency="USD")
    await _add_item(db_session, coll, ci, purchase_price=Decimal("9999"), purchase_currency="ARS")
    dash = await StatsService(db_session).get_dashboard()
    assert dash.total_invested == Decimal("50")
    assert dash.items_without_rate == 1
    assert dash.roi_percentage == Decimal("50")


async def test_roi_is_none_when_no_item_has_value(db_session):
    coll = await _make_collection(db_session)
    ci = await _make_catalog_item(db_session)
    await _add_item(db_session, coll, ci, purchase_price=Decimal("40"), purchase_currency="USD")
    dash = await StatsService(db_session).get_dashboard()
    assert dash.total_invested == Decimal("40")
    assert dash.current_value == Decimal("0")
    assert dash.roi_percentage is None  # not a fake -100%
    assert dash.valued_items == 0


async def test_roi_ignores_items_with_zero_or_missing_cost(db_session):
    coll = await _make_collection(db_session)
    ci = await _make_catalog_item(db_session)
    await _add_item(db_session, coll, ci, purchase_price=Decimal("0"), purchase_currency="USD",
                    current_market_value=Decimal("500"), current_value_currency="USD")
    await _add_item(db_session, coll, ci, current_market_value=Decimal("700"),
                    current_value_currency="USD")
    dash = await StatsService(db_session).get_dashboard()
    assert dash.roi_percentage is None
    assert dash.current_value == Decimal("1200")


async def test_display_currency_ars_converts_usd_rows(db_session, mixed):
    await FxService(db_session).update_settings({"base_currency": "ARS"})
    dash = await StatsService(db_session).get_dashboard()
    assert dash.currency == "ARS"
    assert dash.total_invested == Decimal("85000")


async def test_by_collection_and_category_use_converted_amounts(db_session, mixed):
    stats = StatsService(db_session)
    (entry,) = await stats.get_by_collection()
    assert entry.total_invested == Decimal("85")
    assert entry.current_value == Decimal("126")
    (cat,) = await stats.get_by_category()
    assert cat.current_value == Decimal("126") and cat.currency == "USD"


async def test_timeline_invested_is_converted(db_session):
    await FxService(db_session).add_manual_rate(date(2020, 1, 1), "USD", "ARS", ARS_PER_USD)
    coll = await _make_collection(db_session)
    ci = await _make_catalog_item(db_session)
    await _add_item(db_session, coll, ci, purchase_price=Decimal("20000"), purchase_currency="ARS",
                    acquisition_date=date(2024, 3, 5))
    await _add_item(db_session, coll, ci, purchase_price=Decimal("5"), purchase_currency="USD",
                    acquisition_date=date(2024, 3, 9))
    (entry,) = await StatsService(db_session).get_timeline(TimelinePeriod.MONTH)
    assert entry.invested == Decimal("25")


async def test_missing_currency_is_assumed_and_flagged(db_session):
    coll = await _make_collection(db_session)
    ci = await _make_catalog_item(db_session)
    item = await _add_item(db_session, coll, ci, purchase_price=Decimal("10"))
    item.purchase_currency = ""
    await db_session.commit()
    dash = await StatsService(db_session).get_dashboard()
    assert dash.total_invested == Decimal("10")
    assert dash.assumed_currency_items == 1


async def test_collection_panel_converts_and_reports_missing_rates(db_session, mixed):
    coll, ars, _usd = mixed
    ci = ars.catalog_item_id
    await _add_item(db_session, coll, ci, purchase_price=Decimal("7"), purchase_currency="EUR")
    stats = await CollectionStatsService(db_session).get_collection_stats(coll)
    assert stats.total_invested == 85.0
    assert stats.current_value == 126.0
    assert stats.items_without_rate == 1
    assert stats.currency == "USD"


async def test_item_investment_converts_each_transaction_currency(db_session, mixed):
    _coll, ars, _usd = mixed
    for kind, amount, cur in (("purchase", "20000", "ARS"), ("purchase", "5", "USD"),
                              ("sale", "2", "USD")):
        db_session.add(ItemTransaction(
            collection_item_id=ars.id, transaction_type=kind, transaction_date=date(2024, 1, 1),
            amount=Decimal(amount), currency=cur,
        ))
    await db_session.commit()
    inv = await TransactionService(db_session).get_investment(ars.id)
    assert inv.total_outflow == Decimal("25")
    assert inv.total_inflow == Decimal("2")
    assert inv.real_invested == Decimal("23")
    assert inv.current_market_value == Decimal("60")
    assert inv.incomplete is False
    assert inv.roi_percentage == Decimal("160.87")  # (60-23)/23


async def test_item_investment_flags_missing_rate_and_hides_roi(db_session, mixed):
    _coll, ars, _usd = mixed
    db_session.add(ItemTransaction(
        collection_item_id=ars.id, transaction_type="purchase", transaction_date=date(2024, 1, 1),
        amount=Decimal("5"), currency="EUR",
    ))
    await db_session.commit()
    inv = await TransactionService(db_session).get_investment(ars.id)
    assert inv.incomplete is True
    assert inv.roi_percentage is None
