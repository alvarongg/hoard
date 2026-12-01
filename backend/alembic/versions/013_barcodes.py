"""barcodes: canonical ``barcode`` column on catalog and collection items

Revision ID: 013_barcodes
Revises: 008
Create Date: 2026-12-01

Production applies the same changes idempotently from
``core.bootstrap.ensure_schema``; every step here checks first.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op
from core.barcode_backfill import backfill_catalog_barcodes

revision: str = "013_barcodes"
down_revision: str | None = "012_locations"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TABLES = ("catalog_items", "collection_items")


def _cols(table: str) -> set[str]:
    insp = sa.inspect(op.get_bind())
    return {c["name"] for c in insp.get_columns(table)} if insp.has_table(table) else set()


def _indexes(table: str) -> set[str]:
    insp = sa.inspect(op.get_bind())
    return {i["name"] for i in insp.get_indexes(table)} if insp.has_table(table) else set()


def upgrade() -> None:
    for table in _TABLES:
        if "barcode" not in _cols(table):
            op.add_column(table, sa.Column("barcode", sa.String(32), nullable=True))
        name = f"ix_{table}_barcode"
        if name not in _indexes(table):
            op.create_index(name, table, ["barcode"])
    backfill_catalog_barcodes(op.get_bind())


def downgrade() -> None:
    for table in _TABLES:
        name = f"ix_{table}_barcode"
        if name in _indexes(table):
            op.drop_index(name, table_name=table)
        if "barcode" in _cols(table):
            op.drop_column(table, "barcode")
