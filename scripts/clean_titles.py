"""Clean residual wiki/HTML markup from stored titles (idempotent).

Runs INSIDE the backend container (needs the app code and DATABASE_URL):

    docker exec -i <backend> python - --dry-run < scripts/clean_titles.py
    docker exec -i <backend> python - --apply --csv /tmp/before.csv < scripts/clean_titles.py

Dry-run is the default: it lists ``id, table.field, before -> after`` and changes nothing.
``--apply`` writes the changes through the ORM (so ``search_text`` and ``variant_key`` of
catalog items are recomputed by the model listeners) and, with ``--csv``, first saves the
BEFORE values (id, table, field, before, after) so the change can be reverted.
Only clearly residual markup is touched (see ``core.text_clean``); everything else is left.
"""

from __future__ import annotations

import argparse
import asyncio
import csv
import sys

from sqlalchemy import select

#: (model import path, class name, text fields) cleaned by this script.
TARGETS = (
    ("api.models.catalog", "CatalogItem", ("title", "subtitle")),
    ("api.models.collection", "CollectionItem", ("title_override",)),
)


def _load_model(module: str, name: str) -> type:
    import importlib

    return getattr(importlib.import_module(module), name)


def _changes(row: object, fields: tuple[str, ...]) -> list[tuple[str, str, str]]:
    from core.text_clean import clean_title

    found: list[tuple[str, str, str]] = []
    for field in fields:
        before = getattr(row, field)
        if not isinstance(before, str):
            continue
        after = clean_title(before)
        if after != before and after:
            found.append((field, before, after))
    return found


async def _run(apply: bool, csv_path: str | None) -> int:
    from core.database import async_session_factory

    planned: list[tuple[str, str, str, str, str]] = []
    async with async_session_factory() as session:
        for module, name, fields in TARGETS:
            model = _load_model(module, name)
            rows = (await session.execute(select(model))).scalars().all()
            for row in rows:
                for field, before, after in _changes(row, fields):
                    planned.append((str(row.id), model.__tablename__, field, before, after))
                    if apply:
                        setattr(row, field, after)
        for row_id, table, field, before, after in planned:
            print(f"{row_id}  {table}.{field}: {before!r} -> {after!r}")
        print(f"{len(planned)} change(s) {'applied' if apply else 'found (dry-run)'}")
        if apply and csv_path:
            with open(csv_path, "w", newline="", encoding="utf-8") as handle:
                writer = csv.writer(handle)
                writer.writerow(["id", "table", "field", "before", "after"])
                writer.writerows(planned)
        if apply:
            await session.commit()
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="list changes only (default)")
    mode.add_argument("--apply", action="store_true", help="write the changes")
    parser.add_argument("--csv", help="save the before/after values here when applying")
    args = parser.parse_args()
    return asyncio.run(_run(args.apply, args.csv))


if __name__ == "__main__":
    sys.exit(main())
