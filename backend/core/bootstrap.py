"""Startup tasks: create missing tables and the first admin user."""

from __future__ import annotations

import logging
import os
import secrets
from pathlib import Path

from sqlalchemy import func, inspect, select, text
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from api.models import Base  # noqa: F401  (imports every model)
from api.models.user import User
from core.config import get_settings
from core.security import hash_password

logger = logging.getLogger(__name__)


#: Columns added after the first release: (table, column, postgres type, sqlite type).
#: ``create_all`` never alters existing tables, so these are added idempotently.
NEW_COLUMNS: tuple[tuple[str, str, str, str], ...] = (
    ("catalogs", "kind", "VARCHAR(30)", "VARCHAR(30)"),
    ("catalogs", "brand", "VARCHAR(200)", "VARCHAR(200)"),
    ("catalogs", "platform", "VARCHAR(100)", "VARCHAR(100)"),
    ("catalogs", "media", "VARCHAR(30)", "VARCHAR(30)"),
    ("catalogs", "components", "JSONB", "JSON"),
    ("catalog_items", "release_year", "INTEGER", "INTEGER"),
    ("catalog_items", "country", "VARCHAR(100)", "VARCHAR(100)"),
    ("catalog_items", "components", "JSONB", "JSON"),
    ("standard_components", "key", "VARCHAR(50)", "VARCHAR(50)"),
    ("standard_components", "name_en", "VARCHAR(100)", "VARCHAR(100)"),
    ("standard_components", "is_default", "BOOLEAN NOT NULL DEFAULT TRUE",
     "BOOLEAN NOT NULL DEFAULT 1"),
)

#: Indexes that back the faceted catalog search (PostgreSQL only; ``IF NOT EXISTS``).
PG_INDEXES: tuple[str, ...] = (
    "CREATE INDEX IF NOT EXISTS ix_catalogs_kind ON catalogs (kind)",
    "CREATE INDEX IF NOT EXISTS ix_catalogs_brand ON catalogs (brand)",
    "CREATE INDEX IF NOT EXISTS ix_catalog_items_release_year ON catalog_items (release_year)",
    "CREATE INDEX IF NOT EXISTS ix_catalog_items_country ON catalog_items (country)",
    "CREATE INDEX IF NOT EXISTS ix_catalog_items_cf_platform "
    "ON catalog_items ((custom_fields->>'platform'))",
    "CREATE INDEX IF NOT EXISTS ix_catalog_items_cf_genre "
    "ON catalog_items ((custom_fields->>'genre'))",
    "CREATE INDEX IF NOT EXISTS ix_catalog_items_catalog_title "
    "ON catalog_items (catalog_id, title)",
)


def _add_missing_columns(sync_conn: Connection) -> None:
    insp = inspect(sync_conn)
    is_pg = sync_conn.dialect.name == "postgresql"
    for table, column, pg_type, sqlite_type in NEW_COLUMNS:
        if not insp.has_table(table):
            continue
        if is_pg:
            sync_conn.execute(
                text(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {column} {pg_type}")
            )
        elif column not in {c["name"] for c in insp.get_columns(table)}:
            sync_conn.execute(
                text(f"ALTER TABLE {table} ADD COLUMN {column} {sqlite_type}")
            )
    if is_pg:
        for stmt in PG_INDEXES:
            sync_conn.execute(text(stmt))


async def ensure_schema(engine: AsyncEngine) -> None:
    """Create missing tables, then add the columns/indexes introduced later."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await conn.run_sync(_add_missing_columns)


async def ensure_admin(session: AsyncSession) -> str | None:
    """Create the first admin when there are no users. Returns a note or None.

    The password comes from ``ADMIN_PASSWORD``; when unset a random one is
    generated and written (mode 0600) to ``BACKUP_DIR/initial_admin_password.txt``
    -- never to the logs.
    """
    count = (await session.execute(select(func.count()).select_from(User))).scalar_one()
    if count:
        return None
    settings = get_settings()
    password = settings.ADMIN_PASSWORD
    generated = not password
    if generated:
        password = secrets.token_urlsafe(14)
    session.add(
        User(
            username=settings.ADMIN_USERNAME,
            display_name="Administrator",
            password_hash=hash_password(password),
            role="admin",
            must_change_password=generated,
        )
    )
    await session.commit()
    if generated:
        path = Path(settings.BACKUP_DIR) / "initial_admin_password.txt"
        path.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w") as fh:
            fh.write(f"username: {settings.ADMIN_USERNAME}\npassword: {password}\n")
        logger.warning("Initial admin created; credentials written to %s", path)
        return str(path)
    logger.info("Initial admin %r created from ADMIN_PASSWORD", settings.ADMIN_USERNAME)
    return "env"
