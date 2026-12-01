"""Import prices from a local CSV/JSON file into ``catalog_price_history`` (no internet)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import CatalogItem
from api.models.price_history import CatalogPriceHistory
from api.schemas.price_import import (
    IMPORT_FIELDS,
    PriceImportOptions,
    PriceImportReport,
    PriceImportRow,
)
from api.services.price_import_parse import (
    normalize_title,
    parse_bool,
    parse_date,
    parse_decimal,
    read_rows,
)
from core.exceptions import ValidationError

MAX_REPORT_ROWS = 1000
CODE_FIELDS = ("ean", "upc", "sku", "isbn")


@dataclass
class _Parsed:
    item_id: str
    matched_by: str
    price: Any
    currency: str
    condition: str
    is_complete: bool
    price_date: date
    source: str | None
    region: str | None
    notes: str | None


class PriceImportService:
    """Preview and commit a price file; matches by catalog id, EAN/UPC/SKU/ISBN or name."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def run(
        self, raw: bytes, filename: str, options: PriceImportOptions, *, commit: bool
    ) -> PriceImportReport:
        """Validate every row; write the valid ones only when ``commit`` is true."""
        columns, rows = read_rows(raw, filename)
        self._check_mapping(options.mapping, columns)
        default_source = options.source or f"import:{filename}"[:200]
        report: list[PriceImportRow] = []
        parsed: dict[int, _Parsed] = {}
        for number, row in enumerate(rows, start=2):  # row 1 is the header
            result, value = await self._read_row(number, row, options, default_source)
            report.append(result)
            if value is not None:
                parsed[number] = value
        await self._flag_duplicates(report, parsed)
        created = updated = 0
        if commit:
            created, updated = await self._write(report, parsed, options.on_duplicate)
        return self._summary(columns, report, created, updated, commit)

    # -- mapping / rows ---------------------------------------------------------

    @staticmethod
    def _check_mapping(mapping: dict[str, str], columns: list[str]) -> None:
        unknown = [f for f in mapping if f not in IMPORT_FIELDS]
        if unknown:
            raise ValidationError(f"Unknown mapping field(s): {', '.join(unknown)}")
        missing = [c for c in mapping.values() if c not in columns]
        if missing:
            raise ValidationError(f"Column(s) not found in the file: {', '.join(missing)}")
        if "price" not in mapping:
            raise ValidationError("The 'price' field must be mapped to a column")
        if not any(f in mapping for f in ("item_id", "name", *CODE_FIELDS)):
            raise ValidationError("Map at least one matching field (item_id, name, ean, ...)")

    @staticmethod
    def _cell(row: dict[str, Any], mapping: dict[str, str], field: str) -> str:
        column = mapping.get(field)
        value = row.get(column) if column else None
        return "" if value is None else str(value).strip()

    async def _read_row(
        self, number: int, row: dict[str, Any], opt: PriceImportOptions, default_source: str
    ) -> tuple[PriceImportRow, _Parsed | None]:
        cell = lambda f: self._cell(row, opt.mapping, f)  # noqa: E731
        try:
            price = parse_decimal(cell("price"))
            price_date = parse_date(cell("price_date")) if cell("price_date") else date.today()
        except ValueError as exc:
            return PriceImportRow(row=number, status="error", error=f"invalid: {exc}"), None
        currency = (cell("currency") or opt.currency).upper()
        if len(currency) != 3 or not currency.isalpha():
            return PriceImportRow(row=number, status="error", error="invalid currency"), None
        found = await self._match(row, opt)
        if isinstance(found, str):
            return PriceImportRow(row=number, status="error", error=found), None
        item_id, title, matched_by = found
        value = _Parsed(
            item_id=item_id,
            matched_by=matched_by,
            price=price,
            currency=currency,
            condition=(cell("condition") or opt.condition)[:50],
            is_complete=parse_bool(cell("is_complete") or None, opt.is_complete),
            price_date=price_date,
            source=(cell("source") or default_source)[:200],
            region=cell("region")[:10] or None,
            notes=cell("notes") or None,
        )
        out = PriceImportRow(
            row=number, status="ok", catalog_item_id=item_id, title=title,
            matched_by=matched_by, price=price, currency=currency,
        )  # fmt: skip
        return out, value

    # -- matching ---------------------------------------------------------------

    async def _match(
        self, row: dict[str, Any], opt: PriceImportOptions
    ) -> tuple[str, str, str] | str:
        """Return ``(item_id, title, matched_by)`` or an error message."""
        item_id = self._cell(row, opt.mapping, "item_id")
        if item_id:
            item = await self._db.get(CatalogItem, item_id)
            return (item.id, item.title, "item_id") if item else "unknown catalog item id"
        for field in CODE_FIELDS:
            code = self._cell(row, opt.mapping, field)
            if code:
                return await self._unique(
                    getattr(CatalogItem, field) == code, opt, field, f"{field} '{code}'"
                )
        name = self._cell(row, opt.mapping, "name")
        if name:
            return await self._unique(
                func.lower(CatalogItem.title) == normalize_title(name),
                opt,
                "name",
                f"name '{name}'",
            )
        return "no matching value in the row"

    async def _unique(
        self, clause: Any, opt: PriceImportOptions, matched_by: str, label: str
    ) -> tuple[str, str, str] | str:
        stmt = select(CatalogItem.id, CatalogItem.title).where(clause).limit(2)
        if opt.catalog_id:
            stmt = stmt.where(CatalogItem.catalog_id == opt.catalog_id)
        found = (await self._db.execute(stmt)).all()
        if not found:
            return f"no catalog item for {label}"
        if len(found) > 1:
            return f"ambiguous: several catalog items for {label}"
        return found[0][0], found[0][1], matched_by

    # -- duplicates / writing -----------------------------------------------------

    async def _existing(self, value: _Parsed) -> CatalogPriceHistory | None:
        return (
            await self._db.execute(
                select(CatalogPriceHistory).where(
                    CatalogPriceHistory.catalog_item_id == value.item_id,
                    CatalogPriceHistory.condition == value.condition,
                    CatalogPriceHistory.is_complete.is_(value.is_complete),
                    CatalogPriceHistory.price_date == value.price_date,
                    CatalogPriceHistory.source == value.source,
                )
            )
        ).scalar_one_or_none()

    async def _flag_duplicates(
        self, report: list[PriceImportRow], parsed: dict[int, _Parsed]
    ) -> None:
        seen: set[tuple[Any, ...]] = set()
        for result in report:
            value = parsed.get(result.row)
            if value is None:
                continue
            key = (
                value.item_id, value.condition, value.is_complete, value.price_date, value.source,
            )
            if key in seen or await self._existing(value) is not None:
                result.status = "duplicate"
            seen.add(key)

    async def _write(
        self, report: list[PriceImportRow], parsed: dict[int, _Parsed], on_duplicate: str
    ) -> tuple[int, int]:
        created = updated = 0
        for result in report:
            value = parsed.get(result.row)
            if value is None:
                continue
            if result.status == "ok":
                self._db.add(self._record(value))
                created += 1
            elif result.status == "duplicate" and on_duplicate == "update":
                existing = await self._existing(value)
                if existing is not None:
                    existing.price, existing.currency = value.price, value.currency
                    existing.notes, existing.region = value.notes, value.region
                    updated += 1
        await self._db.commit()
        return created, updated

    @staticmethod
    def _record(value: _Parsed) -> CatalogPriceHistory:
        return CatalogPriceHistory(
            catalog_item_id=value.item_id,
            condition=value.condition,
            is_complete=value.is_complete,
            price=value.price,
            currency=value.currency,
            source=value.source,
            price_date=value.price_date,
            region=value.region,
            notes=value.notes,
        )

    @staticmethod
    def _summary(
        columns: list[str], report: list[PriceImportRow], created: int, updated: int, commit: bool
    ) -> PriceImportReport:
        count = lambda s: sum(1 for r in report if r.status == s)  # noqa: E731
        shown = [r for r in report if r.status != "ok"] + [r for r in report if r.status == "ok"]
        return PriceImportReport(
            columns=columns,
            total=len(report),
            ok=count("ok"),
            duplicates=count("duplicate"),
            errors=count("error"),
            created=created,
            updated=updated,
            committed=commit,
            rows=shown[:MAX_REPORT_ROWS],
            truncated=len(shown) > MAX_REPORT_ROWS,
        )
