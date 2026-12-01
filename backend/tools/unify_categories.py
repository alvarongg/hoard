"""Merge duplicate main/sub categories into the canonical tree.

Dry run by default::

    docker exec hoard_backend python -m tools.unify_categories
    docker exec hoard_backend python -m tools.unify_categories --yes

What it does (idempotent):

* every alias of a main category ("Video Games", "Videogames", ...) is merged
  into the canonical one ("Videojuegos", "Música", "Libros");
* inside each main category, sub-categories that name the same platform
  ("Famicom" / "NES", "Sega Genesis" / "Genesis", ...) are merged into one row
  named after the format-doc platform table ("NES / Famicom", ...);
* catalogs, collections (``restricted_to_sub_category_id``), field schemas and
  standard components are moved to the surviving row, empty duplicates are
  deleted;
* afterwards ``ensure_reference_data`` makes sure Música (Vinilos, CDs) and
  Libros exist and have their standard components.
"""

from __future__ import annotations

import argparse
import asyncio
import sys
from collections import defaultdict

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from api.models.catalog import Catalog
from api.models.category import MainCategory, SubCategory
from api.models.category_field_schema import CategoryFieldSchema
from api.models.collection import Collection
from api.models.standard_component import StandardComponent
from core.config import get_settings
from core.reference_data import (
    MAIN_CATEGORIES,
    canonical_main,
    canonical_platform,
    ensure_reference_data,
    slugify,
)


async def _catalog_count(db: AsyncSession, sub_id: str) -> int:
    return (
        await db.execute(
            select(func.count()).select_from(Catalog).where(Catalog.sub_category_id == sub_id)
        )
    ).scalar_one()


async def _sub_weight(db: AsyncSession, sub: SubCategory) -> int:
    return await _catalog_count(db, sub.id)


async def _unique_slug(db: AsyncSession, main_id: str, slug: str, own_id: str) -> str:
    candidate, n = slug, 1
    while True:
        clash = (
            await db.execute(
                select(SubCategory.id).where(
                    SubCategory.main_category_id == main_id,
                    SubCategory.slug == candidate,
                    SubCategory.id != own_id,
                )
            )
        ).first()
        if clash is None:
            return candidate
        n += 1
        candidate = f"{slug}-{n}"


async def _merge_sub(
    db: AsyncSession, keep: SubCategory, drop: SubCategory, log: list[str]
) -> None:
    """Move everything from ``drop`` into ``keep`` and delete ``drop``."""
    keep_names = {
        n for (n,) in (
            await db.execute(select(Catalog.name).where(Catalog.sub_category_id == keep.id))
        ).all()
    }
    for catalog in (
        await db.execute(select(Catalog).where(Catalog.sub_category_id == drop.id))
    ).scalars():
        if catalog.name in keep_names:
            new_name = f"{catalog.name} ({drop.name})"[:200]
            log.append(f"    ! catalog name clash, renamed '{catalog.name}' -> '{new_name}'")
            catalog.name = new_name
        keep_names.add(catalog.name)
        catalog.sub_category_id = keep.id
        log.append(f"    catalog '{catalog.name}' -> '{keep.name}'")
    await db.execute(
        update(Collection)
        .where(Collection.restricted_to_sub_category_id == drop.id)
        .values(restricted_to_sub_category_id=keep.id)
    )
    have_fields = {
        n for (n,) in (
            await db.execute(
                select(CategoryFieldSchema.field_name).where(
                    CategoryFieldSchema.sub_category_id == keep.id
                )
            )
        ).all()
    }
    for fs in (
        await db.execute(
            select(CategoryFieldSchema).where(CategoryFieldSchema.sub_category_id == drop.id)
        )
    ).scalars():
        if fs.field_name in have_fields:
            await db.delete(fs)
        else:
            fs.sub_category_id = keep.id
            have_fields.add(fs.field_name)
    have_components = {
        n for (n,) in (
            await db.execute(
                select(StandardComponent.component_name).where(
                    StandardComponent.sub_category_id == keep.id
                )
            )
        ).all()
    }
    for comp in (
        await db.execute(
            select(StandardComponent).where(StandardComponent.sub_category_id == drop.id)
        )
    ).scalars():
        if comp.component_name in have_components:
            await db.delete(comp)
        else:
            comp.sub_category_id = keep.id
            have_components.add(comp.component_name)
    await db.flush()
    await db.refresh(drop)
    await db.delete(drop)
    await db.flush()
    log.append(f"    delete sub-category '{drop.name}'")


