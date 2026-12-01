"""Migration 013_barcodes and the bootstrap path add the barcode columns."""

from __future__ import annotations

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import create_async_engine

from core.bootstrap import ensure_schema

OLD_CATALOG_ITEMS = (
    "CREATE TABLE catalog_items (id VARCHAR(36) PRIMARY KEY, title VARCHAR(500), "
    "ean VARCHAR(50), upc VARCHAR(50), isbn VARCHAR(20))"
)


async def test_ensure_schema_adds_barcode_and_backfills_legacy_codes() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.execute(sa.text(OLD_CATALOG_ITEMS))
        await conn.execute(
            sa.text("INSERT INTO catalog_items (id, title, upc) VALUES ('a', 'X', '045496830434')")
        )
    await ensure_schema(engine)
    await ensure_schema(engine)  # idempotent
    async with engine.connect() as conn:
        value = (await conn.execute(sa.text("SELECT barcode FROM catalog_items"))).scalar_one()
        names = await conn.run_sync(
            lambda c: {i["name"] for i in sa.inspect(c).get_indexes("catalog_items")}
        )
    await engine.dispose()
    assert value == "0045496830434"
    assert "ix_catalog_items_barcode" in names


def test_migration_013_upgrade_and_downgrade_on_sqlite() -> None:
    import importlib.util
    from pathlib import Path

    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    path = Path(__file__).parents[3] / "alembic" / "versions" / "013_barcodes.py"
    spec = importlib.util.spec_from_file_location("migration_013", path)
    assert spec is not None and spec.loader is not None
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    engine = sa.create_engine("sqlite://")
    with engine.begin() as conn:
        conn.execute(sa.text(OLD_CATALOG_ITEMS))
        conn.execute(sa.text("CREATE TABLE collection_items (id VARCHAR(36) PRIMARY KEY)"))
        conn.execute(sa.text("INSERT INTO catalog_items (id, title, isbn) VALUES ('a','X','0306406152')"))
        with Operations.context(MigrationContext.configure(conn)):
            migration.upgrade()
            migration.upgrade()  # idempotent
            insp = sa.inspect(conn)
            assert "barcode" in {c["name"] for c in insp.get_columns("collection_items")}
            assert conn.execute(sa.text("SELECT barcode FROM catalog_items")).scalar_one() == "9780306406157"
            migration.downgrade()
            assert "barcode" not in {c["name"] for c in sa.inspect(conn).get_columns("catalog_items")}
