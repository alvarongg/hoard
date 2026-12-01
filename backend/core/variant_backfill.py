"""Idempotent backfill of ``catalog_items.variant_key``.

Runs in the background after startup (see :func:`start_background_backfill`) so a
large catalog never delays the first request. Until it finishes, grouped search
treats an item without a key as its own group (``COALESCE(variant_key, id)``), so
results degrade to the flat list instead of failing.
"""

from __future__ import annotations

import asyncio
import logging
import time

from sqlalchemy import String, bindparam, column, inspect, select, update, values
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import AsyncEngine

from api.models.catalog import CatalogItem
from core.variant_key import item_variant_key

BATCH_SIZE = 5000
#: Smaller batches in the background keep each transaction (and its row locks) short.
BACKGROUND_BATCH_SIZE = 1000
_T = CatalogItem.__table__
_REQUIRED = frozenset(
    {"id", "catalog_id", "title", "variation", "is_limited_edition", "custom_fields", "variant_key"}
)
_log = logging.getLogger(__name__)


def _has_columns(conn: Connection) -> bool:
    present = {c["name"] for c in inspect(conn).get_columns(_T.name)}
    return _REQUIRED <= present


def _write_keys(conn: Connection, pairs: list[tuple[object, str]]) -> None:
    """One set-based ``UPDATE ... FROM (VALUES ...)`` on PostgreSQL, executemany elsewhere."""
    if conn.dialect.name == "postgresql":
        rows = values(column("vid", _T.c.id.type), column("vkey", String), name="v").data(pairs)
        conn.execute(update(_T).where(_T.c.id == rows.c.vid).values(variant_key=rows.c.vkey))
        return
    conn.execute(
        update(_T).where(_T.c.id == bindparam("b_id")).values(variant_key=bindparam("b_key")),
        [{"b_id": i, "b_key": k} for i, k in pairs],
    )


def backfill_variant_batch(conn: Connection, batch_size: int = BATCH_SIZE) -> int:
    """Fill one batch of NULL ``variant_key`` rows; returns how many were updated."""
    if not _has_columns(conn):
        return 0  # partially migrated legacy table: columns are added first, then re-run
    rows = conn.execute(
        select(_T.c.id, _T.c.catalog_id, _T.c.title, _T.c.variation,
               _T.c.is_limited_edition, _T.c.custom_fields)
        .where(_T.c.variant_key.is_(None))
        .order_by(_T.c.id)
        .limit(batch_size)
    ).all()
    if not rows:
        return 0
    _write_keys(conn, [
        (r.id, item_variant_key(r.catalog_id, r.title, r.variation,
                                bool(r.is_limited_edition), r.custom_fields))
        for r in rows
    ])
    return len(rows)


def backfill_variant_keys(conn: Connection, batch_size: int = BATCH_SIZE) -> int:
    """Fill every NULL ``variant_key`` in one connection; returns rows updated."""
    done = 0
    while True:
        n = backfill_variant_batch(conn, batch_size)
        done += n
        if n < batch_size:
            return done


async def run_variant_backfill(
    engine: AsyncEngine, batch_size: int = BACKGROUND_BATCH_SIZE
) -> int:
    """Backfill in one short transaction per batch (progress survives a restart)."""
    done = 0
    while True:
        async with engine.begin() as conn:
            n = await conn.run_sync(lambda c: backfill_variant_batch(c, batch_size))
        done += n
        if n < batch_size:
            return done
        await asyncio.sleep(0)  # let requests in between batches


async def _logged_backfill(engine: AsyncEngine) -> None:
    started = time.perf_counter()
    try:
        done = await run_variant_backfill(engine)
    except asyncio.CancelledError:
        raise
    except Exception:  # never take the server down over a derived column
        _log.warning("variant_key backfill failed", exc_info=True)
        return
    if done:
        _log.info("variant_key backfill: %d rows in %.1f s", done, time.perf_counter() - started)


def start_background_backfill(engine: AsyncEngine) -> asyncio.Task:
    """Schedule the backfill without blocking startup; cancel the task on shutdown."""
    return asyncio.create_task(_logged_backfill(engine))
