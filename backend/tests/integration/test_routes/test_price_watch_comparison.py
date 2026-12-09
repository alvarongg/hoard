"""Shop price vs PriceCharting price of the same condition."""

# ruff: noqa: F811
from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

from api.models.fx import FxManualRate
from api.models.price_history import CatalogPriceHistory
from api.models.wishlist import WishlistItem
from tests.integration.test_routes.test_price_watches import (  # noqa: F401  (fixtures)
    _create,
    _Session,
    client,
    ids,
)

URL = "/api/price-watches"


async def _read(client, watch_id, text, **extra):
    r = await client.post(
        f"/api/extension/watches/{watch_id}/observations", json={"price_text": text, **extra}
    )
    assert r.status_code == 201, r.text


async def _reference(wl: str, key: str, price: str, days_ago: int = 0) -> None:
    async with _Session() as s:
        item_id = (await s.get(WishlistItem, wl)).catalog_item_id
        s.add(CatalogPriceHistory(
            catalog_item_id=item_id, condition=key, is_complete=key != "loose",
            price=Decimal(price), currency="USD", source="PriceCharting",
            source_url="https://www.pricecharting.com/game/x",
            price_date=date.today() - timedelta(days=days_ago),
        ))
        await s.commit()


async def _set(client, watch_id, **body):
    r = await client.put(f"{URL}/{watch_id}", json=body)
    assert r.status_code == 200, r.text
    return r.json()


async def _cmp(client, watch_id):
    return (await client.get(f"{URL}/{watch_id}/comparison")).json()


async def test_comparison_without_condition_asks_for_it(client, ids) -> None:
    w = await _create(client, ids["wl"])
    assert (await _cmp(client, w["id"]))["status"] == "no_condition"


async def test_update_sets_and_clears_condition_without_dropping_readings(client, ids) -> None:
    w = await _create(client, ids["wl"])
    await _read(client, w["id"], "US$ 40.00")
    edited = await _set(client, w["id"], item_condition="used", item_completeness="loose")
    assert edited["item_condition"] == "used" and edited["last_price"] is not None
    cleared = await _set(client, w["id"], item_condition="", item_completeness="")
    assert cleared["item_condition"] is None and cleared["comparison"]["status"] == "no_condition"


async def test_update_rejects_unknown_condition(client, ids) -> None:
    w = await _create(client, ids["wl"])
    bad = await client.put(f"{URL}/{w['id']}", json={"item_condition": "mint"})
    assert bad.status_code == 422
    bad = await client.put(f"{URL}/{w['id']}", json={"item_completeness": "half"})
    assert bad.status_code == 422


async def test_comparison_below_reference_gives_negative_percentage(client, ids) -> None:
    w = await _create(client, ids["wl"])
    await _read(client, w["id"], "US$ 44.00")
    await _reference(ids["wl"], "loose", "50.00")
    got = await _set(client, w["id"], item_condition="used", item_completeness="loose")
    cmp = got["comparison"]
    assert cmp["status"] == "ok" and cmp["key"] == "loose"
    assert cmp["verdict"] == "below" and cmp["pct"] == -12.0 and cmp["delta_usd"] == -6.0
    assert cmp["reference_price"] == 50.0 and cmp["reference_stale"] is False


async def test_comparison_above_and_match_within_tolerance(client, ids) -> None:
    w = await _create(client, ids["wl"])
    await _reference(ids["wl"], "cib", "100.00")
    await _set(client, w["id"], item_condition="used", item_completeness="complete")
    await _read(client, w["id"], "US$ 103.00")
    assert (await _cmp(client, w["id"]))["verdict"] == "match"
    await _read(client, w["id"], "US$ 130.00")
    above = await _cmp(client, w["id"])
    assert above["verdict"] == "above" and above["pct"] == 30.0


async def test_tolerance_is_configurable(client, ids) -> None:
    w = await _create(client, ids["wl"])
    await _reference(ids["wl"], "new", "100.00")
    await _set(client, w["id"], item_condition="sealed")
    await _read(client, w["id"], "US$ 108.00")
    assert (await _cmp(client, w["id"]))["verdict"] == "above"
    put = await client.put(f"{URL}/compare-settings", json={"tolerance_pct": 10})
    assert put.json() == {"tolerance_pct": 10.0}
    assert (await client.get(f"{URL}/compare-settings")).json()["tolerance_pct"] == 10.0
    assert (await _cmp(client, w["id"]))["verdict"] == "match"
    assert (await client.put(f"{URL}/compare-settings", json={"tolerance_pct": -1})).status_code == 422


async def test_comparison_without_pricecharting_reading_does_not_invent_price(client, ids) -> None:
    w = await _create(client, ids["wl"])
    await _read(client, w["id"], "US$ 44.00")
    await _reference(ids["wl"], "cib", "50.00")  # other condition only
    got = await _set(client, w["id"], item_condition="graded")
    assert got["comparison"]["status"] == "no_reference"
    assert "reference_price" not in got["comparison"]


async def test_comparison_without_shop_price(client, ids) -> None:
    w = await _create(client, ids["wl"])
    got = await _set(client, w["id"], item_condition="sealed")
    assert got["comparison"]["status"] == "no_price"


async def test_comparison_converts_other_currency_with_manual_rate(client, ids) -> None:
    w = await _create(client, ids["wl"])
    async with _Session() as s:
        s.add(FxManualRate(base="EUR", quote="USD", rate=Decimal("1.10"), rate_date=date.today()))
        await s.commit()
    await _reference(ids["wl"], "loose", "110.00")
    await _set(client, w["id"], item_condition="used", item_completeness="loose")
    await _read(client, w["id"], "€ 100,00")
    cmp = await _cmp(client, w["id"])
    assert cmp["web_currency"] == "EUR" and cmp["web_price_usd"] == 110.0
    assert cmp["verdict"] == "match"


async def test_comparison_without_fx_rate_reports_no_fx(client, ids) -> None:
    w = await _create(client, ids["wl"])
    await _reference(ids["wl"], "loose", "110.00")
    await _set(client, w["id"], item_condition="used", item_completeness="loose")
    await _read(client, w["id"], "£ 100.00")
    assert (await _cmp(client, w["id"]))["status"] == "no_fx"


async def test_old_reference_is_flagged_stale_with_its_date(client, ids) -> None:
    w = await _create(client, ids["wl"])
    await _reference(ids["wl"], "loose", "50.00", days_ago=45)
    await _set(client, w["id"], item_condition="used", item_completeness="loose")
    await _read(client, w["id"], "US$ 50.00")
    cmp = await _cmp(client, w["id"])
    assert cmp["reference_stale"] is True and cmp["reference_age_days"] == 45


async def test_latest_reference_row_wins(client, ids) -> None:
    w = await _create(client, ids["wl"])
    await _reference(ids["wl"], "loose", "80.00", days_ago=10)
    await _reference(ids["wl"], "loose", "50.00", days_ago=1)
    await _set(client, w["id"], item_condition="used", item_completeness="loose")
    await _read(client, w["id"], "US$ 50.00")
    assert (await _cmp(client, w["id"]))["reference_price"] == 50.0


async def test_suggestion_from_shop_text_is_returned_but_not_saved(client, ids) -> None:
    w = await _create(client, ids["wl"])
    await _set(client, w["id"], label="Zelda II usado sin caja")
    listed = (await client.get(f"{URL}?wishlist_item_id={ids['wl']}")).json()[0]
    assert listed["condition_suggestion"] == {"condition": "used", "completeness": "loose"}
    assert listed["item_condition"] is None
