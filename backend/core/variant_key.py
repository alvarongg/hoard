"""Deterministic variant-group key for catalog items.

Two items share a key when they are the same product (same platform, same
normalised title, same edition/revision tags) and differ only by region,
country or language. The key never depends on those three.
"""

from __future__ import annotations

import hashlib
import re
import unicodedata

KEY_LENGTH = 40
_NON_WORD = re.compile(r"[^a-z0-9]+")
_TRAILING_PARENS = re.compile(r"(\s*\([^()]*\))+\s*$")
#: ``En,Fr,Zh-Hant,Pt-BR`` style language lists (also a single code).
_LANGUAGE_CODE = r"[A-Z][a-z]{1,2}(-[A-Za-z]{2,4})?"
_LANGUAGE_LIST = re.compile(rf"^{_LANGUAGE_CODE}(,{_LANGUAGE_CODE})*$")
_MADE_IN = re.compile(r"^made in ")
_REGION_WORDS = frozenset({
    "japan", "usa", "europe", "world", "asia", "korea", "china", "taiwan",
    "hong kong", "australia", "brazil", "canada", "france", "germany", "spain",
    "italy", "uk", "united kingdom", "russia", "netherlands", "sweden",
    "denmark", "norway", "finland", "portugal", "poland", "scandinavia",
    "latin america", "mexico", "greece", "austria", "switzerland", "ireland",
    "new zealand", "india", "israel", "turkey", "ukraine", "belgium", "na",
    "eu", "jp", "pal", "ntsc", "ntsc-j", "ntsc-u", "kr", "cn", "tw", "br",
    "south africa", "croatia", "czech", "hungary", "slovakia", "slovenia",
})


def _ascii_lower(text: str) -> str:
    folded = unicodedata.normalize("NFKD", text)
    return "".join(c for c in folded if not unicodedata.combining(c)).lower()


def normalize_title(title: str) -> str:
    """Lowercase, accent-free title without trailing ``(Region)`` groups."""
    stripped = _TRAILING_PARENS.sub("", title or "")
    folded = _ascii_lower(stripped or title or "").replace("&", " and ")
    return _NON_WORD.sub(" ", folded).strip()


def _is_locale_token(token: str) -> bool:
    lowered = _ascii_lower(token).strip()
    if _LANGUAGE_LIST.match(token.strip()):
        return True
    if _MADE_IN.match(lowered):
        return True
    words = re.sub(r"[^a-z ]+", " ", lowered).split()
    cleaned = " ".join(words)
    if cleaned in _REGION_WORDS:
        return True
    return bool(words) and all(w in _REGION_WORDS for w in words) and len(words) <= 3


def normalize_edition(variation: str | None) -> str:
    """Edition tags of ``variation`` once region/language tokens are dropped."""
    if not variation:
        return ""
    tokens = [t.strip() for t in variation.split(",") if t.strip()]
    kept = sorted(
        _NON_WORD.sub(" ", _ascii_lower(t)).strip()
        for t in tokens if not _is_locale_token(t)
    )
    return "|".join(t for t in kept if t)


def compute_variant_key(
    platform: str | None,
    title: str,
    variation: str | None = None,
    is_limited_edition: bool = False,
    catalog_id: str | None = None,
) -> str:
    """Return a stable 40-hex key; region, country and language are ignored."""
    scope = _ascii_lower(platform or "") or (catalog_id or "")
    parts = (
        scope,
        normalize_title(title),
        normalize_edition(variation),
        "ltd" if is_limited_edition else "",
    )
    return hashlib.sha1("\x1f".join(parts).encode()).hexdigest()[:KEY_LENGTH]


def item_variant_key(
    catalog_id: object,
    title: str,
    variation: str | None,
    is_limited_edition: bool,
    custom_fields: dict | None,
) -> str:
    """Key of a stored item: platform from ``custom_fields`` else its catalog."""
    platform = (custom_fields or {}).get("platform")
    return compute_variant_key(
        platform if isinstance(platform, str) else None,
        title, variation, is_limited_edition, str(catalog_id or ""),
    )
