"""Stable keys for ``locations.kind`` and tolerant mapping of legacy translated texts."""

from __future__ import annotations

import unicodedata

LOCATION_KINDS: tuple[str, ...] = (
    "house", "room", "furniture", "shelf", "cabinet", "drawer", "box",
)

#: Texts saved before keys existed (translated labels in the 5 UI languages).
_LEGACY_ALIASES: dict[str, tuple[str, ...]] = {
    "house": ("casa", "maison", "haus"),
    "room": ("habitacion", "quarto", "piece", "raum"),
    "furniture": ("mueble", "movel", "meuble", "mobel"),
    "shelf": ("estante", "prateleira", "etagere", "regal"),
    "cabinet": ("armario", "armoire", "schrank"),
    "drawer": ("cajon", "gaveta", "tiroir", "schublade"),
    "box": ("caja", "caixa", "boite", "kiste"),
}
_ALIAS_TO_KEY: dict[str, str] = {
    alias: key for key, aliases in _LEGACY_ALIASES.items() for alias in aliases
}


def _simplify(text: str) -> str:
    decomposed = unicodedata.normalize("NFD", text.strip().lower())
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))


def normalize_location_kind(value: object) -> object:
    """Return the stable key for a known key/legacy text; custom text is kept as typed.

    Blank becomes ``None``. Never raises, so old rows and old clients keep working.
    """
    if value is None or not isinstance(value, str):
        return value
    clean = _simplify(value)
    if not clean:
        return None
    if clean in LOCATION_KINDS:
        return clean
    return _ALIAS_TO_KEY.get(clean, value.strip())
