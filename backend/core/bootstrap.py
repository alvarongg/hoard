"""Startup tasks: create missing tables and the first admin user."""

from __future__ import annotations

import logging
import os
import secrets
from pathlib import Path

from sqlalchemy import func, inspect, select, text
from sqlalchemy.engine import Connection
from sqlalchemy.engine.reflection import Inspector
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from api.models import Base  # noqa: F401  (imports every model)
from api.models.user import User
from core.barcode_backfill import backfill_catalog_barcodes
from core.config import get_settings
from core.search_setup import ensure_search_support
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
    # Stage 2/3: parts, authenticity, goals, photo tagging.
    ("collection_items", "authenticity", "VARCHAR(20) NOT NULL DEFAULT 'original'",
     "VARCHAR(20) NOT NULL DEFAULT 'original'"),
    ("collection_items", "acquisition_source", "VARCHAR(200)", "VARCHAR(200)"),
    ("collection_items", "to_complete", "BOOLEAN NOT NULL DEFAULT FALSE",
     "BOOLEAN NOT NULL DEFAULT 0"),
    ("collection_items", "to_improve", "BOOLEAN NOT NULL DEFAULT FALSE",
     "BOOLEAN NOT NULL DEFAULT 0"),
    ("collection_items", "improve_parts", "JSONB", "JSON"),
    ("collection_items", "parts_summary", "JSONB", "JSON"),
    ("item_components", "component_key", "VARCHAR(50)", "VARCHAR(50)"),
    ("item_components", "role", "VARCHAR(30)", "VARCHAR(30)"),
    ("item_images", "component_key", "VARCHAR(50)", "VARCHAR(50)"),
    # R1: sources, external links, photo-mirror retry state, global price watches.
    ("catalogs", "sources", "JSONB", "JSON"),
    ("catalog_items", "sources", "JSONB", "JSON"),
    ("catalog_items", "external_links", "JSONB", "JSON"),
    ("catalog_images", "error_kind", "VARCHAR(30)", "VARCHAR(30)"),
    ("catalog_images", "retry_at", "TIMESTAMP", "DATETIME"),
    ("price_watches", "source", "VARCHAR(30)", "VARCHAR(30)"),
    ("price_watches", "url_changed_at", "TIMESTAMP", "DATETIME"),
    # Watch editing, stock detection and per-watch currency (023).
    ("price_watches", "label", "VARCHAR(200)", "VARCHAR(200)"),
    ("price_watches", "currency_override", "VARCHAR(3)", "VARCHAR(3)"),
    ("price_watches", "number_format", "VARCHAR(10) NOT NULL DEFAULT 'auto'",
     "VARCHAR(10) NOT NULL DEFAULT 'auto'"),
    ("price_watches", "config_version", "INTEGER NOT NULL DEFAULT 1",
     "INTEGER NOT NULL DEFAULT 1"),
    ("price_watches", "readings_valid_from", "TIMESTAMP", "DATETIME"),
    ("price_watches", "item_condition", "VARCHAR(20)", "VARCHAR(20)"),
    ("price_watches", "item_completeness", "VARCHAR(20)", "VARCHAR(20)"),
    ("price_watches", "last_stock_status", "VARCHAR(20)", "VARCHAR(20)"),
    ("price_watches", "last_stock_quantity", "INTEGER", "INTEGER"),
    ("price_watches", "prev_stock_status", "VARCHAR(20)", "VARCHAR(20)"),
    ("price_watches", "stock_changed_at", "TIMESTAMP", "DATETIME"),
    ("price_watches", "last_stock_source", "VARCHAR(10)", "VARCHAR(10)"),
    ("price_watches", "last_stock_reason", "VARCHAR(100)", "VARCHAR(100)"),
    ("price_daily_entries", "stock_status", "VARCHAR(20)", "VARCHAR(20)"),
    ("price_daily_entries", "stock_quantity", "INTEGER", "INTEGER"),
    ("price_observations", "stock_status", "VARCHAR(20)", "VARCHAR(20)"),
    ("price_observations", "stock_quantity", "INTEGER", "INTEGER"),
    ("price_observations", "stock_source", "VARCHAR(10)", "VARCHAR(10)"),
    ("price_observations", "stock_reason", "VARCHAR(100)", "VARCHAR(100)"),
    ("price_observations", "currency_source", "VARCHAR(12)", "VARCHAR(12)"),
    ("price_observations", "config_version", "INTEGER", "INTEGER"),
    ("catalog_items", "pricecharting_url", "VARCHAR(2000)", "VARCHAR(2000)"),
    ("collection_items", "pricecharting_url", "VARCHAR(2000)", "VARCHAR(2000)"),
    ("wishlist_items", "pricecharting_url", "VARCHAR(2000)", "VARCHAR(2000)"),
    ("price_observations", "extra_texts", "JSONB", "JSON"),
    ("price_observations", "extra_prices", "JSONB", "JSON"),
    ("price_observations", "resolved_url", "VARCHAR(2000)", "VARCHAR(2000)"),
    ("price_observations", "structured_price_text", "VARCHAR(200)", "VARCHAR(200)"),
    ("price_observations", "picked_price_text", "VARCHAR(200)", "VARCHAR(200)"),
    # B1: serial / lot / region, warranty.
    ("collection_items", "serial_number", "VARCHAR(100)", "VARCHAR(100)"),
    ("collection_items", "lot_number", "VARCHAR(100)", "VARCHAR(100)"),
    ("collection_items", "region", "VARCHAR(50)", "VARCHAR(50)"),
    ("collection_items", "warranty_expires_on", "DATE", "DATE"),
    ("maintenance_schedules", "interval_days", "INTEGER", "INTEGER"),
    # Consumables: idempotency flag of the stock deduction of a maintenance task (025).
    ("maintenance_schedules", "stock_deducted_at", "TIMESTAMP", "DATETIME"),
    # Trash (soft delete).
    ("collection_items", "deleted_at", "TIMESTAMP", "DATETIME"),
    ("catalog_items", "deleted_at", "TIMESTAMP", "DATETIME"),
    ("wishlist_items", "deleted_at", "TIMESTAMP", "DATETIME"),
    # Location tree: structured location of each copy.
    ("collection_items", "location_id", "UUID REFERENCES locations(id) ON DELETE SET NULL",
     "CHAR(36) REFERENCES locations(id) ON DELETE SET NULL"),
    # Scanner/EAN matching: canonical barcode (see core.barcode).
    ("catalog_items", "barcode", "VARCHAR(32)", "VARCHAR(32)"),
    ("collection_items", "barcode", "VARCHAR(32)", "VARCHAR(32)"),
    # Variant grouping: same product across regions/languages (core.variant_key).
    ("catalog_items", "variant_key", "VARCHAR(40)", "VARCHAR(40)"),
    # Consumables v2 (026): reusable tools, expiry date.
    ("consumables", "consumes_on_use", "BOOLEAN NOT NULL DEFAULT TRUE",
     "BOOLEAN NOT NULL DEFAULT 1"),
    ("consumables", "expires_on", "DATE", "DATE"),
    ("consumables", "expiry_warn_days", "INTEGER NOT NULL DEFAULT 30",
     "INTEGER NOT NULL DEFAULT 30"),
)

