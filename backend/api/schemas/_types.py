"""Shared Pydantic type aliases for schema definitions."""

from __future__ import annotations

from typing import Annotated

from pydantic import BeforeValidator

# Coerce PostgreSQL native UUID objects to str for cross-DB compatibility.
# PostgreSQL schema.sql uses native UUID columns, but ORM models use
# String(36). When reading from PostgreSQL, SQLAlchemy returns Python
# UUID objects that Pydantic's `str` type rejects. This validator
# converts any value to str before validation.
StrUUID = Annotated[str, BeforeValidator(str)]


def _normalize_barcode_input(value: object) -> str | None:
    """Canonicalize a barcode; blank becomes ``None``, junk is rejected."""
    from core.barcode import normalize_barcode

    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    code = normalize_barcode(str(value))
    if code is None:
        raise ValueError("barcode must be a valid EAN/UPC/ISBN code (6-32 digits)")
    return code


#: EAN-13 canonical barcode (UPC-A and ISBN-10 are converted on input).
Barcode = Annotated[str | None, BeforeValidator(_normalize_barcode_input)]


def _normalize_currency_input(value: object) -> str:
    from core.currencies import normalize_currency

    return normalize_currency(str(value))


#: Upper-cased ISO 4217 currency code; unknown codes are rejected (HTTP 422).
CurrencyCode = Annotated[str, BeforeValidator(_normalize_currency_input)]
