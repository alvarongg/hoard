"""Idempotent backfill of ``catalog_items.barcode`` from legacy ean/upc/isbn."""

from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.engine import Connection

from core.barcode import normalize_barcode

_SELECT = (
    "SELECT id, ean, upc, isbn FROM catalog_items WHERE barcode IS NULL "
    "AND (ean IS NOT NULL OR upc IS NOT NULL OR isbn IS NOT NULL)"
)
_UPDATE = "UPDATE catalog_items SET barcode = :barcode WHERE id = :id"


def backfill_catalog_barcodes(conn: Connection) -> int:
    """Fill ``barcode`` with the first usable legacy code; returns rows updated."""
    rows = conn.execute(text(_SELECT)).fetchall()
    updates = []
    for row in rows:
        code = next((c for c in map(normalize_barcode, (row.ean, row.upc, row.isbn)) if c), None)
        if code:
            updates.append({"id": row.id, "barcode": code})
    if updates:
        conn.execute(text(_UPDATE), updates)
    return len(updates)
