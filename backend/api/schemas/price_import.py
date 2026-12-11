"""Schemas for importing prices from a local CSV/JSON file."""

from __future__ import annotations

from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from api.schemas._types import CurrencyCode

IMPORT_FIELDS = (
    "item_id", "ean", "upc", "sku", "isbn", "name",
    "price", "currency", "condition", "price_date", "is_complete", "source", "region", "notes",
)  # fmt: skip


class PriceImportOptions(BaseModel):
    """How to read the file: column per field, defaults and duplicate policy."""

    mapping: dict[str, str] = Field(
        default_factory=dict, description="Field name -> column/key name in the file"
    )
    currency: CurrencyCode = Field("USD", min_length=3, max_length=3)
    condition: str = Field("good", min_length=1, max_length=50)
    is_complete: bool = True
    source: str | None = Field(None, max_length=200)
    catalog_id: str | None = Field(None, description="Restrict name matching to one catalog")
    on_duplicate: Literal["skip", "update"] = "skip"


class PriceImportRow(BaseModel):
    row: int
    status: Literal["ok", "duplicate", "error"]
    error: str | None = None
    catalog_item_id: str | None = None
    title: str | None = None
    matched_by: str | None = None
    price: Decimal | None = None
    currency: str | None = None


class PriceImportReport(BaseModel):
    columns: list[str]
    total: int
    ok: int
    duplicates: int
    errors: int
    created: int = 0
    updated: int = 0
    committed: bool = False
    rows: list[PriceImportRow]
    truncated: bool = False