async def unify(db: AsyncSession, *, apply: bool) -> list[str]:
    """Plan (and with ``apply`` execute) the unification. Returns a log."""
    log: list[str] = []

    # 1. main categories -------------------------------------------------
    mains = list((await db.execute(select(MainCategory))).scalars())
    groups: dict[str, list[MainCategory]] = defaultdict(list)
    for main in mains:
        groups[canonical_main(main.name)].append(main)
    survivors: dict[str, MainCategory] = {}
    for canon, members in groups.items():
        if canon not in MAIN_CATEGORIES:
            for m in members:
                survivors[m.name] = m
            continue
        exact = [m for m in members if m.name == canon]
        keep = exact[0] if exact else members[0]
        if keep.name != canon:
            log.append(f"rename main '{keep.name}' -> '{canon}'")
            keep.name = canon
            keep.slug = MAIN_CATEGORIES[canon]["slug"]
        survivors[canon] = keep
        for drop in members:
            if drop is keep:
                continue
            log.append(f"merge main '{drop.name}' into '{keep.name}'")
            subs = list(
                (
                    await db.execute(
                        select(SubCategory).where(SubCategory.main_category_id == drop.id)
                    )
                ).scalars()
            )
            for sub in subs:
                # (main, slug) is unique: avoid clashing with the survivor's subs.
                sub.slug = await _unique_slug(db, keep.id, sub.slug, sub.id)
                sub.main_category_id = keep.id
                await db.flush()
                log.append(f"  sub '{sub.name}' moves to '{keep.name}'")
            await db.flush()
            await db.refresh(drop)
            await db.delete(drop)
            await db.flush()

    # 2. sub-categories of Videojuegos ------------------------------------
    games = survivors.get("Videojuegos")
    if games is not None:
        subs = list(
            (
                await db.execute(
                    select(SubCategory).where(SubCategory.main_category_id == games.id)
                )
            ).scalars()
        )
        by_canon: dict[str, list[SubCategory]] = defaultdict(list)
        for sub in subs:
            by_canon[canonical_platform(sub.name)].append(sub)
        for canon, members in by_canon.items():
            exact = [m for m in members if m.name == canon]
            if exact:
                keep = exact[0]
            else:
                weights = {m.id: await _sub_weight(db, m) for m in members}
                keep = max(members, key=lambda m: weights[m.id])
            for drop in members:
                if drop is keep:
                    continue
                log.append(f"merge sub '{drop.name}' into '{canon}'")
                await _merge_sub(db, keep, drop, log)
            if keep.name != canon:
                log.append(f"rename sub '{keep.name}' -> '{canon}'")
                keep.name = canon
            wanted = slugify(canon)
            if keep.slug != wanted:
                keep.slug = await _unique_slug(db, games.id, wanted, keep.id)

    # 3. reference data ---------------------------------------------------
    if apply:
        await db.commit()
        created = await ensure_reference_data(db)
        if any(created.values()):
            log.append(f"reference data created: {created}")
    else:
        await db.rollback()
    if not log:
        log.append("nothing to do: categories are already unified")
    return log


async def run(apply: bool) -> int:
    engine = create_async_engine(get_settings().DATABASE_URL)
    try:
        async with AsyncSession(engine, expire_on_commit=False) as db:
            log = await unify(db, apply=apply)
    finally:
        await engine.dispose()
    print("\n".join(log))
    print("applied" if apply else "dry run only (use --yes to apply)")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--yes", action="store_true", help="apply the changes")
    args = parser.parse_args(argv)
    return asyncio.run(run(args.yes))


if __name__ == "__main__":
    sys.exit(main())
