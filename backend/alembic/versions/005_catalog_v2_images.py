"""catalog format v2 columns, catalog_images mirror table, component keys

Revision ID: 005
Revises: 004
Create Date: 2026-11-30

Production is not driven by Alembic: ``core.bootstrap.ensure_schema`` applies
the same changes idempotently at startup. Every step here checks first so the
two paths can run in any order.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "005"
down_revision: str | None = "004"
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
    _add("catalogs", sa.Column("kind", sa.String(30)))
    _add("catalogs", sa.Column("brand", sa.String(200)))
    _add("catalogs", sa.Column("platform", sa.String(100)))
    _add("catalogs", sa.Column("media", sa.String(30)))
    _add("catalogs", sa.Column("components", json_t))
    _add("catalog_items", sa.Column("release_year", sa.Integer()))
    _add("catalog_items", sa.Column("country", sa.String(100)))
    _add("catalog_items", sa.Column("components", json_t))
    _add("standard_components", sa.Column("key", sa.String(50)))
    _add("standard_components", sa.Column("name_en", sa.String(100)))
    _add(
        "standard_components",
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.true()),
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_catalogs_kind ON catalogs (kind)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_catalogs_brand ON catalogs (brand)")
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_catalog_items_release_year ON catalog_items (release_year)"
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_catalog_items_country ON catalog_items (country)")
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_catalog_items_cf_platform "
        "ON catalog_items ((custom_fields->>'platform'))"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_catalog_items_cf_genre "
        "ON catalog_items ((custom_fields->>'genre'))"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_catalog_items_catalog_title "
        "ON catalog_items (catalog_id, title)"
    )
    if not sa.inspect(op.get_bind()).has_table("catalog_images"):
        op.create_table(
            "catalog_images",
            sa.Column("id", postgresql.UUID(as_uuid=False), primary_key=True),
            sa.Column("url_hash", sa.String(64), nullable=False, unique=True),
            sa.Column("source_url", sa.String(2000), nullable=False),
            sa.Column("status", sa.String(12), nullable=False, server_default="pending"),
            sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("error", sa.Text()),
            sa.Column("size_bytes", sa.BigInteger()),
            sa.Column("width", sa.Integer()),
            sa.Column("height", sa.Integer()),
            sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
        op.create_index("ix_catalog_images_status", "catalog_images", ["status"])


def downgrade() -> None:
    op.drop_table("catalog_images")
    for table, cols in (
        ("standard_components", ("is_default", "name_en", "key")),
        ("catalog_items", ("components", "country", "release_year")),
        ("catalogs", ("components", "media", "platform", "brand", "kind")),
    ):
        for col in cols:
            op.drop_column(table, col)
