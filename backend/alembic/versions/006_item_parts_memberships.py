"""item parts, authenticity, goals, photo tags, collection memberships

Revision ID: 006
Revises: 005
Create Date: 2026-12-01

Production applies the same changes idempotently from
``core.bootstrap.ensure_schema``; every step here checks first.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "006"
down_revision: str | None = "005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _cols(table: str) -> set[str]:
    insp = sa.inspect(op.get_bind())
    return {c["name"] for c in insp.get_columns(table)} if insp.has_table(table) else set()


def _add(table: str, column: sa.Column) -> None:
    if column.name not in _cols(table):
        op.add_column(table, column)


def upgrade() -> None:
    json_t = postgresql.JSONB()
    _add(
        "collection_items",
        sa.Column("authenticity", sa.String(20), nullable=False, server_default="original"),
    )
    _add("collection_items", sa.Column("acquisition_source", sa.String(200)))
    _add(
        "collection_items",
        sa.Column("to_complete", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    _add(
        "collection_items",
        sa.Column("to_improve", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    _add("collection_items", sa.Column("improve_parts", json_t))
    _add("collection_items", sa.Column("parts_summary", json_t))
    _add("item_components", sa.Column("component_key", sa.String(50)))
    _add("item_components", sa.Column("role", sa.String(30)))
    _add("item_images", sa.Column("component_key", sa.String(50)))
    if not sa.inspect(op.get_bind()).has_table("collection_item_memberships"):
        op.create_table(
            "collection_item_memberships",
            sa.Column(
                "collection_id",
                postgresql.UUID(as_uuid=False),
                sa.ForeignKey("collections.id", ondelete="CASCADE"),
                primary_key=True,
            ),
            sa.Column(
                "collection_item_id",
                postgresql.UUID(as_uuid=False),
                sa.ForeignKey("collection_items.id", ondelete="CASCADE"),
                primary_key=True,
            ),
            sa.Column("added_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
    op.execute(
        "UPDATE collection_items SET authenticity = 'bootleg' "
        "WHERE is_authentic = false AND authenticity = 'original'"
    )
    op.execute(
        "INSERT INTO collection_item_memberships (collection_id, collection_item_id, added_at) "
        "SELECT ci.collection_id, ci.id, CURRENT_TIMESTAMP FROM collection_items ci "
        "WHERE NOT EXISTS (SELECT 1 FROM collection_item_memberships m "
        "WHERE m.collection_id = ci.collection_id AND m.collection_item_id = ci.id)"
    )


def downgrade() -> None:
    op.drop_table("collection_item_memberships")
    op.drop_column("item_images", "component_key")
    for col in ("role", "component_key"):
        op.drop_column("item_components", col)
    for col in (
        "parts_summary", "improve_parts", "to_improve", "to_complete",
        "acquisition_source", "authenticity",
    ):
        op.drop_column("collection_items", col)
