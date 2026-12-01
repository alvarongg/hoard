"""Pure parsing helpers of the local price import."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest

from api.services.price_import_parse import (
    MAX_FILE_BYTES,
    parse_bool,
    parse_date,
    parse_decimal,
    read_rows,
)
from core.exceptions import ValidationError


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("12.5", "12.50"), ("1.234,56", "1234.56"), ("1,234.56", "1234.56"),
        ("$ 9", "9.00"), ("12,5", "12.50"), (7, "7.00"), (3.456, "3.46"),
    ],
)  # fmt: skip
def test_parse_decimal_when_valid_normalizes_separators(raw: object, expected: str) -> None:
    assert parse_decimal(raw) == Decimal(expected)


@pytest.mark.parametrize("raw", ["", "abc", "-5", "-", "1e999999999", None, "1" * 12])
def test_parse_decimal_when_invalid_raises_value_error(raw: object) -> None:
    with pytest.raises(ValueError):
        parse_decimal(raw)


def test_parse_date_accepts_iso_and_day_first_formats() -> None:
    assert parse_date("2026-11-30") == date(2026, 11, 30)
    assert parse_date("30/11/2026") == date(2026, 11, 30)
    with pytest.raises(ValueError):
        parse_date("yesterday")


def test_parse_bool_uses_default_for_unknown_text() -> None:
    assert parse_bool("Sí", False) is True
    assert parse_bool("loose", True) is False
    assert parse_bool(None, True) is True


def test_read_rows_detects_semicolon_csv_with_bom() -> None:
    cols, rows = read_rows("\ufeffname;price\nTetris;5\n".encode(), "a.csv")
    assert cols == ["name", "price"] and rows == [{"name": "Tetris", "price": "5"}]


def test_read_rows_reads_json_list_and_wrapped_list() -> None:
    assert read_rows(b'[{"a": 1}, {"b": 2}]', "x.json")[0] == ["a", "b"]
    assert read_rows(b'{"items": [{"a": 1}]}', "x.json")[1] == [{"a": 1}]


@pytest.mark.parametrize(
    ("raw", "name"),
    [(b"", "a.csv"), (b"a,b\n", "a.csv"), (b"[1, 2]", "a.json"), (b"{bad", "a.json"),
     (b"\xff\xfe\x00", "a.csv"), (b"x" * (MAX_FILE_BYTES + 1), "a.csv")],
)  # fmt: skip
def test_read_rows_when_unusable_raises_validation_error(raw: bytes, name: str) -> None:
    with pytest.raises(ValidationError):
        read_rows(raw, name)
