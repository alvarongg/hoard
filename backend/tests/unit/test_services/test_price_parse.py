from decimal import Decimal

import pytest

from api.services.price_parse import (
    default_currency_for,
    domain_of,
    parse_price,
    parse_stock,
)


@pytest.mark.parametrize(
    ("text", "hint", "expected"),
    [
        ("US$ 1.299,99", None, (Decimal("1299.99"), "USD")),
        ("$ 1,299.99", "USD", (Decimal("1299.99"), "USD")),
        ("$ 45.000", "ARS", (Decimal("45000"), "ARS")),
        ("$45.000,50", "ARS", (Decimal("45000.50"), "ARS")),
        ("12,50 €", None, (Decimal("12.50"), "EUR")),
        ("¥1,980", None, (Decimal("1980"), "JPY")),
        ("U$S 25", None, (Decimal("25"), "USD")),
        ("AR$ 1.234.567", None, (Decimal("1234567"), "ARS")),
        ("Price: 19.99", "USD", (Decimal("19.99"), "USD")),
        ("1 299,00 EUR", None, (Decimal("1299.00"), "EUR")),
        ("$ 5", None, (Decimal("5"), None)),
    ],
)
def test_parse_price(text, hint, expected) -> None:
    assert parse_price(text, hint) == expected


@pytest.mark.parametrize("text", [None, "", "gratis", "sin precio"])
def test_parse_price_none(text) -> None:
    assert parse_price(text) is None


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Agotado", False), ("Sin stock", False), ("Currently unavailable", False),
        ("Sold out", False), ("Disponible", True), ("In Stock", True),
        ("Only 2 left in stock", True), ("¡Última unidad!", True),
        ("Envío gratis", None), (None, None), ("", None),
    ],
)
def test_parse_stock(text, expected) -> None:
    assert parse_stock(text) is expected


def test_domain_helpers() -> None:
    assert domain_of("https://www.ebay.com/itm/123?x=1") == "ebay.com"
    assert domain_of("not a url") == ""
    assert default_currency_for("articulo.mercadolibre.com.ar") == "ARS"
    assert default_currency_for("amazon.com") == "USD"
    assert default_currency_for("zenmarket.jp") == "JPY"
    assert default_currency_for("unknown.example") is None


@pytest.mark.parametrize(
    ("text", "code"),
    [
        ("MXN $1,299.00", "MXN"), ("MX$ 500", "MXN"), ("CLP 12.990", "CLP"),
        ("COP 85.000", "COP"), ("UYU 1.250,50", "UYU"), ("CAD 19.99", "CAD"),
        ("C$ 19.99", "CAD"), ("AUD 24.50", "AUD"), ("A$24.50", "AUD"),
    ],
)
def test_more_currencies_are_recognised(text: str, code: str) -> None:
    got = parse_price(text, None)
    assert got is not None and got[1] == code


def test_words_do_not_trigger_currency_codes() -> None:
    assert parse_price("copy 15", None) == (Decimal("15"), None)
    assert parse_price("cada 15", None) == (Decimal("15"), None)
