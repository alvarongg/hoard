"""daily price entry per price watch

Revision ID: 021_price_daily
Revises: 019_collection_subcategories
Create Date: 2026-12-01

Creates ``price_daily_entries`` (one row per watch and day). Idempotent: production
also creates the table from ``Base.metadata`` in ``core.bootstrap``.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "021_price_daily"
down_revision: str | None = "019_collection_subcategories"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLE = "price_daily_entries"


def upgrade() -> None:
    from sqlalchemy.dialects import postgresql

    bind = op.get_bind()
    uuid_type = postgresql.UUID(as_uuid=False) if bind.dialect.name == "postgresql" else sa.String(36)
    if sa.inspect(op.get_bind()).has_table(TABLE):
        return
    op.create_table(
        TABLE,
        sa.Column("id", uuid_type, primary_key=True),
        sa.Column(
            "watch_id", uuid_type,
            sa.ForeignKey("price_watches.id", ondelete="CASCADE", name="fk_price_daily_watch"),
            nullable=False,
        ),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("price", sa.Numeric(14, 2)),
        sa.Column("currency", sa.String(3)),
        sa.Column("price_usd", sa.Numeric(14, 2)),
        sa.Column("price_ars", sa.Numeric(16, 2)),
        sa.Column("in_stock", sa.Boolean()),
        sa.Column("extra_prices", sa.JSON()),
        sa.Column("reads_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_read_at", sa.DateTime()),
        sa.Column("error", sa.String(500)),
        sa.UniqueConstraint("watch_id", "day", name="uq_price_daily_watch_day"),
    )
    op.create_index("ix_price_daily_entries_watch_id", TABLE, ["watch_id"])
    op.create_index("ix_price_daily_entries_day", TABLE, ["day"])


def downgrade() -> None:
    if sa.inspect(op.get_bind()).has_table(TABLE):
        op.drop_table(TABLE)
