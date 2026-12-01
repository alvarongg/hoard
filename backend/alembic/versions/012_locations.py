"""location tree, item location and inventory audits

Revision ID: 012_locations
Revises: 011_tags_trash_audit
Create Date: 2026-12-01

Production applies the same changes idempotently from
``core.bootstrap.ensure_schema``; every step here checks first.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "012_locations"
down_revision: str | None = "011_tags_trash_audit"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _uuid() -> postgresql.UUID:
    return postgresql.UUID(as_uuid=False)


def _has_table(name: str) -> bool:
    return sa.inspect(op.get_bind()).has_table(name)


def upgrade() -> None:
    bind = op.get_bind()
    if not _has_table("locations"):
        op.create_table(
            "locations",
            sa.Column("id", _uuid(), primary_key=True),
            sa.Column("parent_id", _uuid(), sa.ForeignKey("locations.id")),
            sa.Column("name", sa.String(200), nullable=False),
            sa.Column("kind", sa.String(30)),
            sa.Column("notes", sa.Text()),
            sa.Column("sort_order", sa.Integer(), server_default="0"),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_locations_parent_id", "locations", ["parent_id"])
    cols = {c["name"] for c in sa.inspect(bind).get_columns("collection_items")}
    if "location_id" not in cols:
        with op.batch_alter_table("collection_items") as batch:  # SQLite-safe FK add
            batch.add_column(
                sa.Column(
                    "location_id",
                    _uuid(),
                    sa.ForeignKey(
                        "locations.id", ondelete="SET NULL", name="fk_collection_items_location"
                    ),
                )
            )
        op.create_index("ix_collection_items_location", "collection_items", ["location_id"])
    if not _has_table("audit_sessions"):
        op.create_table(
            "audit_sessions",
            sa.Column("id", _uuid(), primary_key=True),
            sa.Column(
                "location_id", _uuid(), sa.ForeignKey("locations.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("include_descendants", sa.Boolean(), server_default=sa.true()),
            sa.Column("status", sa.String(20), server_default="open"),
            sa.Column("notes", sa.Text()),
            sa.Column("closed_at", sa.DateTime()),
            sa.Column("applied_at", sa.DateTime()),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_audit_sessions_location_id", "audit_sessions", ["location_id"])
    if not _has_table("audit_entries"):
        op.create_table(
            "audit_entries",
            sa.Column("id", _uuid(), primary_key=True),
            sa.Column(
                "session_id", _uuid(), sa.ForeignKey("audit_sessions.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "collection_item_id", _uuid(),
                sa.ForeignKey("collection_items.id", ondelete="CASCADE"), nullable=False,
            ),
            sa.Column("status", sa.String(20), server_default="pending"),
            sa.Column(
                "previous_location_id", _uuid(),
                sa.ForeignKey("locations.id", ondelete="SET NULL"),
            ),
            sa.Column("checked_at", sa.DateTime()),
            sa.UniqueConstraint("session_id", "collection_item_id"),
        )
        op.create_index("ix_audit_entries_session_id", "audit_entries", ["session_id"])


def downgrade() -> None:
    op.drop_table("audit_entries")
    op.drop_table("audit_sessions")
    with op.batch_alter_table("collection_items") as batch:
        batch.drop_index("ix_collection_items_location")
        batch.drop_column("location_id")
    op.drop_table("locations")
