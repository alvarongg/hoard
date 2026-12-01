"""Migration 014 creates and drops fx_manual_rates and is idempotent (SQLite)."""

from __future__ import annotations

import importlib.util
from pathlib import Path

import sqlalchemy as sa
from alembic.operations import Operations
from alembic.runtime.migration import MigrationContext

PATH = Path(__file__).resolve().parents[2] / "alembic" / "versions" / "014_fx_prices.py"


def _load():
    spec = importlib.util.spec_from_file_location("mig_014", PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_upgrade_then_downgrade_creates_and_drops_table_and_is_idempotent() -> None:
    module = _load()
    engine = sa.create_engine("sqlite://")
    with engine.begin() as conn:
        with Operations.context(MigrationContext.configure(conn)):
            module.upgrade()
            module.upgrade()  # second run must not fail
            assert sa.inspect(conn).has_table("fx_manual_rates")
            cols = {c["name"] for c in sa.inspect(conn).get_columns("fx_manual_rates")}
            assert {"rate_date", "base", "quote", "rate", "source"} <= cols
            module.downgrade()
            assert not sa.inspect(conn).has_table("fx_manual_rates")
    assert (module.revision, module.down_revision) == ("014_fx_prices", "013_barcodes")
