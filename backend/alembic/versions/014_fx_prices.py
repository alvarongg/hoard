"""manual exchange rates (any currency pair)

Revision ID: 014_fx_prices
Revises: 008
Create Date: 2026-12-01

Production also creates the table idempotently from ``core.bootstrap.ensure_schema``;
this migration checks first. Works on PostgreSQL and SQLite.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "014_fx_prices"
down_revision: str | None = "013_barcodes"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    if sa.inspect(bind).has_table("fx_manual_rates"):
        return
    uuid_type = postgresql.UUID(as_uuid=False) if bind.dialect.name == "postgresql" else sa.String(36)
    op.create_table(
        "fx_manual_rates",
        sa.Column("id", uuid_type, primary_key=True),
        sa.Column("rate_date", sa.Date(), nullable=False),
        sa.Column("base", sa.String(3), nullable=False),
        sa.Column("quote", sa.String(3), nullable=False),
        sa.Column("rate", sa.Numeric(18, 8), nullable=False),
        sa.Column("source", sa.String(200)),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("rate_date", "base", "quote", name="uq_fx_manual_date_pair"),
    )
    op.create_index("ix_fx_manual_rates_rate_date", "fx_manual_rates", ["rate_date"])
    op.create_index("ix_fx_manual_rates_base", "fx_manual_rates", ["base"])
    op.create_index("ix_fx_manual_rates_quote", "fx_manual_rates", ["quote"])


def downgrade() -> None:
    op.drop_table("fx_manual_rates")
