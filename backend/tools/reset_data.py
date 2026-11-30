"""Wipe user/test data, keeping the structure and the official catalogs list empty.

Deletes every collection, item, wishlist entry, supplier, price/transaction
record, custom or imported catalog and its items. Keeps: categories and
sub-categories (the seed), users, API tokens, settings and FX rates.
Reload the official NES/Genesis catalogs afterwards from Settings > Catalogs.

    python -m tools.reset_data --yes        # really delete
    python -m tools.reset_data              # dry run (row counts only)

Take a backup first (pg_dump). This cannot be undone.
"""

from __future__ import annotations

import argparse
import asyncio

from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from core.config import get_settings

# Child tables first. price_watches/observations depend on wishlist_items.
TABLES = [
    "price_observations",
    "price_watches",
    "wishlist_sightings",
    "wishlist_items",
    "pending_completions",
    "maintenance_schedules",
    "item_transactions",
    "item_images",
    "item_components",
    "item_accessories",
    "accessories_stock",
    "collection_items",
    "collection_catalogs",
    "collections",
    "catalog_price_history",
    "catalog_items",
    "catalogs",
    "suppliers",
]


async def run(apply: bool) -> None:
    engine = create_async_engine(get_settings().DATABASE_URL)
    async with engine.begin() as conn:
        existing = {
            r[0]
            for r in await conn.execute(
                text("select table_name from information_schema.tables where table_schema='public'")
            )
        }
        for table in TABLES:
            if table not in existing:
                continue
            count = (await conn.execute(text(f"select count(*) from {table}"))).scalar_one()  # noqa: S608
            print(f"{table:28s} {count:>8d}")
            if apply and count:
                await conn.execute(text(f"delete from {table}"))  # noqa: S608
    await engine.dispose()
    print("DELETED" if apply else "dry run only (use --yes to delete)")


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawTextHelpFormatter
    )
    parser.add_argument("--yes", action="store_true", help="actually delete")
    asyncio.run(run(parser.parse_args().yes))


if __name__ == "__main__":
    main()
