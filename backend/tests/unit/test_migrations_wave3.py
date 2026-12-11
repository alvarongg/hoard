"""Migrations 018..021 form one chain and run upgrade/downgrade/upgrade on SQLite."""

from __future__ import annotations

import importlib.util
from pathlib import Path
from types import ModuleType

import pytest
import sqlalchemy as sa
from alembic.operations import Operations
from alembic.runtime.migration import MigrationContext

from api.models.base import Base

VERSIONS = Path(__file__).resolve().parents[2] / "alembic" / "versions"
CHAIN = (
    ("018_wishlist_collections", "017_pricecharting_url", "wishlist_item_collections"),
    ("019_collection_subcategories", "018_wishlist_collections", "collection_sub_categories"),
    ("021_price_daily", "019_collection_subcategories", "price_daily_entries"),
    ("027_maintenance_links", "026_consumables_v2", "maintenance_links"),
)


def _load(revision: str) -> ModuleType:
    spec = importlib.util.spec_from_file_location(f"mig_{revision}", VERSIONS / f"{revision}.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.mark.parametrize(("revision", "down_revision", "table"), CHAIN)
def test_revision_chain_has_fixed_down_revision(revision: str, down_revision: str, table: str) -> None:
    module = _load(revision)
    assert (module.revision, module.down_revision) == (revision, down_revision)


def test_upgrade_downgrade_upgrade_on_create_all_schema() -> None:
    import api.models  # noqa: F401  (register every table)

    engine = sa.create_engine("sqlite://")
    with engine.begin() as conn:
        Base.metadata.create_all(conn)
        for _, _, table in CHAIN:
            conn.execute(sa.text(f"DROP TABLE IF EXISTS {table}"))
        with Operations.context(MigrationContext.configure(conn)):
            modules = [_load(revision) for revision, _, _ in CHAIN]
            for module in modules:
                module.upgrade()
            for _, _, table in CHAIN:
                assert sa.inspect(conn).has_table(table)
            for module in reversed(modules):
                module.downgrade()
            for _, _, table in CHAIN:
                assert not sa.inspect(conn).has_table(table)
            for module in modules:
                module.upgrade()
                module.upgrade()
            for _, _, table in CHAIN:
                assert sa.inspect(conn).has_table(table)
