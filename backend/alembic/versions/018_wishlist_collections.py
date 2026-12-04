"""wishlist item <-> collections link (one entry sought for N collections)

Revision ID: 018_wishlist_collections
Revises: 017_pricecharting_url
Create Date: 2026-12-01

Creates ``wishlist_item_collections`` and backfills it from the legacy
``wishlist_items.collection_id`` (which stays as the entry's primary collection).
Idempotent (production also creates the table/backfill from ``core.bootstrap``).
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "018_wishlist_collections"
down_revision: str | None = "017_pricecharting_url"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

BACKFILL = (
    "INSERT INTO wishlist_item_collections (wishlist_item_id, collection_id) "
    "SELECT w.id, w.collection_id FROM wishlist_items w "
    "WHERE NOT EXISTS (SELECT 1 FROM wishlist_item_collections l "
    "WHERE l.wishlist_item_id = w.id AND l.collection_id = w.collection_id)"
)


def upgrade() -> None:
    if not sa.inspect(op.get_bind()).has_table("wishlist_item_collections"):
        op.create_table(
            "wishlist_item_collections",
            sa.Column(
                "wishlist_item_id",
                postgresql.UUID(as_uuid=False),
                sa.ForeignKey(
                    "wishlist_items.id",
                    name="fk_wishlist_item_collections_item",
                    ondelete="CASCADE",
                ),
                primary_key=True,
            ),
            sa.Column(
                "collection_id",
                postgresql.UUID(as_uuid=False),
                sa.ForeignKey(
                    "collections.id",
                    name="fk_wishlist_item_collections_collection",
                    ondelete="CASCADE",
                ),
                primary_key=True,
            ),
        )
        op.create_index(
            "ix_wishlist_item_collections_collection",
            "wishlist_item_collections",
            ["collection_id"],
        )
    op.execute(BACKFILL)


def downgrade() -> None:
    op.drop_index(
        "ix_wishlist_item_collections_collection",
        table_name="wishlist_item_collections",
    )
    op.drop_table("wishlist_item_collections")
