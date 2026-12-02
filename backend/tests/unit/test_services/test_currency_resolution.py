"""Pure currency resolution for ambiguous symbols (no database)."""

from __future__ import annotations

import pytest

from api.services.currency_resolution import (
    default_dollar_currency,
    has_ambiguous_dollar,
    resolve_currency,
)


@pytest.mark.parametrize(
    ("text", "code", "source"),
    [
        ("US$ 59,99", "USD", "symbol"),
        ("AR$ 95.000", "ARS", "symbol"),
        ("R$ 120,00", "BRL", "symbol"),
        ("€ 49,90", "EUR", "symbol"),
        ("USD 20", "USD", "symbol"),
    ],
)
def test_unambiguous_markers_resolve_to_symbol(text, code, source) -> None:
    resolved = resolve_currency(text, configured_dollar="MXN")
    assert (resolved.code, resolved.source) == (code, source)
    assert resolved.assumed is False


def test_override_beats_everything() -> None:
    resolved = resolve_currency("US$ 5", override="clp", configured_dollar="MXN", hint="EUR")
    assert (resolved.code, resolved.source) == ("CLP", "override")


def test_jsonld_beats_hint_but_not_symbol() -> None:
    assert resolve_currency("$ 5", structured_currency="uyu", hint="ARS").source == "jsonld"
    assert resolve_currency("€ 5", structured_currency="uyu").code == "EUR"


@pytest.mark.parametrize("text", ["$95.000,00", "$ 1.299,99", "$1000"])
def test_bare_dollar_uses_setting_then_base_then_local(text) -> None:
    assert resolve_currency(text, configured_dollar="mxn").source == "setting"
    assert resolve_currency(text, configured_dollar="mxn").code == "MXN"
    by_base = resolve_currency(text, base_currency="CLP")
    assert (by_base.code, by_base.source, by_base.assumed) == ("CLP", "assumed", True)
    local = resolve_currency(text, base_currency="USD")
    assert (local.code, local.source) == ("ARS", "assumed")


def test_us_format_is_assumed_usd_only_without_a_setting_and_off_latam() -> None:
    assert resolve_currency("$59.99", domain="shop.example.com").code == "USD"
    assert resolve_currency("$59.99", domain="tienda.com.ar").code == "ARS"
    assert resolve_currency("$59.99", domain="x.mitiendanube.com").code == "ARS"
    assert resolve_currency("$59.99", configured_dollar="ARS", domain="shop.example.com").code == "ARS"


def test_no_symbol_and_no_hint_stays_undefined() -> None:
    resolved = resolve_currency("95000")
    assert (resolved.code, resolved.source) == (None, None)
    assert has_ambiguous_dollar("$ 5") and not has_ambiguous_dollar("US$ 5")


def test_default_dollar_currency_prefers_setting() -> None:
    assert default_dollar_currency("USD", "mxn") == "MXN"
    assert default_dollar_currency("EUR", None) == "EUR"
    assert default_dollar_currency(None, None) == "ARS"
