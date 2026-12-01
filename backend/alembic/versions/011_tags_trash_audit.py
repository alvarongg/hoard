"""trash (deleted_at), audit log and saved smart lists

Revision ID: 011_tags_trash_audit
Revises: 008
Create Date: 2026-12-01

Production applies the same changes idempotently from
``core.bootstrap.ensure_schema``; every step here checks first.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "011_tags_trash_audit"
down_revision: str | None = "010_loans_maintenance"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TRASHABLE = ("collection_items", "catalog_items", "wishlist_items")


def _cols(table: str) -> set[str]:
    insp = sa.inspect(op.get_bind())
    return {c["name"] for c in insp.get_columns(table)} if insp.has_table(table) else set()


def upgrade() -> None:
    bind = op.get_bind()
    for table in _TRASHABLE:
        if "deleted_at" not in _cols(table):
            op.add_column(table, sa.Column("deleted_at", sa.DateTime(), nullable=True))
    from api.models.audit_log import AuditLog, SavedFilter

    AuditLog.__table__.create(bind, checkfirst=True)
    SavedFilter.__table__.create(bind, checkfirst=True)


def downgrade() -> None:
    op.drop_table("saved_filters")
    op.drop_table("audit_log")
    for table in _TRASHABLE:
        if "deleted_at" in _cols(table):
            op.drop_column(table, "deleted_at")
