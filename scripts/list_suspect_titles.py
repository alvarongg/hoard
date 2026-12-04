"""List catalog items whose title looks like corrupt data. READ ONLY: never writes.

Usage (inside the backend container or with DATABASE_URL set):
    python scripts/list_suspect_titles.py [--limit 50]

Reports how many items match each pattern ('<SERVER ERROR>', repeated 'EDITED',
leading '#') and where they are (catalog name). Nothing is deleted or edited.
"""
import argparse
import asyncio
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from sqlalchemy import select  # noqa: E402

from api.models.catalog import Catalog, CatalogItem  # noqa: E402
from core.database import async_session_factory  # noqa: E402

PATTERNS: dict[str, str] = {
    "server_error": "%SERVER ERROR%",
    "edited_repeated": "%EDITED EDITED%",
    "leading_hash": "#%",
}


async def list_suspects(limit: int) -> int:
    """Print counts and a sample per pattern; return the total number of matches."""
    total = 0
    async with async_session_factory() as session:
        for name, like in PATTERNS.items():
            query = (
                select(CatalogItem.id, CatalogItem.title, Catalog.name)
                .join(Catalog, Catalog.id == CatalogItem.catalog_id)
                .where(CatalogItem.title.ilike(like))
                .order_by(Catalog.name, CatalogItem.title)
            )
            rows = (await session.execute(query)).all()
            total += len(rows)
            print(f"== {name}: {len(rows)}")
            for item_id, title, catalog_name in rows[:limit]:
                print(f"  {item_id}  [{catalog_name}]  {title}")
    return total


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--limit", type=int, default=50)
    args = parser.parse_args()
    print(f"total suspects: {asyncio.run(list_suspects(args.limit))}")


if __name__ == "__main__":
    main()