#: One-shot (only when ``consumes_on_use`` is first added): existing tools are reusable.
TOOLS_REUSABLE_BACKFILL: str = (
    "UPDATE consumables SET consumes_on_use = :f WHERE category = 'tools'"
)

#: Barcode indexes, created on both dialects (``IF NOT EXISTS``).
BARCODE_INDEXES: tuple[str, ...] = (
    "CREATE INDEX IF NOT EXISTS ix_catalog_items_barcode ON catalog_items (barcode)",
    "CREATE INDEX IF NOT EXISTS ix_collection_items_barcode ON collection_items (barcode)",
    "CREATE INDEX IF NOT EXISTS ix_catalog_items_variant_key ON catalog_items (variant_key)",
)

#: Idempotent data backfills run after the columns/tables exist (both dialects).
BACKFILLS: tuple[str, ...] = (
    # is_authentic=false used to mean "bootleg".
    "UPDATE collection_items SET authenticity = 'bootleg' "
    "WHERE is_authentic = :f AND authenticity = 'original'",
    # Every copy is a member of its home collection.
    "INSERT INTO collection_item_memberships (collection_id, collection_item_id, added_at) "
    "SELECT ci.collection_id, ci.id, CURRENT_TIMESTAMP FROM collection_items ci "
    "WHERE NOT EXISTS (SELECT 1 FROM collection_item_memberships m "
    "WHERE m.collection_id = ci.collection_id AND m.collection_item_id = ci.id)",
)

