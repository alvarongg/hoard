"""sources, external links, photo-mirror retry state, global price watches, part types

Revision ID: 007
Revises: 006
Create Date: 2026-12-01

Production applies the same changes idempotently from
``core.bootstrap.ensure_schema``; every step here checks first.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "007"
down_revision: str | None = "006"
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
    _add("catalogs", sa.Column("sources", json_t))
    _add("catalog_items", sa.Column("sources", json_t))
    _add("catalog_items", sa.Column("external_links", json_t))
    _add("catalog_images", sa.Column("error_kind", sa.String(30)))
    _add("catalog_images", sa.Column("retry_at", sa.DateTime()))
    _add("price_watches", sa.Column("source", sa.String(30)))
    _add("price_observations", sa.Column("extra_texts", json_t))
    _add("price_observations", sa.Column("extra_prices", json_t))
    _add("price_observations", sa.Column("resolved_url", sa.String(2000)))
    _add("price_observations", sa.Column("structured_price_text", sa.String(200)))
    _add("price_observations", sa.Column("picked_price_text", sa.String(200)))
    if not sa.inspect(op.get_bind()).has_table("part_types"):
        op.create_table(
            "part_types",
            sa.Column("id", postgresql.UUID(as_uuid=False), primary_key=True),
            sa.Column("key", sa.String(50), nullable=False, unique=True),
            sa.Column("name_es", sa.String(100), nullable=False),
            sa.Column("name_en", sa.String(100)),
            sa.Column("role", sa.String(20), nullable=False, server_default="accessory"),
            sa.Column("icon", sa.String(50)),
            sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("is_builtin", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )


def downgrade() -> None:
    op.drop_table("part_types")
    for col in (
        "picked_price_text", "structured_price_text", "resolved_url", "extra_prices", "extra_texts"
    ):
        op.drop_column("price_observations", col)
    op.drop_column("price_watches", "source")
    for col in ("retry_at", "error_kind"):
        op.drop_column("catalog_images", col)
    op.drop_column("catalog_items", "external_links")
    op.drop_column("catalog_items", "sources")
    op.drop_column("catalogs", "sources")
