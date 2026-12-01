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

_OUT_OF_STOCK = re.compile(
    r"agotad|sin stock|sin existencias|no disponible|sold out|out of stock|unavailable|"
    r"currently unavailable|esgotad|indisponível|sin unidades|no hay stock|在庫なし|売り切れ",
    re.I,
)
_IN_STOCK = re.compile(
    r"en stock|disponible|in stock|add to cart|agregar al carrito|comprar|quedan|"
    r"última unidad|ultima unidad|available|em estoque|在庫あり|カートに入れる|only \d+ left",
    re.I,
)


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


def _to_decimal(raw: str) -> Decimal | None:
    s = re.sub(r"[\s\u00a0\u202f]", "", raw)
    if not s:
        return None
    if "," in s and "." in s:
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


def parse_price(
    text: str | None, currency_hint: str | None = None
) -> tuple[Decimal, str | None] | None:
    """Return ``(amount, currency)``; currency falls back to ``currency_hint``."""
    if not text:
        return None
    match = _NUM.search(text)
    if not match:
        return None
    amount = _to_decimal(match.group(0))
    if amount is None or amount < 0:
        return None
    currency = None
    for pattern, code in _CURRENCY_MARKERS:
        if pattern.search(text):
            currency = code
            break
    return amount, currency or currency_hint


def parse_stock(text: str | None) -> bool | None:
    """True/False when the text says so, else None (unknown)."""
    if not text:
        return None
    if _OUT_OF_STOCK.search(text):
        return False
    if _IN_STOCK.search(text):
        return True
    return None
