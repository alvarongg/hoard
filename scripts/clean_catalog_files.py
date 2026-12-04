"""Clean residual wiki markup from the titles of the bundled catalogs/*.v1.json files.

Run from the repo root: ``python3 scripts/clean_catalog_files.py`` (dry-run) or ``--apply``.
Only ``title``/``subtitle``/``alternate_titles`` strings change; the JSON layout is preserved.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from core.text_clean import clean_title  # noqa: E402

CATALOGS_DIR = Path(__file__).resolve().parent.parent / "catalogs"
TEXT_FIELDS = ("title", "subtitle")


def _clean_item(item: dict) -> list[tuple[str, str]]:
    changes: list[tuple[str, str]] = []
    for field in TEXT_FIELDS:
        value = item.get(field)
        if isinstance(value, str) and (cleaned := clean_title(value)) != value:
            item[field] = cleaned
            changes.append((value, cleaned))
    return changes


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    for path in sorted(CATALOGS_DIR.glob("*.v1.json")):
        raw = path.read_text(encoding="utf-8")
        data = json.loads(raw)
        changes = [c for item in data.get("items", []) for c in _clean_item(item)]
        if not changes:
            continue
        print(f"{path.name}: {len(changes)} title(s)")
        for before, after in changes:
            print(f"  {before!r} -> {after!r}")
        if args.apply:
            indent = 2 if raw.startswith('{\n  "') else None
            path.write_text(json.dumps(data, ensure_ascii=False, indent=indent) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
