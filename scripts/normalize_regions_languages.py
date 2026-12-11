"""Normalize stored regions and languages to the canonical vocabulary (idempotent).

Runs INSIDE the backend container (needs the app code and DATABASE_URL):

    docker exec -i <backend> python - --dry-run < scripts/normalize_regions_languages.py
    docker exec -i <backend> python - --apply < scripts/normalize_regions_languages.py

Dry-run is the default: it lists ``table.column: before -> after (rows)`` and changes
nothing. ``--apply`` runs one UPDATE per distinct value. Values it cannot map (not in the
vocabulary, e.g. 'NTSC' or 'English') are reported under "manual review" and left as is.

* ``catalog_items.region`` and ``collection_items.region``: legacy NTSC-U/J/K/C and
  'Region free' become NA/JP/KR/CN/WORLD; combinations are re-joined in canonical order.
* ``catalog_items.language``: lowercase or spaced lists become 'En,Fr,De' (title case).
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from collections import Counter

#: (model import path, class name, column, kind)
TARGETS = (
    ("api.models.catalog", "CatalogItem", "region", "region"),
    ("api.models.collection", "CollectionItem", "region", "region"),
    ("api.models.catalog", "CatalogItem", "language", "language"),
)


def normalize_value(kind: str, value: str) -> str | None:
    """Return the canonical form of ``value`` or ``None`` when it cannot be mapped."""
    from core.iso import normalize_language_list
    from core.regions import normalize_region

    try:
        if kind == "region":
            return normalize_region(value) or None
        return normalize_language_list(value) or None
    except ValueError:
        return None


def plan_changes(
    kind: str, counts: Counter[str]
) -> tuple[list[tuple[str, str, int]], list[tuple[str, int]]]:
    """Split distinct values into (before, after, rows) changes and unmappable values."""
    changes: list[tuple[str, str, int]] = []
    manual: list[tuple[str, int]] = []
    for before, rows in sorted(counts.items()):
        after = normalize_value(kind, before)
        if after is None:
            manual.append((before, rows))
        elif after != before:
            changes.append((before, after, rows))
    return changes, manual


async def _run(apply: bool) -> int:
    import importlib

    from sqlalchemy import func, select, update

    from core.database import async_session_factory

    total_rows = 0
    async with async_session_factory() as session:
        for module, name, column, kind in TARGETS:
            model = getattr(importlib.import_module(module), name)
            col = getattr(model, column)
            query = select(col, func.count()).where(col.is_not(None)).group_by(col)
            counts = Counter({v: n for v, n in (await session.execute(query)).all()})
            changes, manual = plan_changes(kind, counts)
            label = f"{model.__tablename__}.{column}"
            for before, after, rows in changes:
                print(f"{label}: {before!r} -> {after!r} ({rows} rows)")
                total_rows += rows
                if apply:
                    await session.execute(
                        update(model).where(col == before).values({column: after})
                    )
            for value, rows in manual:
                print(f"{label}: MANUAL REVIEW {value!r} ({rows} rows) - not in vocabulary")
        if apply:
            await session.commit()
    mode = "applied" if apply else "dry-run (nothing written)"
    print(f"{mode}: {total_rows} rows to normalize")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="write the changes")
    parser.add_argument("--dry-run", action="store_true", help="default: only list")
    args = parser.parse_args()
    return asyncio.run(_run(apply=args.apply and not args.dry_run))


if __name__ == "__main__":
    sys.exit(main())
