"""search: accent-folded search_text, trigram + full-text indexes

Revision ID: 016_search_fts
Revises: 008
Create Date: 2026-12-01

Adds ``catalog_items.search_text`` (lowercase, accent-free title/subtitle/alternate
titles), backfills it and, on PostgreSQL, creates ``pg_trgm`` (when the role is
allowed to) and the GIN trigram / ``to_tsvector('simple', ...)`` indexes. Production
applies the same idempotent steps from ``core.bootstrap.ensure_schema``.
"""

from collections.abc import Sequence

from alembic import op
from core.search_setup import ensure_search_support

revision: str = "016_search_fts"
down_revision: str | None = "014_fx_prices"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    ensure_search_support(op.get_bind())


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP INDEX IF EXISTS ix_catalog_items_search_text_fts")
        op.execute("DROP INDEX IF EXISTS ix_catalog_items_search_text_trgm")
    with op.batch_alter_table("catalog_items") as batch:
        batch.drop_column("search_text")
