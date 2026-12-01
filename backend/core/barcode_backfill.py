"""Idempotent backfill of ``catalog_items.barcode`` from legacy ean/upc/isbn."""

from __future__ import annotations

from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection

from core.barcode import normalize_barcode

_LEGACY_COLUMNS = ("ean", "upc", "isbn")
_UPDATE = "UPDATE catalog_items SET barcode = :barcode WHERE id = :id"


def backfill_catalog_barcodes(conn: Connection) -> int:
    """Fill ``barcode`` with the first usable legacy code; returns rows updated.

    Tolerates old schemas that lack some of the legacy columns.
    """
    insp = inspect(conn)
    if not insp.has_table("catalog_items"):
        return 0
    existing = {c["name"] for c in insp.get_columns("catalog_items")}
    legacy = [c for c in _LEGACY_COLUMNS if c in existing]
    if "barcode" not in existing or not legacy:
        return 0
    has_code = " OR ".join(f"{c} IS NOT NULL" for c in legacy)
    rows = conn.execute(
        text(f"SELECT id, {', '.join(legacy)} FROM catalog_items "
             f"WHERE barcode IS NULL AND ({has_code})")
    ).fetchall()
    updates = []
    for row in rows:
        code = next((c for c in map(normalize_barcode, row[1:]) if c), None)
        if code:
            updates.append({"id": row[0], "barcode": code})
    if updates:
        conn.execute(text(_UPDATE), updates)
    return len(updates)
