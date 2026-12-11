"""Canonical region vocabulary (the codes the imported catalog already uses)."""

from __future__ import annotations

#: Canonical order; combinations are stored joined with '/' in this order. It is the
#: order most imported catalog rows already use ('JP/NA/PAL', 'NA/PAL/BR', 'JP/ASIA').
CANONICAL_REGIONS: tuple[str, ...] = (
    "JP", "NA", "PAL", "TW", "CN", "ASIA", "KR", "BR", "RU", "WORLD",
)

#: Legacy values of the copy form, mapped on read and on save.
LEGACY_REGION_ALIASES: dict[str, str] = {
    "NTSC-U": "NA",
    "NTSC-J": "JP",
    "NTSC-K": "KR",
    "NTSC-C": "CN",
    "REGION FREE": "WORLD",
    "REGION-FREE": "WORLD",
}

REGION_SEPARATOR = "/"


def _token_to_code(token: str) -> str | None:
    key = token.strip().upper()
    if key in CANONICAL_REGIONS:
        return key
    return LEGACY_REGION_ALIASES.get(key)


def normalize_region(value: str) -> str:
    """Return the canonical region string ('NA/PAL') or raise ``ValueError``.

    Separators '/', ',' and ';' are accepted. Legacy aliases are mapped, duplicates are
    removed and the codes are put in canonical order so equal sets store equally.
    """
    raw = value.replace(",", REGION_SEPARATOR).replace(";", REGION_SEPARATOR)
    tokens = [t for t in raw.split(REGION_SEPARATOR) if t.strip()]
    codes: set[str] = set()
    for token in tokens:
        code = _token_to_code(token)
        if code is None:
            allowed = ", ".join(CANONICAL_REGIONS)
            raise ValueError(f"'{token.strip()}' is not a valid region (use {allowed})")
        codes.add(code)
    return REGION_SEPARATOR.join(c for c in CANONICAL_REGIONS if c in codes)
