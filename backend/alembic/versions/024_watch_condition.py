"""price watch item condition and completeness (compare with PriceCharting)

Revision ID: 024_watch_condition
Revises: 023_watch_edit_stock
Create Date: 2026-12-03

Idempotent: production applies the same columns from ``core.bootstrap``.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "024_watch_condition"
down_revision: str | None = "023_watch_edit_stock"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

COLUMNS = ("item_condition", "item_completeness")


def upgrade() -> None:
    have = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("price_watches")}
    for name in COLUMNS:
        if name not in have:
            op.add_column("price_watches", sa.Column(name, sa.String(20), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("price_watches") as batch:
        for name in COLUMNS:
            batch.drop_column(name)
