"""manual PriceCharting URL per catalog / collection / wishlist item

Revision ID: 017_pricecharting_url
Revises: 016_search_fts
Create Date: 2026-12-01

Adds ``pricecharting_url`` to catalog_items, collection_items and wishlist_items
and ``price_watches.url_changed_at``. Idempotent (production also applies the same
columns from ``core.bootstrap``).
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "017_pricecharting_url"
down_revision: str | None = "016_search_fts"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_URL_TABLES = ("catalog_items", "collection_items", "wishlist_items")


def _columns(table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade() -> None:
    for table in _URL_TABLES:
        if "pricecharting_url" not in _columns(table):
            with op.batch_alter_table(table) as batch:
                batch.add_column(sa.Column("pricecharting_url", sa.String(2000)))
    if "url_changed_at" not in _columns("price_watches"):
        with op.batch_alter_table("price_watches") as batch:
            batch.add_column(sa.Column("url_changed_at", sa.DateTime()))


def downgrade() -> None:
    with op.batch_alter_table("price_watches") as batch:
        batch.drop_column("url_changed_at")
    for table in _URL_TABLES:
        with op.batch_alter_table(table) as batch:
            batch.drop_column("pricecharting_url")
