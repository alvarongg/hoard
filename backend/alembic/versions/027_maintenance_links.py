"""maintenance links: external manuals, videos, diagrams and purchase links

Revision ID: 027_maintenance_links
Revises: 026_consumables_v2
Create Date: 2026-12-11

Idempotent: production creates the table with ``create_all`` (``ensure_schema``).
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "027_maintenance_links"
down_revision: str | None = "026_consumables_v2"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLE = "maintenance_links"


def upgrade() -> None:
    if TABLE in sa.inspect(op.get_bind()).get_table_names():
        return
    op.create_table(
        TABLE,
        sa.Column("id", postgresql.UUID(as_uuid=False), primary_key=True),
        sa.Column(
            "maintenance_id", postgresql.UUID(as_uuid=False),
            sa.ForeignKey(
                "maintenance_schedules.id", ondelete="CASCADE",
                name="fk_maintenance_links_maintenance",
            ),
            nullable=False,
        ),
        sa.Column("url", sa.String(2000), nullable=False),
        sa.Column("title", sa.String(200), nullable=True),
        sa.Column("kind", sa.String(20), nullable=False, server_default="other"),
        sa.Column("provider", sa.String(20), nullable=False, server_default="web"),
        sa.Column("video_id", sa.String(20), nullable=True),
        sa.Column("host", sa.String(255), nullable=True),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_maintenance_links_maintenance_id", TABLE, ["maintenance_id"])


def downgrade() -> None:
    op.drop_index("ix_maintenance_links_maintenance_id", table_name=TABLE)
    op.drop_table(TABLE)
