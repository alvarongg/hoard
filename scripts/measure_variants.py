"""Import real game catalogs into a throwaway SQLite DB and time grouped vs flat search."""
import asyncio
import glob
import os
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from sqlalchemy import func, select, update  # noqa: E402
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine  # noqa: E402

from api.models.base import Base  # noqa: E402
from api.models.catalog import CatalogItem  # noqa: E402
from api.services.catalog_import_service import CatalogImportService  # noqa: E402
from api.services.catalog_search_service import (  # noqa: E402
    CatalogSearchService,
    SearchParams,
    invalidate_cache,
)
from core.variant_backfill import backfill_variant_keys  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..", "catalogs")
DB = os.environ["KIROCREW_SCRATCH"] + "/measure.db"
SKIP = ("hw-", "acc-", "books")


async def timed(label, coro):
    t = time.perf_counter()
    out = await coro
    print(f"{label}: {1000 * (time.perf_counter() - t):.0f} ms")
    return out


async def main() -> None:
    reuse = os.path.exists(DB) and os.environ.get("REUSE")
    if os.path.exists(DB) and not reuse:
        os.remove(DB)
    engine = create_async_engine(f"sqlite+aiosqlite:///{DB}")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    async with factory() as s:
        t = time.perf_counter()
        for path in [] if reuse else sorted(glob.glob(os.path.join(ROOT, "*.v1.json"))):
            if os.path.basename(path).startswith(SKIP) or "manifest" in path:
                continue
            await CatalogImportService(s).execute(open(path, "rb").read(), is_official=True, max_size=64 * 1024 * 1024)
        print(f"import: {time.perf_counter() - t:.0f} s")
        total = (await s.execute(select(func.count()).select_from(CatalogItem))).scalar_one()
        groups = (await s.execute(select(func.count(CatalogItem.variant_key.distinct())))).scalar_one()
        print(f"items={total} variant_groups={groups} collapsed={total - groups}")
        svc = CatalogSearchService(s, "/tmp")
        for grouped in (False, True):
            for q in ("", "mario", "final fantasy", "gran turismo"):
                invalidate_cache()
                p = SearchParams(q=q, group_variants=grouped, limit=48,
                                 sort="relevance" if q else "title")
                r = await timed(f"search grouped={grouped} q={q!r}", svc.search(p))
                print("   total", r["total"], "items", len(r["items"]))
            invalidate_cache()
            p = SearchParams(group_variants=grouped, filters={"region": ["JP"]}, limit=48)
            r = await timed(f"search grouped={grouped} region=JP", svc.search(p))
            print("   total", r["total"])
        for grouped in (False, True):
            for q in ("", "mario"):
                invalidate_cache()
                p = SearchParams(q=q, group_variants=grouped, limit=48,
                                 sort="relevance" if q else "title")
                await timed(f"NO-FACETS grouped={grouped} q={q!r}",
                            svc.search(p, with_facets=False))
        if reuse:
            return
        # backfill timing
        await s.execute(update(CatalogItem).values(variant_key=None))
        await s.commit()
    async with engine.begin() as conn:
        t = time.perf_counter()
        n = await conn.run_sync(lambda c: backfill_variant_keys(c))
        print(f"backfill {n} rows: {time.perf_counter() - t:.1f} s")
        t = time.perf_counter()
        n = await conn.run_sync(lambda c: backfill_variant_keys(c))
        print(f"second backfill {n} rows: {time.perf_counter() - t:.2f} s")


asyncio.run(main())
