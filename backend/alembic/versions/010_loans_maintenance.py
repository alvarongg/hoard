"""loans and recurring maintenance

Revision ID: 010_loans_maintenance
Revises: 008
Create Date: 2026-12-01

Production applies the same changes idempotently from
``core.bootstrap.ensure_schema``; every step here checks first.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "010_loans_maintenance"
down_revision: str | None = "009_item_fields"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if not insp.has_table("item_loans"):
        op.create_table(
            "item_loans",
            sa.Column("id", postgresql.UUID(as_uuid=False), primary_key=True),
            sa.Column(
                "collection_item_id",
                postgresql.UUID(as_uuid=False),
                sa.ForeignKey("collection_items.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("borrower_name", sa.String(200), nullable=False),
            sa.Column("borrower_contact", sa.String(200)),
            sa.Column("loaned_at", sa.Date(), nullable=False),
            sa.Column("expected_return", sa.Date()),
            sa.Column("returned_at", sa.Date()),
            sa.Column("status", sa.String(20), nullable=False, server_default="active"),
            sa.Column("notes", sa.Text()),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_item_loans_item", "item_loans", ["collection_item_id"])
        op.create_index("ix_item_loans_status", "item_loans", ["status", "expected_return"])
    columns = {c["name"] for c in insp.get_columns("maintenance_schedules")}
    if "interval_days" not in columns:
        op.add_column("maintenance_schedules", sa.Column("interval_days", sa.Integer()))


def downgrade() -> None:
    op.drop_column("maintenance_schedules", "interval_days")
    op.drop_table("item_loans")
