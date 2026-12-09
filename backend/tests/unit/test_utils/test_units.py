"""Unit tests for core.units."""

from __future__ import annotations

import pytest

from core.units import convert, family_of


class TestUnits:
    @pytest.mark.parametrize(
        ("qty", "src", "dst", "expected"),
        [(250, "ml", "l", 0.25), (1.5, "kg", "g", 1500), (30, "cm", "m", 0.3), (3, "g", "g", 3)],
    )
    def test_convert_inside_family_returns_scaled_value(self, qty, src, dst, expected) -> None:
        assert convert(qty, src, dst) == pytest.approx(expected)

    @pytest.mark.parametrize(("src", "dst"), [("g", "ml"), ("u", "caja"), ("foo", "g"), ("g", "bar")])
    def test_convert_between_incompatible_units_returns_none(self, src, dst) -> None:
        assert convert(1, src, dst) is None

    def test_convert_same_free_text_unit_is_identity(self) -> None:
        assert convert(2, "frasco", "frasco") == 2

    def test_family_of_known_and_unknown(self) -> None:
        assert family_of("ml") == "volume" and family_of("zzz") is None
