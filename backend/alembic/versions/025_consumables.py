"""consumables stock, movements and maintenance materials

Revision ID: 025_consumables
Revises: 024_watch_condition
Create Date: 2026-12-03

Idempotent: production applies the same tables/columns from ``core.bootstrap``
(``create_all`` + ``NEW_COLUMNS``), so every step checks first.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "025_consumables"
down_revision: str | None = "024_watch_condition"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _uuid() -> postgresql.UUID:
    return postgresql.UUID(as_uuid=False)


def _timestamps() -> list[sa.Column]:
    return [
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
    ]


def _create_consumables() -> None:
    op.create_table(
        "consumables",
        sa.Column("id", _uuid(), primary_key=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("category", sa.String(100), nullable=False, server_default="other"),
        sa.Column("unit", sa.String(30), nullable=False, server_default="u"),
        sa.Column("quantity", sa.Float(), nullable=False, server_default="0"),
        sa.Column("min_stock", sa.Float(), nullable=False, server_default="0"),
        sa.Column(
            "location_id", _uuid(), sa.ForeignKey("locations.id", ondelete="SET NULL")
        ),
        sa.Column("notes", sa.Text()),
        sa.Column("photo_path", sa.String(1000)),
        sa.Column("deleted_at", sa.DateTime()),
        *_timestamps(),
    )
    op.create_index("ix_consumables_category", "consumables", ["category"])


def _create_movements() -> None:
    op.create_table(
        "consumable_movements",
        sa.Column("id", _uuid(), primary_key=True),
        sa.Column(
            "consumable_id",
            _uuid(),
            sa.ForeignKey("consumables.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("delta", sa.Float(), nullable=False),
        sa.Column("quantity_after", sa.Float(), nullable=False),
        sa.Column("reason", sa.String(300)),
        sa.Column("occurred_on", sa.Date(), nullable=False),
        sa.Column(
            "maintenance_id",
            _uuid(),
            sa.ForeignKey("maintenance_schedules.id", ondelete="SET NULL"),
        ),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )
    op.create_index(
        "ix_consumable_movements_consumable",
        "consumable_movements",
        ["consumable_id", "occurred_on"],
    )


def _create_materials() -> None:
    op.create_table(
        "maintenance_materials",
        sa.Column("id", _uuid(), primary_key=True),
        sa.Column(
            "maintenance_id",
            _uuid(),
            sa.ForeignKey("maintenance_schedules.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "consumable_id", _uuid(), sa.ForeignKey("consumables.id", ondelete="SET NULL")
        ),
        sa.Column("quantity", sa.Float(), nullable=False),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("unit", sa.String(30), nullable=False, server_default="u"),
        sa.UniqueConstraint("maintenance_id", "consumable_id", name="uq_maintenance_material"),
    )
    op.create_index(
        "ix_maintenance_materials_maintenance_id", "maintenance_materials", ["maintenance_id"]
    )


def upgrade() -> None:
    insp = sa.inspect(op.get_bind())
    if not insp.has_table("consumables"):
        _create_consumables()
    if not insp.has_table("consumable_movements"):
        _create_movements()
    if not insp.has_table("maintenance_materials"):
        _create_materials()
    have = {c["name"] for c in insp.get_columns("maintenance_schedules")}
    if "stock_deducted_at" not in have:
        op.add_column(
            "maintenance_schedules", sa.Column("stock_deducted_at", sa.DateTime(), nullable=True)
        )


def downgrade() -> None:
    op.drop_table("maintenance_materials")
    op.drop_table("consumable_movements")
    op.drop_table("consumables")
    with op.batch_alter_table("maintenance_schedules") as batch:
        batch.drop_column("stock_deducted_at")
