"""price watch editing (currency, number format, config history) and stock detection

Revision ID: 023_watch_edit_stock
Revises: 022_variant_groups
Create Date: 2026-12-01

Idempotent: production applies the same columns/table from ``core.bootstrap``.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "023_watch_edit_stock"
down_revision: str | None = "022_variant_groups"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLE = "price_watch_config_versions"
WATCH_COLUMNS: tuple[tuple[str, sa.types.TypeEngine, str | None], ...] = (
    ("label", sa.String(200), None),
    ("currency_override", sa.String(3), None),
    ("number_format", sa.String(10), "auto"),
    ("config_version", sa.Integer(), "1"),
    ("readings_valid_from", sa.DateTime(), None),
    ("last_stock_status", sa.String(20), None),
    ("last_stock_quantity", sa.Integer(), None),
    ("prev_stock_status", sa.String(20), None),
    ("stock_changed_at", sa.DateTime(), None),
    ("last_stock_source", sa.String(10), None),
    ("last_stock_reason", sa.String(100), None),
)
DAILY_COLUMNS: tuple[tuple[str, sa.types.TypeEngine], ...] = (
    ("stock_status", sa.String(20)),
    ("stock_quantity", sa.Integer()),
)
OBSERVATION_COLUMNS: tuple[tuple[str, sa.types.TypeEngine], ...] = (
    ("stock_status", sa.String(20)),
    ("stock_quantity", sa.Integer()),
    ("stock_source", sa.String(10)),
    ("stock_reason", sa.String(100)),
    ("currency_source", sa.String(12)),
    ("config_version", sa.Integer()),
)


def _columns(table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade() -> None:
    have = _columns("price_watches")
    for name, type_, default in WATCH_COLUMNS:
        if name in have:
            continue
        server_default = default if default is not None else None
        op.add_column(
            "price_watches",
            sa.Column(
                name, type_, nullable=server_default is None, server_default=server_default
            ),
        )
    have = _columns("price_observations")
    for name, type_ in OBSERVATION_COLUMNS:
        if name not in have:
            op.add_column("price_observations", sa.Column(name, type_, nullable=True))
    have = _columns("price_daily_entries")
    for name, type_ in DAILY_COLUMNS:
        if name not in have:
            op.add_column("price_daily_entries", sa.Column(name, type_, nullable=True))
    bind = op.get_bind()
    if sa.inspect(bind).has_table(TABLE):
        return
    from sqlalchemy.dialects import postgresql

    uuid_type = (
        postgresql.UUID(as_uuid=False) if bind.dialect.name == "postgresql" else sa.String(36)
    )
    op.create_table(
        TABLE,
        sa.Column("id", uuid_type, primary_key=True),
        sa.Column(
            "watch_id", uuid_type,
            sa.ForeignKey("price_watches.id", ondelete="CASCADE", name="fk_watch_config_watch"),
            nullable=False,
        ),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("config", sa.JSON(), nullable=False),
        sa.Column("changed_fields", sa.JSON()),
        sa.Column(
            "changed_by", uuid_type,
            sa.ForeignKey("users.id", ondelete="SET NULL", name="fk_watch_config_user"),
        ),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("watch_id", "version", name="uq_watch_config_version"),
    )
    op.create_index("ix_price_watch_config_versions_watch_id", TABLE, ["watch_id"])


def downgrade() -> None:
    bind = op.get_bind()
    if sa.inspect(bind).has_table(TABLE):
        op.drop_table(TABLE)
    with op.batch_alter_table("price_daily_entries") as batch:
        for name, _ in DAILY_COLUMNS:
            batch.drop_column(name)
    with op.batch_alter_table("price_observations") as batch:
        for name, _ in OBSERVATION_COLUMNS:
            batch.drop_column(name)
    with op.batch_alter_table("price_watches") as batch:
        for name, _, _ in WATCH_COLUMNS:
            batch.drop_column(name)
