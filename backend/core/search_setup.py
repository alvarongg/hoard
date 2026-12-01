"""Schema support for catalog search: ``search_text`` column, backfill, PG indexes.

Shared by ``core.bootstrap`` (production start-up) and Alembic migration 016, and
idempotent. On PostgreSQL the ``pg_trgm`` extension is created when the role may do
so; without it everything keeps working (fuzzy search falls back to a vocabulary
match in Python).
"""

from __future__ import annotations

import logging

from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection

from core.text_search import build_search_text

logger = logging.getLogger(__name__)

BACKFILL_BATCH = 5000

#: (savepoint name, statement); each runs in its own savepoint so one failure
#: (e.g. no permission to create the extension) does not abort the others.
PG_STATEMENTS: tuple[tuple[str, str], ...] = (
    ("trgm_ext", "CREATE EXTENSION IF NOT EXISTS pg_trgm"),
    (
        "trgm_idx",
        "CREATE INDEX IF NOT EXISTS ix_catalog_items_search_text_trgm "
        "ON catalog_items USING GIN (search_text gin_trgm_ops)",
    ),
    (
        "fts_idx",
        "CREATE INDEX IF NOT EXISTS ix_catalog_items_search_text_fts "
        "ON catalog_items USING GIN (to_tsvector('simple', coalesce(search_text, '')))",
    ),
)


def _backfill(conn: Connection, columns: set[str]) -> int:
    """Fill ``search_text`` for rows that lack it. Returns the number updated."""
    wanted = [c for c in ("title", "subtitle", "alternate_titles") if c in columns]
    if not wanted:
        return 0
    select_sql = (
        f"SELECT id, {', '.join(wanted)} FROM catalog_items "  # noqa: S608 - fixed names
        "WHERE search_text IS NULL LIMIT :n"
    )
    total = 0
    while True:
        rows = conn.execute(text(select_sql), {"n": BACKFILL_BATCH}).all()
        if not rows:
            return total
        params = [{"id": r[0], "st": _row_text(wanted, r[1:])} for r in rows]
        conn.execute(text("UPDATE catalog_items SET search_text = :st WHERE id = :id"), params)
        total += len(rows)


def _row_text(names: list[str], values: tuple) -> str:
    parts: list[str | list[str]] = []
    for name, value in zip(names, values, strict=True):
        parts.append(_as_list(value) if name == "alternate_titles" else value)
    return build_search_text(*parts)


def _as_list(value: object) -> list[str]:
    if isinstance(value, list):
        return [str(v) for v in value]
    if isinstance(value, str) and value.startswith("["):
        import json

        try:
            return [str(v) for v in json.loads(value)]
        except ValueError:
            return []
    return []


def ensure_search_support(conn: Connection) -> None:
    """Add the column if missing, backfill it and create the PostgreSQL indexes."""
    insp = inspect(conn)
    if not insp.has_table("catalog_items"):
        return
    columns = {c["name"] for c in insp.get_columns("catalog_items")}
    if "search_text" not in columns:
        conn.execute(text("ALTER TABLE catalog_items ADD COLUMN search_text TEXT"))
    updated = _backfill(conn, columns)
    if updated:
        logger.info("search_text backfilled for %d catalog items", updated)
    if conn.dialect.name != "postgresql":
        return
    for name, statement in PG_STATEMENTS:
        nested = conn.begin_nested()
        try:
            conn.execute(text(statement))
            nested.commit()
        except Exception as exc:  # noqa: BLE001 - optional capability, never fatal
            nested.rollback()
            logger.warning("search setup step %s skipped: %s", name, exc)
