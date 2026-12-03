"""consumables v2: reusable tools and expiry date

Revision ID: 026_consumables_v2
Revises: 025_consumables
Create Date: 2026-12-03

Idempotent: production applies the same columns from ``core.bootstrap``
(``NEW_COLUMNS``), so every step checks first.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "026_consumables_v2"
down_revision: str | None = "025_consumables"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    insp = sa.inspect(op.get_bind())
    have = {c["name"] for c in insp.get_columns("consumables")}
    added_flag = "consumes_on_use" not in have
    if added_flag:
        op.add_column(
            "consumables",
            sa.Column(
                "consumes_on_use", sa.Boolean(), nullable=False, server_default=sa.true()
            ),
        )
    if "expires_on" not in have:
        op.add_column("consumables", sa.Column("expires_on", sa.Date(), nullable=True))
    if "expiry_warn_days" not in have:
        op.add_column(
            "consumables",
            sa.Column("expiry_warn_days", sa.Integer(), nullable=False, server_default="30"),
        )
    if added_flag:
        op.execute(
            sa.text("UPDATE consumables SET consumes_on_use = :f WHERE category = 'tools'")
            .bindparams(f=False)
        )


def downgrade() -> None:
    with op.batch_alter_table("consumables") as batch:
        batch.drop_column("expiry_warn_days")
        batch.drop_column("expires_on")
        batch.drop_column("consumes_on_use")
