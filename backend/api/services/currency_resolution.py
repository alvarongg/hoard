"""Decide which currency a scraped price text is in (deterministic and visible).

Order, first match wins; the winning step is stored as ``currency_source``:

1. ``override``: the currency fixed by hand on the watch.
2. ``symbol``: an unambiguous code/symbol in the text (US$, USD, AR$, R$, €, ...).
3. ``jsonld``: ``priceCurrency`` of the page's structured data / meta tags.
4. ``hint``: the store's default currency (``currency_hint`` of the watch).
5. A bare ``$`` is ambiguous (ARS, USD, MXN, CLP, COP...). It takes the setting
   "currency represented by the $ symbol" (``setting``) or, when nobody set it, an
   assumption (``assumed``) from the number format, the store domain and the app's
   base currency. The number format only decides the assumption, never overrides a
   setting.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from api.services.price_parse import detect_currency

SOURCE_OVERRIDE = "override"
SOURCE_SYMBOL = "symbol"
SOURCE_JSONLD = "jsonld"
SOURCE_HINT = "hint"
SOURCE_SETTING = "setting"
SOURCE_ASSUMED = "assumed"
#: Sources that are a guess about an ambiguous symbol (shown as "assumed currency").
ASSUMED_SOURCES = frozenset({SOURCE_SETTING, SOURCE_ASSUMED})
LOCAL_FALLBACK_CURRENCY = "ARS"
_BARE_DOLLAR = re.compile(r"\$")
_US_DECIMALS = re.compile(r"\d\.\d{1,2}(?!\d)")  # 59.99
_US_THOUSANDS = re.compile(r"\d,\d{3}\.\d")  # 1,299.99
_LATAM_TLDS = (".ar", ".mx", ".cl", ".co", ".uy", ".pe", ".br")
_LATAM_PLATFORMS = ("mitiendanube.com", "tiendanube.com", "mercadolibre.", "mercadoshops.")


@dataclass(frozen=True)
class ResolvedCurrency:
    code: str | None
    source: str | None

    @property
    def assumed(self) -> bool:
        return self.source in ASSUMED_SOURCES


def has_ambiguous_dollar(text: str | None) -> bool:
    """True when the text has a ``$`` that no unambiguous marker explains."""
    return bool(text) and bool(_BARE_DOLLAR.search(text or "")) and detect_currency(text) is None


def looks_us_format(text: str | None) -> bool:
    """``59.99`` / ``1,299.99``: a US-style number, weak evidence for USD."""
    return bool(text) and bool(_US_DECIMALS.search(text or "") or _US_THOUSANDS.search(text or ""))


def _is_latam_store(domain: str | None) -> bool:
    d = (domain or "").lower()
    return d.endswith(_LATAM_TLDS) or any(p in d for p in _LATAM_PLATFORMS)


def default_dollar_currency(base_currency: str | None, configured: str | None) -> str:
    """Currency a bare ``$`` stands for when nothing else says: setting, else local base."""
    if configured:
        return configured.upper()
    if base_currency and base_currency.upper() != "USD":
        return base_currency.upper()
    return LOCAL_FALLBACK_CURRENCY


def resolve_currency(
    text: str | None,
    *,
    override: str | None = None,
    structured_currency: str | None = None,
    hint: str | None = None,
    configured_dollar: str | None = None,
    base_currency: str | None = None,
    domain: str | None = None,
) -> ResolvedCurrency:
    """Resolve the currency of ``text`` (see the module docstring for the order)."""
    if override:
        return ResolvedCurrency(override.upper(), SOURCE_OVERRIDE)
    detected = detect_currency(text)
    if detected:
        return ResolvedCurrency(detected, SOURCE_SYMBOL)
    if structured_currency:
        return ResolvedCurrency(structured_currency.upper(), SOURCE_JSONLD)
    if hint:
        return ResolvedCurrency(hint.upper(), SOURCE_HINT)
    if not has_ambiguous_dollar(text):
        return ResolvedCurrency(None, None)
    if configured_dollar:
        return ResolvedCurrency(configured_dollar.upper(), SOURCE_SETTING)
    if looks_us_format(text) and not _is_latam_store(domain):
        return ResolvedCurrency("USD", SOURCE_ASSUMED)
    return ResolvedCurrency(default_dollar_currency(base_currency, None), SOURCE_ASSUMED)
