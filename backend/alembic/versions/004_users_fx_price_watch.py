"""users, api_tokens, fx_rates, price_watches, price_observations

Revision ID: 004
Revises: 003
Create Date: 2026-11-30

Tables are also created idempotently at startup (core.bootstrap.ensure_schema),
so this migration skips tables that already exist.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "004"
down_revision: str | None = "003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _uuid():
    return postgresql.UUID(as_uuid=False)


def _json():
    return postgresql.JSONB()


def _missing(name: str) -> bool:
    return name not in sa.inspect(op.get_bind()).get_table_names()


def upgrade() -> None:
    ts = lambda: [  # noqa: E731
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
    ]
    if _missing("users"):
        op.create_table(
            "users",
            sa.Column("id", _uuid(), primary_key=True),
            sa.Column("username", sa.String(64), nullable=False, unique=True),
            sa.Column("display_name", sa.String(120)),
            sa.Column("password_hash", sa.String(255), nullable=False),
            sa.Column("role", sa.String(16), nullable=False, server_default="user"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("must_change_password", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("last_login_at", sa.DateTime()),
            *ts(),
        )
    if _missing("api_tokens"):
        op.create_table(
            "api_tokens",
            sa.Column("id", _uuid(), primary_key=True),
            sa.Column("user_id", _uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("name", sa.String(100), nullable=False),
            sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
            sa.Column("token_prefix", sa.String(16), nullable=False),
            sa.Column("scope", sa.String(16), nullable=False, server_default="extension"),
            sa.Column("last_used_at", sa.DateTime()),
            sa.Column("revoked", sa.Boolean(), nullable=False, server_default=sa.false()),
            *ts(),
        )
    if _missing("fx_rates"):
        op.create_table(
            "fx_rates",
            sa.Column("id", _uuid(), primary_key=True),
            sa.Column("rate_date", sa.Date(), nullable=False),
            sa.Column("rate_type", sa.String(24), nullable=False),
            sa.Column("buy", sa.Numeric(14, 4)),
            sa.Column("sell", sa.Numeric(14, 4)),
            sa.Column("source", sa.String(40), nullable=False, server_default="dolarapi"),
            sa.Column("fetched_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.UniqueConstraint("rate_date", "rate_type", name="uq_fx_date_type"),
        )
        op.create_index("ix_fx_rates_rate_date", "fx_rates", ["rate_date"])
        op.create_index("ix_fx_rates_rate_type", "fx_rates", ["rate_type"])
    if _missing("price_watches"):
        op.create_table(
            "price_watches",
            sa.Column("id", _uuid(), primary_key=True),
            sa.Column("wishlist_item_id", _uuid(),
                      sa.ForeignKey("wishlist_items.id", ondelete="CASCADE"), nullable=False),
            sa.Column("url", sa.String(2000), nullable=False),
            sa.Column("domain", sa.String(255), nullable=False),
            sa.Column("selectors", _json(), nullable=False),
            sa.Column("interval_minutes", sa.Integer(), nullable=False, server_default="360"),
            sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("currency_hint", sa.String(3)),
            sa.Column("check_requested_at", sa.DateTime()),
            sa.Column("last_checked_at", sa.DateTime()),
            sa.Column("last_status", sa.String(10)),
            sa.Column("last_error", sa.String(500)),
            sa.Column("last_name", sa.String(500)),
            sa.Column("last_price", sa.Numeric(14, 2)),
            sa.Column("last_currency", sa.String(3)),
            sa.Column("last_in_stock", sa.Boolean()),
            sa.Column("created_by", _uuid(), sa.ForeignKey("users.id", ondelete="SET NULL")),
            *ts(),
        )
        op.create_index("ix_price_watches_wishlist_item_id", "price_watches", ["wishlist_item_id"])
    if _missing("price_observations"):
        op.create_table(
            "price_observations",
            sa.Column("id", _uuid(), primary_key=True),
            sa.Column("watch_id", _uuid(),
                      sa.ForeignKey("price_watches.id", ondelete="CASCADE"), nullable=False),
            sa.Column("observed_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.Column("ok", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("error", sa.String(500)),
            sa.Column("name_text", sa.String(500)),
            sa.Column("price_text", sa.String(200)),
            sa.Column("stock_text", sa.String(300)),
            sa.Column("price", sa.Numeric(14, 2)),
            sa.Column("currency", sa.String(3)),
            sa.Column("in_stock", sa.Boolean()),
            sa.Column("price_usd", sa.Numeric(14, 2)),
            sa.Column("price_ars", sa.Numeric(16, 2)),
            sa.Column("fx_rate", sa.Numeric(14, 4)),
            sa.Column("fx_type", sa.String(24)),
        )
        op.create_index("ix_price_observations_watch_id", "price_observations", ["watch_id"])
        op.create_index("ix_price_observations_observed_at", "price_observations", ["observed_at"])


def downgrade() -> None:
    for table in ("price_observations", "price_watches", "fx_rates", "api_tokens", "users"):
        op.drop_table(table)
