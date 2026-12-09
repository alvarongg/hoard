"""catalog_items.variant_key for regional/language variant grouping

Revision ID: 022_variant_groups
Revises: 021_price_daily
Create Date: 2026-12-01

Adds the indexed ``variant_key`` column and backfills it in batches. Idempotent:
production runs the same steps from ``core.bootstrap``.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "022_variant_groups"
down_revision: str | None = "021_price_daily"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

INDEX = "ix_catalog_items_variant_key"


def upgrade() -> None:
    from core.variant_backfill import backfill_variant_keys

    bind = op.get_bind()
    insp = sa.inspect(bind)
    if "variant_key" not in {c["name"] for c in insp.get_columns("catalog_items")}:
        op.add_column("catalog_items", sa.Column("variant_key", sa.String(40), nullable=True))
    if INDEX not in {i["name"] for i in insp.get_indexes("catalog_items")}:
        op.create_index(INDEX, "catalog_items", ["variant_key"])
    backfill_variant_keys(bind)


def downgrade() -> None:
    op.drop_index(INDEX, table_name="catalog_items")
    op.drop_column("catalog_items", "variant_key")
