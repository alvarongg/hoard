"""Parse price and stock text scraped from shop pages (AR/US/EU formats)."""

from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation
from urllib.parse import urlparse

_NUM = re.compile(r"\d[\d.,\s\u00a0\u202f]*\d|\d")

_CURRENCY_MARKERS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"u\$s|us\$|usd|u\$d|dolar", re.I), "USD"),
    (re.compile(r"ar\$|ars|peso", re.I), "ARS"),
    (re.compile(r"€|eur", re.I), "EUR"),
    (re.compile(r"£|gbp", re.I), "GBP"),
    (re.compile(r"¥|円|jpy|yen", re.I), "JPY"),
    (re.compile(r"r\$|brl", re.I), "BRL"),
    (re.compile(r"\bmxn\b|\bmx\$|\bmex\$", re.I), "MXN"),
    (re.compile(r"\bclp\b|\bcl\$", re.I), "CLP"),
    (re.compile(r"\bcop\b|\bcol\$", re.I), "COP"),
    (re.compile(r"\buyu\b|\$u\b|\buy\$", re.I), "UYU"),
    (re.compile(r"\bcad\b|\bca\$|\bc\$", re.I), "CAD"),
    (re.compile(r"\baud\b|\bau\$|\ba\$", re.I), "AUD"),
]

def domain_of(url: str) -> str:
    host = (urlparse(url).hostname or "").lower()
    return host[4:] if host.startswith("www.") else host


def default_currency_for(domain: str) -> str | None:
    """Best guess for a bare ``$`` on a given shop."""
    d = domain.lower()
    if d.endswith(".ar") or "mercadolibre.com.ar" in d or "mercadolibre.com" == d:
        return "ARS"
    if "mercadolivre" in d:
        return "BRL"
    if "zenmarket" in d or d.endswith(".jp"):
        return "JPY"
    if d.startswith("amazon.") or d.startswith("ebay.") or "facebook.com" in d:
        return "USD"
    return None


NUMBER_FORMATS = ("auto", "eu", "us")  # eu = 1.234,56  us = 1,234.56
_FORMAT_SEPARATORS = {"eu": (".", ","), "us": (",", ".")}  # (thousands, decimal)


def _to_decimal(raw: str, number_format: str = "auto") -> Decimal | None:
    s = re.sub(r"[\s\u00a0\u202f]", "", raw)
    if not s:
        return None
    if number_format in _FORMAT_SEPARATORS:
        thousands, decimal_sep = _FORMAT_SEPARATORS[number_format]
        s = s.replace(thousands, "").replace(decimal_sep, ".")
    elif "," in s and "." in s:
        decimal_sep = "," if s.rfind(",") > s.rfind(".") else "."
        thousands = "." if decimal_sep == "," else ","
        s = s.replace(thousands, "").replace(decimal_sep, ".")
    elif "," in s or "." in s:
        sep = "," if "," in s else "."
        parts = s.split(sep)
        if len(parts) > 2 or len(parts[-1]) == 3:
            s = "".join(parts)  # thousands separator(s)
        else:
            s = ".".join(parts)  # decimal separator
    try:
        return Decimal(s)
    except InvalidOperation:
        return None


def detect_currency(text: str | None) -> str | None:
    """Currency code named by a symbol or code in ``text`` (None when there is none)."""
    for pattern, code in _CURRENCY_MARKERS:
        if text and pattern.search(text):
            return code
    return None


def parse_price(
    text: str | None,
    currency_hint: str | None = None,
    number_format: str = "auto",
    forced_currency: str | None = None,
) -> tuple[Decimal, str | None] | None:
    """Return ``(amount, currency)``.

    The currency is ``forced_currency`` (manual override) when given, else the one the
    text names, else ``currency_hint``. ``number_format`` fixes the separators
    (``eu`` 1.234,56 / ``us`` 1,234.56) instead of guessing them.
    """
    if not text:
        return None
    match = _NUM.search(text)
    if not match:
        return None
    amount = _to_decimal(match.group(0), number_format)
    if amount is None or amount < 0:
        return None
    return amount, forced_currency or detect_currency(text) or currency_hint


def parse_stock(text: str | None) -> bool | None:
    """True/False when the text says so, else None (unknown). See ``stock_parse``."""
    from api.services.stock_parse import read_stock

    return read_stock(text).in_stock
