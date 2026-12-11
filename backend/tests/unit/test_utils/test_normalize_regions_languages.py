"""Tests for scripts/normalize_regions_languages.py (pure planning part)."""

from __future__ import annotations

import importlib.util
from collections import Counter
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[4] / "scripts" / "normalize_regions_languages.py"
_spec = importlib.util.spec_from_file_location("normalize_regions_languages", SCRIPT)
assert _spec and _spec.loader
script = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(script)


class TestPlanChanges:
    def test_legacy_regions_are_mapped_and_canonical_ones_left_alone(self) -> None:
        changes, manual = script.plan_changes(
            "region", Counter({"NTSC-U": 2, "PAL/NA": 5, "NA/PAL": 9, "JP": 3, "NTSC": 1})
        )
        assert changes == [("NTSC-U", "NA", 2), ("PAL/NA", "NA/PAL", 5)]
        assert manual == [("NTSC", 1)]

    def test_lowercase_language_is_title_cased(self) -> None:
        changes, manual = script.plan_changes(
            "language", Counter({"es": 197, "En,Fr,De": 10, "English": 4})
        )
        assert changes == [("es", "Es", 197)]
        assert manual == [("English", 4)]

    def test_running_twice_is_idempotent(self) -> None:
        first, _ = script.plan_changes("language", Counter({"en, fr": 1}))
        after = Counter({after: rows for _, after, rows in first})
        assert script.plan_changes("language", after) == ([], [])
