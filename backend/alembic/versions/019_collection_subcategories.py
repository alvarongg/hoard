"""N sub-categories per collection

Revision ID: 019_collection_subcategories
Revises: 018_wishlist_collections
Create Date: 2026-12-01

Adds ``collection_sub_categories`` and backfills it from the legacy
``collections.restricted_to_sub_category_id`` (which stays as the first one).
Idempotent: production also creates the table and backfill from ``core.bootstrap``.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "019_collection_subcategories"
down_revision: str | None = "018_wishlist_collections"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLE = "collection_sub_categories"


def upgrade() -> None:
    if not sa.inspect(op.get_bind()).has_table(TABLE):
        op.create_table(
            TABLE,
            sa.Column("collection_id", sa.Uuid(), nullable=False),
            sa.Column("sub_category_id", sa.Uuid(), nullable=False),
            sa.Column(
                "created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False
            ),
            sa.Column(
                "updated_at", sa.DateTime(), server_default=sa.func.now(), nullable=False
            ),
            sa.ForeignKeyConstraint(
                ["collection_id"], ["collections.id"],
                name="fk_collection_sub_categories_collection", ondelete="CASCADE",
            ),
            sa.ForeignKeyConstraint(
                ["sub_category_id"], ["sub_categories.id"],
                name="fk_collection_sub_categories_sub_category", ondelete="RESTRICT",
            ),
            sa.PrimaryKeyConstraint(
                "collection_id", "sub_category_id", name="pk_collection_sub_categories"
            ),
        )
    op.execute(
        "INSERT INTO collection_sub_categories (collection_id, sub_category_id) "
        "SELECT c.id, c.restricted_to_sub_category_id FROM collections c "
        "WHERE c.restricted_to_sub_category_id IS NOT NULL "
        "AND NOT EXISTS (SELECT 1 FROM collection_sub_categories s "
        "WHERE s.collection_id = c.id "
        "AND s.sub_category_id = c.restricted_to_sub_category_id)"
    )


def downgrade() -> None:
    op.drop_table(TABLE)
