"""Auto-assignment on a REAL PostgreSQL, reproducing the production collections.

Opt-in (HOARD_TEST_DATABASE_URL, ``pytest -m postgres``). 'Family JAP - Latam' is a
single-category collection with only Famicom Disk System plus stray NES and SNES
catalogs linked; 'Zelda' is multi-category with Switch items and a wishlist.
"""

from __future__ import annotations

from collections.abc import AsyncGenerator
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from api.dependencies import get_db
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection, CollectionCatalog
from core.bootstrap import ensure_schema
from core.database import get_async_session
from main import app
from tests.conftest import HOARD_TEST_DATABASE_URL

pytestmark = pytest.mark.postgres


@pytest.fixture()
async def pg_factory() -> AsyncGenerator[async_sessionmaker[AsyncSession], None]:
    if HOARD_TEST_DATABASE_URL is None:
        pytest.skip("HOARD_TEST_DATABASE_URL is not set")
    engine = create_async_engine(HOARD_TEST_DATABASE_URL, poolclass=NullPool)
    await ensure_schema(engine)
    yield async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    await engine.dispose()


@pytest.fixture()
async def client(
    pg_factory: async_sessionmaker[AsyncSession],
) -> AsyncGenerator[AsyncClient, None]:
    async def _session() -> AsyncGenerator[AsyncSession, None]:
        engine = create_async_engine(str(HOARD_TEST_DATABASE_URL), poolclass=NullPool)
        try:
            async with async_sessionmaker(engine, expire_on_commit=False)() as session:
                yield session
        finally:
            await engine.dispose()

    app.dependency_overrides[get_async_session] = _session
    app.dependency_overrides[get_db] = _session
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as ac:
        yield ac
    app.dependency_overrides.pop(get_async_session, None)
    app.dependency_overrides.pop(get_db, None)


@pytest.fixture()
async def world(pg_factory: async_sessionmaker[AsyncSession]) -> dict:
    tag = uuid4().hex[:8]
    async with pg_factory() as db:
        games = MainCategory(name=f"Videojuegos-{tag}", slug=f"vg-{tag}")
        books = MainCategory(name=f"Libros-{tag}", slug=f"bk-{tag}")
        db.add_all([games, books])
        await db.flush()
        subs = {
            slug: SubCategory(main_category_id=main.id, name=name, slug=slug)
            for slug, main, name in (
                ("fds", games, "Famicom Disk System"), ("nes", games, "NES/Famicom"),
                ("snes", games, "SNES"), ("switch", games, "Nintendo Switch"),
                ("n64", games, "Nintendo 64"), ("novel", books, "Novelas"),
            )
        }
        db.add_all(subs.values())
        await db.flush()
        catalogs = {k: Catalog(sub_category_id=s.id, name=f"{s.name}-{tag}") for k, s in subs.items()}
        db.add_all(catalogs.values())
        await db.flush()
        items = {k: CatalogItem(catalog_id=c.id, title=f"{k} game") for k, c in catalogs.items()}
        db.add_all(items.values())
        family = Collection(
            name=f"Family JAP-{tag}", collection_type="single_category",
            restricted_to_sub_category_id=subs["fds"].id,
        )
        family.sub_categories = [subs["fds"]]
        zelda = Collection(name=f"Zelda-{tag}", collection_type="multi_category")
        db.add_all([family, zelda])
        await db.flush()
        # Stray links of the real data: NES and SNES catalogs on a FDS-only collection.
        db.add_all([
            CollectionCatalog(collection_id=family.id, catalog_id=catalogs["nes"].id),
            CollectionCatalog(collection_id=family.id, catalog_id=catalogs["snes"].id),
        ])
        await db.commit()
        return {
            "family": str(family.id), "zelda": str(zelda.id),
            "subs": {k: str(v.id) for k, v in subs.items()},
            "items": {k: str(v.id) for k, v in items.items()},
            "catalogs": {k: str(v.id) for k, v in catalogs.items()},
        }


async def _add(client: AsyncClient, collection_id: str, item_id: str):
    return await client.post(
        f"/api/collections/{collection_id}/items",
        json={"catalog_item_id": item_id, "condition": "good"},
    )


async def test_nes_game_into_family_adds_sub_category_and_keeps_check(
    client: AsyncClient, world: dict, pg_factory: async_sessionmaker[AsyncSession]
) -> None:
    response = await _add(client, world["family"], world["items"]["nes"])
    assert response.status_code == 201, response.text
    assert response.json()["auto_assigned"][0]["sub_category_ids"] == [world["subs"]["nes"]]
    async with pg_factory() as db:
        collection = await db.get(Collection, world["family"])
        await db.refresh(collection)
        assert set(collection.sub_category_ids) == {world["subs"]["fds"], world["subs"]["nes"]}
        assert collection.collection_type == "single_category"
        assert collection.restricted_to_sub_category_id is not None
        check = await db.execute(
            text("SELECT 1 FROM pg_constraint WHERE conname='check_single_category_restriction'")
        )
        assert check.first() is not None


async def test_snes_stray_catalog_item_is_accepted_and_adding_twice_is_idempotent(
    client: AsyncClient, world: dict, pg_factory: async_sessionmaker[AsyncSession]
) -> None:
    first = await _add(client, world["family"], world["items"]["snes"])
    second = await _add(client, world["family"], world["items"]["snes"])
    assert (first.status_code, second.status_code) == (201, 201)
    assert second.json()["auto_assigned"] == []
    async with pg_factory() as db:
        links = (
            await db.execute(
                select(CollectionCatalog).where(CollectionCatalog.collection_id == world["family"])
            )
        ).scalars().all()
        assert len({link.catalog_id for link in links}) == len(links)


async def test_book_into_family_returns_422_with_both_categories(
    client: AsyncClient, world: dict
) -> None:
    response = await _add(client, world["family"], world["items"]["novel"])
    assert response.status_code == 422
    assert "otra categoría" in response.json()["detail"]
    assert "Libros-" in response.json()["detail"] and "Videojuegos-" in response.json()["detail"]


async def test_zelda_multi_category_links_catalog_for_item_and_wishlist(
    client: AsyncClient, world: dict, pg_factory: async_sessionmaker[AsyncSession]
) -> None:
    added = await _add(client, world["zelda"], world["items"]["switch"])
    wished = await client.post(
        "/api/wishlist",
        json={"collection_id": world["zelda"], "catalog_item_id": world["items"]["n64"]},
    )
    assert added.status_code == 201 and wished.status_code == 201, wished.text
    async with pg_factory() as db:
        linked = {
            str(c)
            for c in (
                await db.execute(
                    select(CollectionCatalog.catalog_id).where(
                        CollectionCatalog.collection_id == world["zelda"]
                    )
                )
            ).scalars()
        }
    assert linked == {world["catalogs"]["switch"], world["catalogs"]["n64"]}


async def test_wishlist_for_family_adds_sub_category(
    client: AsyncClient, world: dict
) -> None:
    response = await client.post(
        "/api/wishlist",
        json={"collection_id": world["family"], "catalog_item_id": world["items"]["n64"]},
    )
    assert response.status_code == 201, response.text
    assigned = response.json()["auto_assigned"][0]
    assert assigned["sub_category_ids"] == [world["subs"]["n64"]]