#: Every wishlist entry is linked to its primary collection (N:M link table).
WISHLIST_LINK_BACKFILL: str = (
    "INSERT INTO wishlist_item_collections (wishlist_item_id, collection_id) "
    "SELECT w.id, w.collection_id FROM wishlist_items w "
    "WHERE NOT EXISTS (SELECT 1 FROM wishlist_item_collections l "
    "WHERE l.wishlist_item_id = w.id AND l.collection_id = w.collection_id)"
)

#: Every single_category collection links its legacy sub-category (W3-B).
SUB_CATEGORY_BACKFILL: str = (
    "INSERT INTO collection_sub_categories (collection_id, sub_category_id) "
    "SELECT c.id, c.restricted_to_sub_category_id FROM collections c "
    "WHERE c.restricted_to_sub_category_id IS NOT NULL "
    "AND NOT EXISTS (SELECT 1 FROM collection_sub_categories s "
    "WHERE s.collection_id = c.id AND s.sub_category_id = c.restricted_to_sub_category_id)"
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
    # R2: collection search and dashboard.
    "CREATE INDEX IF NOT EXISTS ix_memberships_item ON collection_item_memberships "
    "(collection_item_id)",
    "CREATE INDEX IF NOT EXISTS ix_collection_items_catalog ON collection_items (catalog_item_id)",
    "CREATE INDEX IF NOT EXISTS ix_collection_items_created ON collection_items (created_at)",
    "CREATE INDEX IF NOT EXISTS ix_item_images_item ON item_images (collection_item_id)",
    "CREATE INDEX IF NOT EXISTS ix_price_obs_watch_time ON price_observations "
    "(watch_id, observed_at)",
    "CREATE INDEX IF NOT EXISTS ix_price_history_item_cond ON catalog_price_history "
    "(catalog_item_id, condition, price_date)",
    "CREATE INDEX IF NOT EXISTS ix_collection_items_location ON collection_items (location_id)",
)


def _ensure_barcodes(sync_conn: Connection, insp: Inspector) -> None:
    """Create the barcode indexes and backfill catalog barcodes from legacy codes."""
    if not insp.has_table("catalog_items"):
        return
    for stmt in BARCODE_INDEXES:
        table = stmt.split(" ON ")[1].split(" ")[0]
        if insp.has_table(table):
            sync_conn.execute(text(stmt))
    backfill_catalog_barcodes(sync_conn)
    # variant_key is backfilled in the background after startup (core.variant_backfill).


def _lacks_column(insp: Inspector, table: str, column: str) -> bool:
    """True when the table exists but does not have the column yet."""
    return insp.has_table(table) and column not in {c["name"] for c in insp.get_columns(table)}


def _add_missing_columns(sync_conn: Connection) -> None:
    insp = inspect(sync_conn)
    is_pg = sync_conn.dialect.name == "postgresql"
    first_consumables_v2 = _lacks_column(insp, "consumables", "consumes_on_use")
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
    if first_consumables_v2:
        sync_conn.execute(text(TOOLS_REUSABLE_BACKFILL), {"f": False})
    if is_pg:
        for stmt in PG_INDEXES:
            sync_conn.execute(text(stmt))
    _ensure_barcodes(sync_conn, insp)
    ensure_search_support(sync_conn)
    if insp.has_table("collection_items") and insp.has_table("collection_item_memberships"):
        for stmt in BACKFILLS:
            sync_conn.execute(text(stmt), {"f": False} if ":f" in stmt else {})
    if insp.has_table("wishlist_items") and insp.has_table("wishlist_item_collections"):
        sync_conn.execute(text(WISHLIST_LINK_BACKFILL))
    if insp.has_table("collections") and insp.has_table("collection_sub_categories"):
        sync_conn.execute(text(SUB_CATEGORY_BACKFILL))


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
