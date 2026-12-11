"""Normalize ``locations.kind`` to stable keys (idempotent).

Runs INSIDE the backend container (needs the app code and DATABASE_URL):

    docker exec -i <backend> python - --dry-run < scripts/normalize_location_kinds.py
    docker exec -i <backend> python - --apply < scripts/normalize_location_kinds.py

Dry-run is the default and writes nothing. Legacy translated texts ('habitación', 'caja'...)
become keys ('room', 'box'...). Custom texts are left as typed and listed under "custom".
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from collections import Counter


def plan_changes(
    counts: Counter[str],
) -> tuple[list[tuple[str, str, int]], list[tuple[str, int]]]:
    """Split distinct values into (before, after, rows) changes and untouched custom texts."""
    from core.location_kinds import normalize_location_kind

    changes: list[tuple[str, str, int]] = []
    custom: list[tuple[str, int]] = []
    for before, rows in sorted(counts.items()):
        after = normalize_location_kind(before)
        if after is None or after == before:
            if after == before and before not in _known_keys():
                custom.append((before, rows))
            continue
        changes.append((before, str(after), rows))
    return changes, custom


def _known_keys() -> tuple[str, ...]:
    from core.location_kinds import LOCATION_KINDS

    return LOCATION_KINDS


async def _run(apply: bool) -> int:
    from sqlalchemy import func, select, update

    from api.models.location import Location
    from core.database import async_session_factory

    total_rows = 0
    async with async_session_factory() as session:
        query = (
            select(Location.kind, func.count()).where(Location.kind.is_not(None)).group_by(Location.kind)
        )
        counts = Counter({v: n for v, n in (await session.execute(query)).all()})
        changes, custom = plan_changes(counts)
        for before, after, rows in changes:
            print(f"locations.kind: {before!r} -> {after!r} ({rows} rows)")
            total_rows += rows
            if apply:
                await session.execute(
                    update(Location).where(Location.kind == before).values(kind=after)
                )
        for value, rows in custom:
            print(f"locations.kind: custom {value!r} ({rows} rows) - left as is")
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
