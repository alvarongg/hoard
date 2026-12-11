"""Tests for core.location_kinds, the schema validator and scripts/normalize_location_kinds.py."""

from __future__ import annotations

import importlib.util
from collections import Counter
from pathlib import Path

import pytest

from api.schemas.location import LocationCreate, LocationResponse
from core.location_kinds import normalize_location_kind

SCRIPT = Path(__file__).resolve().parents[4] / "scripts" / "normalize_location_kinds.py"
_spec = importlib.util.spec_from_file_location("normalize_location_kinds", SCRIPT)
assert _spec and _spec.loader
script = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(script)


class TestNormalizeLocationKind:
    @pytest.mark.parametrize(
        ("raw", "expected"),
        [("habitación", "room"), ("Habitacion", "room"), ("room", "room"), ("CAJA", "box"),
         ("Schrank", "cabinet"), ("tiroir", "drawer"), ("bodega", "bodega"), ("  ", None), (None, None)],
    )
    def test_value_maps_to_key_or_stays_custom(self, raw: str | None, expected: str | None) -> None:
        assert normalize_location_kind(raw) == expected

    def test_create_schema_stores_key_for_legacy_text(self) -> None:
        assert LocationCreate(name="Sala", kind="habitación").kind == "room"

    def test_response_schema_reads_legacy_value_as_key(self) -> None:
        data = {"id": "1", "name": "Sala", "kind": "habitación"}
        assert LocationResponse.model_validate(data).kind == "room"


class TestPlanChanges:
    def test_legacy_changes_and_custom_reported_and_keys_untouched(self) -> None:
        changes, custom = script.plan_changes(Counter({"habitación": 1, "room": 4, "bodega": 2}))
        assert changes == [("habitación", "room", 1)]
        assert custom == [("bodega", 2)]

    def test_second_run_is_noop(self) -> None:
        changes, _ = script.plan_changes(Counter({"room": 5}))
        assert changes == []
