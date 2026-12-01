"""Unit tests for barcode normalization."""

from __future__ import annotations

import pytest

from core.barcode import barcode_candidates, ean13_check_digit, normalize_barcode


class TestNormalizeBarcode:
    def test_ean13_with_spaces_and_dashes_returns_digits(self) -> None:
        assert normalize_barcode(" 4902370-500085 ") == "4902370500085"

    def test_upc_a_is_promoted_to_ean13(self) -> None:
        assert normalize_barcode("045496830434") == "0045496830434"

    def test_valid_isbn10_becomes_isbn13(self) -> None:
        assert normalize_barcode("0-306-40615-2") == "9780306406157"

    def test_isbn10_with_x_check_digit_is_converted(self) -> None:
        assert normalize_barcode("043942089X") == "9780439420891"

    @pytest.mark.parametrize("raw", [None, "", "  ", "abc", "123", "12345678901234567890123456789012345"])
    def test_unusable_values_return_none(self, raw: str | None) -> None:
        assert normalize_barcode(raw) is None

    def test_invalid_isbn10_checksum_is_rejected(self) -> None:
        assert normalize_barcode("030640615X") is None

    def test_ean8_is_kept(self) -> None:
        assert normalize_barcode("96385074") == "96385074"


class TestCandidates:
    def test_ean13_starting_with_zero_also_offers_upc_a(self) -> None:
        assert barcode_candidates("045496830434") == ["0045496830434", "045496830434"]

    def test_isbn13_offers_isbn10(self) -> None:
        assert barcode_candidates("9780306406157") == ["9780306406157", "0306406152"]

    def test_invalid_returns_empty(self) -> None:
        assert barcode_candidates("nope") == []


def test_check_digit_matches_known_ean() -> None:
    assert ean13_check_digit("400638133393") == "1"
