"""Pure helpers to read a local price file (CSV or JSON) into row dictionaries."""

from __future__ import annotations

import csv
import io
import json
import re
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

from core.exceptions import ValidationError

MAX_FILE_BYTES = 10 * 1024 * 1024
MAX_ROWS = 50_000
MAX_PRICE = Decimal("99999999.99")
CSV_DELIMITERS = ",;\t|"
_NON_NUMERIC = re.compile(r"[^0-9,.\-]")


def read_rows(raw: bytes, filename: str) -> tuple[list[str], list[dict[str, Any]]]:
    """Return ``(columns, rows)`` from a CSV or JSON file.

    Raises:
        ValidationError: If the file is too big, malformed or empty.
    """
    if len(raw) > MAX_FILE_BYTES:
        raise ValidationError("File exceeds the 10 MB limit")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ValidationError("File must be UTF-8 encoded") from exc
    is_json = filename.lower().endswith(".json") or text.lstrip()[:1] in "[{"
    columns, rows = _read_json(text) if is_json else _read_csv(text)
    if not rows:
        raise ValidationError("File has no data rows")
    if len(rows) > MAX_ROWS:
        raise ValidationError(f"File has more than {MAX_ROWS} rows")
    return columns, rows


def _read_csv(text: str) -> tuple[list[str], list[dict[str, Any]]]:
    sample = text[:4096]
    try:
        delimiter = csv.Sniffer().sniff(sample, delimiters=CSV_DELIMITERS).delimiter
    except csv.Error:
        delimiter = ","
    reader = csv.DictReader(io.StringIO(text), delimiter=delimiter)
    columns = [c.strip() for c in (reader.fieldnames or []) if c is not None]
    rows = [
        {(k or "").strip(): (v or "").strip() for k, v in row.items() if k is not None}
        for row in reader
    ]
    return columns, rows


def _read_json(text: str) -> tuple[list[str], list[dict[str, Any]]]:
    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        raise ValidationError(f"Invalid JSON: {exc.msg}") from exc
    if isinstance(data, dict):
        data = next((v for v in data.values() if isinstance(v, list)), None)
    if not isinstance(data, list) or not all(isinstance(r, dict) for r in data):
        raise ValidationError("JSON must be a list of objects")
    columns: list[str] = []
    for row in data:
        columns.extend(k for k in row if k not in columns)
    return columns, data


def parse_decimal(value: Any) -> Decimal:
    """Parse ``1.234,56``, ``1,234.56``, ``$12`` or a number into a Decimal.

    Raises:
        ValueError: If the value is not a valid non-negative price.
    """
    if isinstance(value, int | float | Decimal) and not isinstance(value, bool):
        number = Decimal(str(value))
    else:
        cleaned = _NON_NUMERIC.sub("", str(value or ""))
        if not cleaned or cleaned in {"-", ".", ","}:
            raise ValueError("missing price")
        number = _normalize_separators(cleaned)
    if number < 0 or number > MAX_PRICE:
        raise ValueError("price out of range")
    return number.quantize(Decimal("0.01"))


def _normalize_separators(cleaned: str) -> Decimal:
    last_comma, last_dot = cleaned.rfind(","), cleaned.rfind(".")
    if last_comma > last_dot:  # comma is the decimal mark
        cleaned = cleaned.replace(".", "").replace(",", ".")
    else:
        cleaned = cleaned.replace(",", "")
    try:
        return Decimal(cleaned)
    except InvalidOperation as exc:
        raise ValueError("not a number") from exc


def parse_date(value: Any) -> date:
    """Parse ``YYYY-MM-DD`` or ``DD/MM/YYYY``.

    Raises:
        ValueError: If the value is not a date.
    """
    text = str(value or "").strip()[:10]
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        return date.fromisoformat(text)
    match = re.fullmatch(r"(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})", text)
    if match:
        day, month, year = (int(g) for g in match.groups())
        return date(year, month, day)
    raise ValueError("invalid date")


def parse_bool(value: Any, default: bool) -> bool:
    text = str(value if value is not None else "").strip().lower()
    if text in {"1", "true", "yes", "y", "si", "sí", "complete", "cib"}:
        return True
    if text in {"0", "false", "no", "n", "loose", "incomplete"}:
        return False
    return default


def normalize_title(value: str) -> str:
    return re.sub(r"\s+", " ", value or "").strip().lower()
