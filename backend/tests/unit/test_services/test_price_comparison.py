"""Pure helpers of the shop-vs-PriceCharting comparison."""

import pytest

from api.services.price_comparison import compare_prices, price_charting_key, suggest_condition


@pytest.mark.parametrize(
    ("condition", "completeness", "key"),
    [
        ("sealed", None, "new"), ("sealed", "loose", "new"), ("graded", None, "graded"),
        ("used", "complete", "cib"), ("used", "loose", "loose"),
        ("used", "box_only", "box_only"), ("used", "manual_only", "manual_only"),
        ("used", None, None), (None, "complete", None), ("mint", "complete", None),
    ],
)
def test_price_charting_key_maps_state(condition, completeness, key) -> None:
    assert price_charting_key(condition, completeness) == key


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Zelda NES sealed", ("sealed", "complete")),
        ("Juego nuevo sellado", ("sealed", "complete")),
        ("Mario usado, sin caja", ("used", "loose")),
        ("Cartucho loose", ("used", "loose")),
        ("Metroid CIB", ("used", "complete")),
        ("Solo caja Zelda", ("used", "box_only")),
        ("Manual only", ("used", "manual_only")),
        ("Chrono Trigger WATA 9.0", ("graded", "complete")),
        ("Juego usado", ("used", "loose")),
        ("Nuevo pero usado", ("used", "loose")),
    ],
)
def test_suggest_condition_reads_shop_text(text, expected) -> None:
    got = suggest_condition(text)
    assert (got["condition"], got["completeness"]) == expected


def test_suggest_condition_returns_none_without_clues() -> None:
    assert suggest_condition("The Legend of Zelda", None, "") is None
    assert suggest_condition() is None


def test_compare_prices_verdicts() -> None:
    assert compare_prices(88, 100, 5) == {"delta_usd": -12.0, "pct": -12.0, "verdict": "below"}
    assert compare_prices(105, 100, 5)["verdict"] == "match"
    assert compare_prices(105.1, 100, 5)["verdict"] == "above"
    assert compare_prices(10, 0, 5)["verdict"] is None
