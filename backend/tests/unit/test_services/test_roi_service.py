"""Unit tests for RoiService and its CSV export."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from decimal import Decimal

import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.models.base import Base
from api.models.price_history import CatalogPriceHistory
from api.services.currency_adapter import CurrencyConverter
from api.services.roi_csv import roi_report_csv
from api.services.roi_service import RoiService
from tests.report_seed import add_fx, add_item, add_tx, make_collection_with_catalog


@pytest.fixture()
async def db() -> AsyncGenerator[AsyncSession, None]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    async with factory() as session:
        yield session
    await engine.dispose()


async def test_cost_includes_shipping_tax_and_fees(db):
    coll, cat = await make_collection_with_catalog(db)
    item = await add_item(db, coll, cat, current_market_value=Decimal("150"))
    await add_tx(db, item.id, "purchase", "100", shipping_cost=Decimal("10"),
                 tax_amount=Decimal("5"), other_fees=Decimal("5"))
    report = await RoiService(db).report()
    row = report.items[0]
    assert row.cost == Decimal("120.00")
    assert row.unrealized_pnl == Decimal("30.00")
    assert row.roi_percentage == Decimal("25.00")
    assert row.status == "held"


async def test_sold_item_realizes_net_of_seller_costs(db):
    coll, cat = await make_collection_with_catalog(db)
    item = await add_item(db, coll, cat, current_market_value=Decimal("500"))
    await add_tx(db, item.id, "purchase", "100")
    await add_tx(db, item.id, "sale", "180", other_fees=Decimal("20"))
    report = await RoiService(db).report()
    row = report.items[0]
    assert row.status == "sold"
    assert row.proceeds == Decimal("160.00")
    assert row.realized_pnl == Decimal("60.00")
    assert row.current_value is None
    assert report.total.realized_pnl == Decimal("60.00")
    assert report.total.unrealized_pnl == Decimal("0.00")
    assert report.total.realized_roi_percentage == Decimal("60.00")


async def test_purchase_price_used_when_no_purchase_transaction(db):
    coll, cat = await make_collection_with_catalog(db)
    await add_item(db, coll, cat, purchase_price=Decimal("50"),
                   current_market_value=Decimal("40"))
    report = await RoiService(db).report()
    assert report.items[0].cost == Decimal("50.00")
    assert report.items[0].unrealized_pnl == Decimal("-10.00")


async def test_latest_catalog_price_used_when_item_has_no_value(db):
    coll, cat = await make_collection_with_catalog(db)
    item = await add_item(db, coll, cat, purchase_price=Decimal("20"))
    db.add(CatalogPriceHistory(
        catalog_item_id=item.catalog_item_id, condition="good", is_complete=True,
        price=Decimal("30"), currency="USD", price_date=__import__("datetime").date(2025, 1, 1),
    ))
    await db.commit()
    report = await RoiService(db).report()
    assert report.items[0].current_value == Decimal("30.00")


async def test_totals_and_groups_split_by_collection_and_category(db):
    coll_a, cat = await make_collection_with_catalog(db, "A")
    coll_b, _ = await make_collection_with_catalog(db, "B")
    await add_item(db, coll_a, cat, purchase_price=Decimal("100"),
                   current_market_value=Decimal("200"))
    await add_item(db, coll_b, cat, purchase_price=Decimal("100"),
                   current_market_value=Decimal("100"))
    report = await RoiService(db).report()
    assert report.total.roi_percentage == Decimal("50.00")
    groups = {g.group_name: g for g in report.by_collection}
    assert groups["A"].roi_percentage == Decimal("100.00")
    assert groups["B"].roi_percentage == Decimal("0.00")
    assert report.by_category[0].group_name == "Consoles"


async def test_filter_by_collection(db):
    coll_a, cat = await make_collection_with_catalog(db, "A")
    coll_b, _ = await make_collection_with_catalog(db, "B")
    await add_item(db, coll_a, cat, purchase_price=Decimal("10"))
    await add_item(db, coll_b, cat, purchase_price=Decimal("10"))
    report = await RoiService(db).report(collection_id=coll_a)
    assert len(report.items) == 1


async def test_ars_amounts_converted_with_fx_rate(db):
    coll, cat = await make_collection_with_catalog(db)
    await add_fx(db, "1000")
    item = await add_item(db, coll, cat, current_market_value=Decimal("200"))
    await add_tx(db, item.id, "purchase", "100000", currency="ARS")
    report = await RoiService(db).report()
    assert report.items[0].cost == Decimal("100.00")
    assert report.items[0].roi_percentage == Decimal("100.00")


async def test_report_in_ars_converts_usd_values(db):
    coll, cat = await make_collection_with_catalog(db)
    await add_fx(db, "1000")
    await add_item(db, coll, cat, purchase_price=Decimal("10"),
                   current_market_value=Decimal("20"))
    report = await RoiService(db, CurrencyConverter(db, "ARS")).report()
    assert report.currency == "ARS"
    assert report.items[0].cost == Decimal("10000.00")


async def test_unconvertible_amount_marks_item_incomplete_and_excludes_it(db):
    coll, cat = await make_collection_with_catalog(db)
    item = await add_item(db, coll, cat, current_market_value=Decimal("10"))
    await add_tx(db, item.id, "purchase", "100", currency="ARS")  # no FX rate stored
    report = await RoiService(db).report()
    assert report.items[0].incomplete is True
    assert report.incomplete_items == 1
    assert report.total.item_count == 0


async def test_empty_database_gives_empty_report(db):
    report = await RoiService(db).report()
    assert report.items == []
    assert report.total.roi_percentage is None


async def test_csv_has_header_item_rows_and_total_and_escapes_formulas(db):
    coll, cat = await make_collection_with_catalog(db)
    item = await add_item(db, coll, cat, title="=HYPERLINK(1)", purchase_price=Decimal("10"))
    report = await RoiService(db).report()
    lines = roi_report_csv(report).strip().splitlines()
    assert lines[0].startswith("collection,category,item")
    assert lines[1].split(",")[2] == "'=HYPERLINK(1)"
    assert lines[-1].startswith("TOTAL")
    assert item.id
