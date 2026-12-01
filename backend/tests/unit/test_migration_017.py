"""Migration 017 adds and drops the PriceCharting URL columns and is idempotent (SQLite)."""

from __future__ import annotations

import importlib.util
from pathlib import Path

import sqlalchemy as sa
from alembic.operations import Operations
from alembic.runtime.migration import MigrationContext

PATH = Path(__file__).resolve().parents[2] / "alembic" / "versions" / "017_pricecharting_url.py"
TABLES = ("catalog_items", "collection_items", "wishlist_items")


def _load():
    spec = importlib.util.spec_from_file_location("mig_017", PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _cols(conn: sa.Connection, table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(conn).get_columns(table)}


def test_upgrade_and_downgrade_add_and_drop_columns_and_upgrade_is_idempotent() -> None:
    module = _load()
    engine = sa.create_engine("sqlite://")
    with engine.begin() as conn:
        for table in TABLES:
            conn.execute(sa.text(f"CREATE TABLE {table} (id INTEGER PRIMARY KEY)"))
        conn.execute(sa.text("CREATE TABLE price_watches (id INTEGER PRIMARY KEY)"))
        with Operations.context(MigrationContext.configure(conn)):
            module.upgrade()
            module.upgrade()
            for table in TABLES:
                assert "pricecharting_url" in _cols(conn, table)
            assert "url_changed_at" in _cols(conn, "price_watches")
            module.downgrade()
            for table in TABLES:
                assert "pricecharting_url" not in _cols(conn, table)
            assert "url_changed_at" not in _cols(conn, "price_watches")
    assert (module.revision, module.down_revision) == ("017_pricecharting_url", "016_search_fts")
