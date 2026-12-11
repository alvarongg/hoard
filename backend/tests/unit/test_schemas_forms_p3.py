"""Closed vocabularies and ISO currency validation for wishlist, prices and watches."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from api.schemas.accessory import AccessoryCreate
from api.schemas.price_history import PriceHistoryCreate
from api.schemas.price_import import PriceImportOptions
from api.schemas.price_watch import WatchCreate, WatchUpdate
from api.schemas.wishlist import (
    SightingCreate,
    SightingUpdate,
    WishlistItemCreate,
    WishlistItemUpdate,
)

ITEM_ID = "11111111-1111-1111-1111-111111111111"


class TestWishlistCondition:
    def test_create_with_item_condition_is_kept(self):
        data = WishlistItemCreate(
            collection_id=ITEM_ID, catalog_item_id=ITEM_ID, desired_condition="near_mint"
        )
        assert data.desired_condition == "near_mint"

    @pytest.mark.parametrize(
        ("legacy", "expected"),
        [("new", "sealed"), ("like_new", "mint"), ("acceptable", "fair"), ("GOOD", "good")],
    )
    def test_update_maps_legacy_values(self, legacy: str, expected: str):
        assert WishlistItemUpdate(desired_condition_min=legacy).desired_condition_min == expected

    def test_update_rejects_unknown_condition_with_clear_message(self):
        with pytest.raises(ValidationError, match="condition must be one of"):
            WishlistItemUpdate(desired_condition="shiny")

    def test_sighting_update_rejects_unknown_condition(self):
        with pytest.raises(ValidationError, match="condition must be one of"):
            SightingUpdate(condition="used-ish")

    def test_sighting_create_accepts_empty_condition(self):
        data = SightingCreate(wishlist_item_id=ITEM_ID, price=10)
        assert data.condition is None


class TestSightingContactMethod:
    @pytest.mark.parametrize("method", ["email", "phone", "message", "in_person"])
    def test_update_accepts_vocabulary(self, method: str):
        assert SightingUpdate(contact_method=method).contact_method == method

    def test_update_rejects_unknown_method(self):
        with pytest.raises(ValidationError, match="contact_method must be one of"):
            SightingUpdate(contact_method="pigeon")


class TestCurrencyCodes:
    def test_sighting_rejects_unknown_currency(self):
        with pytest.raises(ValidationError):
            SightingUpdate(currency="XX")

    @pytest.mark.parametrize("model", [WatchCreate, WatchUpdate])
    def test_watch_override_rejects_non_iso(self, model):
        extra = {"wishlist_item_id": ITEM_ID, "url": "https://shop.example/x"}
        kwargs = extra if model is WatchCreate else {}
        with pytest.raises(ValidationError):
            model(**kwargs, currency_override="QQQ")

    def test_watch_override_uppercases_valid_code(self):
        data = WatchCreate(
            wishlist_item_id=ITEM_ID, url="https://shop.example/x", currency_override="eur"
        )
        assert data.currency_override == "EUR"

    def test_watch_update_empty_override_clears(self):
        assert WatchUpdate(currency_override="").currency_override == ""

    def test_price_history_rejects_lowercase_garbage(self):
        with pytest.raises(ValidationError):
            PriceHistoryCreate(condition="cib", price=1, price_date="2026-01-01", currency="XX")

    def test_price_import_rejects_unknown_currency(self):
        with pytest.raises(ValidationError):
            PriceImportOptions(currency="ZZZ")

    def test_price_import_normalizes_lowercase(self):
        assert PriceImportOptions(currency="usd").currency == "USD"

    def test_accessory_rejects_unknown_currency(self):
        with pytest.raises(ValidationError):
            AccessoryCreate(name="Sleeves", currency="XX")
