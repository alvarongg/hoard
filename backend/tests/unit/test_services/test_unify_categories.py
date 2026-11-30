"""tools.unify_categories and reference data bootstrap (SQLite)."""

from __future__ import annotations

from collections.abc import AsyncGenerator

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.models.catalog import Catalog
from api.models.category import MainCategory, SubCategory
from api.models.category_field_schema import CategoryFieldSchema
from api.models.collection import Collection
from api.models.standard_component import StandardComponent
from core.bootstrap import ensure_schema
from core.reference_data import canonical_main, canonical_platform, ensure_reference_data
from tools.unify_categories import unify


@pytest.fixture()
async def db() -> AsyncGenerator[AsyncSession, None]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.execute(text("PRAGMA foreign_keys=ON"))
    await ensure_schema(engine)
    async with async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)() as s:
        yield s
    await engine.dispose()


async def _tree(db: AsyncSession) -> None:
    seed = MainCategory(name="Videojuegos", slug="videojuegos")
    imported = MainCategory(name="Video Games", slug="video-games")
    db.add_all([seed, imported])
    await db.flush()
    famicom = SubCategory(main_category_id=seed.id, name="Famicom", slug="famicom")
    genesis_seed = SubCategory(main_category_id=seed.id, name="Sega Genesis", slug="sega-genesis")
    nes = SubCategory(main_category_id=imported.id, name="NES", slug="nes")
    # same slug in both mains: moving it must not violate (main, slug) uniqueness
    db.add(SubCategory(main_category_id=seed.id, name="Game Boy", slug="game-boy"))
    db.add(SubCategory(main_category_id=imported.id, name="Game Boy", slug="game-boy"))
    genesis = SubCategory(main_category_id=imported.id, name="Genesis", slug="genesis")
    gba = SubCategory(main_category_id=imported.id, name="Game Boy Advance", slug="gba")
    db.add_all([famicom, genesis_seed, nes, genesis, gba])
    await db.flush()
    cat_nes = Catalog(sub_category_id=nes.id, name="NES")
    cat_gen = Catalog(sub_category_id=genesis.id, name="Genesis")
    cat_gba = Catalog(sub_category_id=gba.id, name="Game Boy Advance")
    db.add_all([cat_nes, cat_gen, cat_gba])
    db.add(Collection(name="Mine", collection_type="single_category",
                      restricted_to_sub_category_id=famicom.id))
    db.add_all([
        CategoryFieldSchema(sub_category_id=famicom.id, field_name="region", field_label="R",
                            field_type="text"),
        CategoryFieldSchema(sub_category_id=nes.id, field_name="region", field_label="R",
                            field_type="text"),
        CategoryFieldSchema(sub_category_id=nes.id, field_name="cart", field_label="C",
                            field_type="text"),
        StandardComponent(sub_category_id=nes.id, component_name="Caja", component_type="packaging"),
    ])
    await db.commit()


def test_alias_resolution() -> None:
    assert canonical_platform("Sega Genesis") == "Mega Drive / Genesis"
    assert canonical_platform("Famicom") == "NES / Famicom"
    assert canonical_platform("Game Boy Color") == "Game Boy"
    assert canonical_platform("Game Boy Advance") == "Game Boy Advance"
    assert canonical_platform("Unknown thing") == "Unknown thing"
    assert canonical_main("Video Games") == "Videojuegos" and canonical_main("Music") == "Música"


async def test_dry_run_changes_nothing(db: AsyncSession) -> None:
    await _tree(db)
    log = await unify(db, apply=False)
    assert any("merge main 'Video Games'" in line for line in log)
    assert (await db.execute(select(func.count()).select_from(MainCategory))).scalar_one() == 2
    assert (await db.execute(select(func.count()).select_from(SubCategory))).scalar_one() == 7


