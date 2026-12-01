"""dashboard: dismissed alerts and search/dashboard indexes

Revision ID: 008
Revises: 007
Create Date: 2026-12-01

Production applies the same changes idempotently from
``core.bootstrap.ensure_schema``; every step here checks first.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "008"
down_revision: str | None = "007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_INDEXES = (
    "CREATE INDEX IF NOT EXISTS ix_memberships_item ON collection_item_memberships "
    "(collection_item_id)",
    "CREATE INDEX IF NOT EXISTS ix_collection_items_catalog ON collection_items (catalog_item_id)",
    "CREATE INDEX IF NOT EXISTS ix_collection_items_created ON collection_items (created_at)",
    "CREATE INDEX IF NOT EXISTS ix_item_images_item ON item_images (collection_item_id)",
    "CREATE INDEX IF NOT EXISTS ix_price_obs_watch_time ON price_observations "
    "(watch_id, observed_at)",
    "CREATE INDEX IF NOT EXISTS ix_price_history_item_cond ON catalog_price_history "
    "(catalog_item_id, condition, price_date)",
)


def upgrade() -> None:
    bind = op.get_bind()
    if not sa.inspect(bind).has_table("dismissed_alerts"):
        op.create_table(
            "dismissed_alerts",
            sa.Column("alert_key", sa.String(200), primary_key=True),
            sa.Column("dismissed_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
    if bind.dialect.name == "postgresql":
        for stmt in _INDEXES:
            op.execute(sa.text(stmt))


def downgrade() -> None:
    op.drop_table("dismissed_alerts")
