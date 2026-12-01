"""Barcode normalization (EAN-13 / UPC-A / EAN-8 / ISBN-10 / ISBN-13).

Every code is reduced to digits and mapped to a canonical form so that the
same product matches regardless of how the code was typed or scanned:

* UPC-A (12 digits) -> EAN-13 with a leading ``0``.
* ISBN-10 -> ISBN-13 (``978`` prefix, recomputed check digit).
* EAN-13, EAN-8 and other lengths are kept as digits.
"""

from __future__ import annotations

import re

_NON_ALNUM = re.compile(r"[^0-9Xx]")
EAN13_LENGTH = 13
UPC_A_LENGTH = 12
ISBN10_LENGTH = 10
MIN_CODE_LENGTH = 6
MAX_CODE_LENGTH = 32
ISBN_PREFIX = "978"


def ean13_check_digit(first12: str) -> str:
    """Return the EAN-13 check digit for the first 12 digits."""
    total = sum(int(d) * (3 if i % 2 else 1) for i, d in enumerate(first12))
    return str((10 - total % 10) % 10)


def isbn10_is_valid(code: str) -> bool:
    """Check the ISBN-10 weighted checksum (last char may be ``X``)."""
    if len(code) != ISBN10_LENGTH or not re.fullmatch(r"\d{9}[\dXx]", code):
        return False
    total = 0
    for position, char in enumerate(code):
        value = 10 if char in "Xx" else int(char)
        total += value * (ISBN10_LENGTH - position)
    return total % 11 == 0


def isbn10_to_isbn13(code: str) -> str:
    """Convert a (valid) ISBN-10 to its ISBN-13 form."""
    body = ISBN_PREFIX + code[:9]
    return body + ean13_check_digit(body)


def normalize_barcode(raw: str | None) -> str | None:
    """Return the canonical barcode or ``None`` when ``raw`` is not usable."""
    if raw is None:
        return None
    cleaned = _NON_ALNUM.sub("", raw.strip())
    if not (MIN_CODE_LENGTH <= len(cleaned) <= MAX_CODE_LENGTH):
        return None
    if len(cleaned) == ISBN10_LENGTH and isbn10_is_valid(cleaned):
        return isbn10_to_isbn13(cleaned)
    if not cleaned.isdigit():
        return None
    if len(cleaned) == UPC_A_LENGTH:
        return "0" + cleaned
    return cleaned


def barcode_candidates(raw: str | None) -> list[str]:
    """Every stored spelling that may match ``raw`` (canonical first).

    Legacy ``upc``/``ean``/``isbn`` columns hold whatever was imported, so the
    lookup also tries the 12-digit UPC-A and the ISBN-10 spelling.
    """
    canonical = normalize_barcode(raw)
    if canonical is None:
        return []
    candidates = [canonical]
    if len(canonical) == EAN13_LENGTH and canonical.startswith("0"):
        candidates.append(canonical[1:])
    if len(canonical) == EAN13_LENGTH and canonical.startswith(ISBN_PREFIX):
        candidates.append(_isbn13_to_isbn10(canonical))
    return candidates


def _isbn13_to_isbn10(code: str) -> str:
    body = code[3:12]
    total = sum(int(d) * (10 - i) for i, d in enumerate(body))
    check = (11 - total % 11) % 11
    return body + ("X" if check == 10 else str(check))