async def test_apply_merges_and_is_idempotent(db: AsyncSession) -> None:
    await _tree(db)
    await unify(db, apply=True)

    mains = {m.name for m in (await db.execute(select(MainCategory))).scalars()}
    assert mains == {"Videojuegos", "Música", "Libros"}
    games = (await db.execute(select(MainCategory).where(MainCategory.name == "Videojuegos"))).scalar_one()
    subs = {
        s.name: s for s in (
            await db.execute(select(SubCategory).where(SubCategory.main_category_id == games.id))
        ).scalars()
    }
    assert set(subs) == {"NES / Famicom", "Mega Drive / Genesis", "Game Boy Advance", "Game Boy"}
    assert subs["NES / Famicom"].slug == "nes-famicom"

    nes_cat = (await db.execute(select(Catalog).where(Catalog.name == "NES"))).scalar_one()
    assert nes_cat.sub_category_id == subs["NES / Famicom"].id
    gen_cat = (await db.execute(select(Catalog).where(Catalog.name == "Genesis"))).scalar_one()
    assert gen_cat.sub_category_id == subs["Mega Drive / Genesis"].id
    coll = (await db.execute(select(Collection))).scalar_one()
    assert coll.restricted_to_sub_category_id == subs["NES / Famicom"].id
    fields = (
        await db.execute(
            select(CategoryFieldSchema.field_name)
            .where(CategoryFieldSchema.sub_category_id == subs["NES / Famicom"].id)
        )
    ).scalars().all()
    assert sorted(fields) == ["cart", "region"]  # duplicate 'region' dropped, 'cart' moved
    comps = (
        await db.execute(
            select(StandardComponent.component_name)
            .where(StandardComponent.sub_category_id == subs["NES / Famicom"].id)
        )
    ).scalars().all()
    assert comps == ["Caja"]

    music = (await db.execute(select(MainCategory).where(MainCategory.name == "Música"))).scalar_one()
    vinyl = (
        await db.execute(
            select(SubCategory).where(
                SubCategory.main_category_id == music.id, SubCategory.name == "Vinilos"
            )
        )
    ).scalar_one()
    keys = (
        await db.execute(
            select(StandardComponent.key)
            .where(StandardComponent.sub_category_id == vinyl.id)
            .order_by(StandardComponent.sort_order)
        )
    ).scalars().all()
    assert keys[0] == "record" and "hype_sticker" in keys

    again = await unify(db, apply=True)
    assert again == ["nothing to do: categories are already unified"]


async def test_catalog_name_clash_is_renamed(db: AsyncSession) -> None:
    main = MainCategory(name="Videojuegos", slug="videojuegos")
    db.add(main)
    await db.flush()
    a = SubCategory(main_category_id=main.id, name="NES / Famicom", slug="nes-famicom")
    b = SubCategory(main_category_id=main.id, name="Famicom", slug="famicom")
    db.add_all([a, b])
    await db.flush()
    db.add_all([Catalog(sub_category_id=a.id, name="Games"), Catalog(sub_category_id=b.id, name="Games")])
    await db.commit()
    log = await unify(db, apply=True)
    assert any("name clash" in line for line in log)
    names = sorted((await db.execute(select(Catalog.name))).scalars().all())
    assert names == ["Games", "Games (Famicom)"]


async def test_ensure_reference_data_is_idempotent_and_keeps_user_components(db: AsyncSession) -> None:
    first = await ensure_reference_data(db)
    assert first["main"] == 3 and first["components"] > 0
    second = await ensure_reference_data(db)
    assert second == {"main": 0, "sub": 0, "components": 0}


async def test_new_columns_are_added_to_old_tables() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.execute(text("CREATE TABLE catalogs (id CHAR(36) PRIMARY KEY, name VARCHAR(200))"))
        await conn.execute(text("CREATE TABLE catalog_items (id CHAR(36) PRIMARY KEY, title VARCHAR(5))"))
        await conn.execute(text("CREATE TABLE standard_components (id CHAR(36) PRIMARY KEY)"))
    await ensure_schema(engine)
    await ensure_schema(engine)  # idempotent
    async with engine.begin() as conn:
        for table, col in (("catalogs", "kind"), ("catalog_items", "release_year"),
                           ("standard_components", "is_default")):
            await conn.execute(text(f"SELECT {col} FROM {table}"))
    await engine.dispose()
