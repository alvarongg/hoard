"""Idempotent backfill of ``catalog_items.variant_key`` (batched, keyset paged)."""

from __future__ import annotations

from sqlalchemy import bindparam, select, update
from sqlalchemy.engine import Connection

from api.models.catalog import CatalogItem
from core.variant_key import item_variant_key

BATCH_SIZE = 5000
_T = CatalogItem.__table__


def backfill_variant_keys(conn: Connection, batch_size: int = BATCH_SIZE) -> int:
    """Fill ``variant_key`` where NULL; returns the number of rows updated."""
    done = 0
    last_id = None
    while True:
        stmt = (
            select(_T.c.id, _T.c.catalog_id, _T.c.title, _T.c.variation,
                   _T.c.is_limited_edition, _T.c.custom_fields)
            .where(_T.c.variant_key.is_(None))
            .order_by(_T.c.id)
            .limit(batch_size)
        )
        if last_id is not None:
            stmt = stmt.where(_T.c.id > last_id)
        rows = conn.execute(stmt).all()
        if not rows:
            return done
        params = [
            {"b_id": r.id, "b_key": item_variant_key(
                r.catalog_id, r.title, r.variation, bool(r.is_limited_edition),
                r.custom_fields)}
            for r in rows
        ]
        conn.execute(
            update(_T).where(_T.c.id == bindparam("b_id")).values(variant_key=bindparam("b_key")),
            params,
        )
        done += len(rows)
        last_id = rows[-1].id
        if len(rows) < batch_size:
            return done
