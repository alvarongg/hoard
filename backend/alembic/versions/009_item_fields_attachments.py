"""item serial/lot/region, warranty, document attachments, item relations

Revision ID: 009_item_fields
Revises: 008
Create Date: 2026-12-01

Production applies the same changes idempotently from
``core.bootstrap.ensure_schema``; every step here checks first.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "009_item_fields"
down_revision: str | None = "008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _cols(table: str) -> set[str]:
    insp = sa.inspect(op.get_bind())
    return {c["name"] for c in insp.get_columns(table)} if insp.has_table(table) else set()


def _add(table: str, column: sa.Column) -> None:
    if column.name not in _cols(table):
        op.add_column(table, column)


def _uuid() -> postgresql.UUID:
    return postgresql.UUID(as_uuid=False)


def _fk_item(column: str) -> sa.Column:
    return sa.Column(
        column, _uuid(), sa.ForeignKey("collection_items.id", ondelete="CASCADE"), nullable=False
    )


def upgrade() -> None:
    _add("collection_items", sa.Column("serial_number", sa.String(100)))
    _add("collection_items", sa.Column("lot_number", sa.String(100)))
    _add("collection_items", sa.Column("region", sa.String(50)))
    _add("collection_items", sa.Column("warranty_expires_on", sa.Date()))
    insp = sa.inspect(op.get_bind())
    if not insp.has_table("item_attachments"):
        op.create_table(
            "item_attachments",
            sa.Column("id", _uuid(), primary_key=True),
            _fk_item("collection_item_id"),
            sa.Column("kind", sa.String(30), nullable=False, server_default="other"),
            sa.Column("file_path", sa.String(1000), nullable=False),
            sa.Column("file_name", sa.String(255), nullable=False),
            sa.Column("file_size", sa.Integer(), nullable=False),
            sa.Column("mime_type", sa.String(100), nullable=False),
            sa.Column("title", sa.String(200)),
            sa.Column("uploaded_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
        op.create_index(
            "ix_item_attachments_collection_item_id", "item_attachments", ["collection_item_id"]
        )
    if not insp.has_table("item_relations"):
        op.create_table(
            "item_relations",
            sa.Column("id", _uuid(), primary_key=True),
            _fk_item("from_item_id"),
            _fk_item("to_item_id"),
            sa.Column("relation_type", sa.String(30), nullable=False),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.UniqueConstraint(
                "from_item_id", "to_item_id", "relation_type", name="uq_item_relations_triple"
            ),
        )
        op.create_index("ix_item_relations_from_item_id", "item_relations", ["from_item_id"])
        op.create_index("ix_item_relations_to_item_id", "item_relations", ["to_item_id"])


def downgrade() -> None:
    op.drop_table("item_relations")
    op.drop_table("item_attachments")
    for column in ("warranty_expires_on", "region", "lot_number", "serial_number"):
        if column in _cols("collection_items"):
            op.drop_column("collection_items", column)
