"""Unit tests for the ISO 4217 allow-list and the CurrencyCode schema type."""

from __future__ import annotations

import pytest
from pydantic import BaseModel, ValidationError

from api.schemas._types import CurrencyCode
from core.currencies import ISO_4217_CODES, is_valid_currency, normalize_currency


class _Model(BaseModel):
    currency: CurrencyCode


class TestCurrencies:
    def test_list_contains_the_app_currencies(self) -> None:
        for code in ("USD", "ARS", "EUR", "JPY", "GBP", "BRL", "MXN", "CLP", "UYU"):
            assert code in ISO_4217_CODES

    def test_normalize_uppercases_and_strips(self) -> None:
        assert normalize_currency(" ars ") == "ARS"

    def test_normalize_unknown_code_raises_clear_error(self) -> None:
        with pytest.raises(ValueError, match="not a valid ISO 4217"):
            normalize_currency("ZZZ")

    def test_is_valid_currency_rejects_garbage(self) -> None:
        assert not is_valid_currency("pesos")
        assert is_valid_currency("eur")

    def test_schema_type_normalizes_and_rejects(self) -> None:
        assert _Model(currency="usd").currency == "USD"
        with pytest.raises(ValidationError):
            _Model(currency="XXY")
