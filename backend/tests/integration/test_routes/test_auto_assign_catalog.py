"""Adding an item to a collection / wishlist links its catalog automatically."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.dependencies import get_db
from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection, CollectionCatalog
from main import app

_engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)
OTHER_CATEGORY = "otra categoría"


async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as session:
        yield session


@pytest.fixture(autouse=True)
async def _setup_db():
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


@pytest.fixture()
async def client() -> AsyncGenerator[AsyncClient, None]:
    app.dependency_overrides[get_db] = _override_get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


@pytest.fixture()
async def db() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as session:
        yield session


def _new_id() -> str:
    return str(uuid4())


async def _catalog_with_item(db: AsyncSession, sub: SubCategory, name: str) -> dict[str, str]:
    catalog = Catalog(id=_new_id(), sub_category_id=sub.id, name=name)
    other_catalog = Catalog(id=_new_id(), sub_category_id=sub.id, name=f"{name} extra")
    db.add_all([catalog, other_catalog])
    await db.flush()
    item = CatalogItem(id=_new_id(), catalog_id=catalog.id, title=f"{name} game")
    db.add(item)
    await db.flush()
    return {"item": item.id, "catalog": catalog.id, "extra_catalog": other_catalog.id}


@pytest.fixture()
async def world(db: AsyncSession) -> dict:
    """Videojuegos (NES, N64) + Libros (Novelas); catalogs and collections."""
    games = MainCategory(id=_new_id(), name="Videojuegos", slug="games")
    books = MainCategory(id=_new_id(), name="Libros", slug="books")
    db.add_all([games, books])
    await db.flush()
    subs = {
        key: SubCategory(id=_new_id(), main_category_id=main.id, name=name, slug=key)
        for key, main, name in (
            ("nes", games, "NES"), ("n64", games, "Nintendo 64"), ("novel", books, "Novelas"),
        )
    }
    db.add_all(subs.values())
    await db.flush()
    data = {k: await _catalog_with_item(db, sub, sub.name) for k, sub in subs.items()}
    single = Collection(
        id=_new_id(), name="Family", collection_type="single_category",
        restricted_to_sub_category_id=subs["nes"].id,
    )
    single.sub_categories = [subs["nes"]]
    multi = Collection(id=_new_id(), name="Zelda", collection_type="multi_category")
    mixed = Collection(id=_new_id(), name="Mix", collection_type="mixed")
    db.add_all([single, multi, mixed])
    await db.commit()
    return {"subs": subs, "data": data, "single": single.id, "multi": multi.id, "mixed": mixed.id}


async def _linked(db: AsyncSession, collection_id: str) -> set[str]:
    rows = await db.execute(
        select(CollectionCatalog.catalog_id).where(
            CollectionCatalog.collection_id == collection_id
        )
    )
    return {str(c) for c in rows.scalars()}


async def _add(client: AsyncClient, collection_id: str, item_id: str):
    return await client.post(
        f"/api/collections/{collection_id}/items",
        json={"catalog_item_id": item_id, "condition": "good"},
    )


@pytest.mark.parametrize("kind", ["multi", "mixed"])
async def test_add_item_to_multi_or_mixed_links_catalog_and_reports_it(
    client: AsyncClient, db: AsyncSession, world: dict, kind: str
) -> None:
    data = world["data"]["n64"]
    response = await _add(client, world[kind], data["item"])
    assert response.status_code == 201, response.text
    assigned = response.json()["auto_assigned"]
    assert [a["catalog_ids"] for a in assigned] == [[data["catalog"]]]
    assert assigned[0]["sub_category_ids"] == []
    assert assigned[0]["catalogs"][0]["name"] == "Nintendo 64"
    assert await _linked(db, world[kind]) == {data["catalog"]}


async def test_add_item_again_is_idempotent_and_reports_nothing(
    client: AsyncClient, db: AsyncSession, world: dict
) -> None:
    data = world["data"]["n64"]
    await _add(client, world["multi"], data["item"])
    second = await _add(client, world["multi"], data["item"])
    assert second.status_code == 201
    assert second.json()["auto_assigned"] == []
    assert await _linked(db, world["multi"]) == {data["catalog"]}


async def test_single_category_same_category_adds_sub_category_and_catalogs(
    client: AsyncClient, db: AsyncSession, world: dict
) -> None:
    data = world["data"]["n64"]
    response = await _add(client, world["single"], data["item"])
    assert response.status_code == 201, response.text
    assigned = response.json()["auto_assigned"][0]
    assert assigned["sub_category_ids"] == [str(world["subs"]["n64"].id)]
    assert set(assigned["catalog_ids"]) == {data["catalog"], data["extra_catalog"]}
    await db.refresh(await db.get(Collection, world["single"]))
    collection = await db.get(Collection, world["single"])
    await db.refresh(collection)
    assert set(collection.sub_category_ids) == {
        str(world["subs"]["nes"].id), str(world["subs"]["n64"].id),
    }
    # Legacy column keeps pointing at the first sub-category (CHECK constraint intact).
    assert str(collection.restricted_to_sub_category_id) == str(collection.sub_categories[0].id)
    assert collection.collection_type == "single_category"


async def test_single_category_item_of_own_sub_category_assigns_nothing_new_to_it(
    client: AsyncClient, world: dict
) -> None:
    response = await _add(client, world["single"], world["data"]["nes"]["item"])
    assert response.status_code == 201
    assert response.json()["auto_assigned"][0]["sub_category_ids"] == []


async def test_single_category_other_category_returns_422_with_clear_message(
    client: AsyncClient, db: AsyncSession, world: dict
) -> None:
    response = await _add(client, world["single"], world["data"]["novel"]["item"])
    assert response.status_code == 422
    detail = response.json()["detail"]
    assert OTHER_CATEGORY in detail and "(Libros)" in detail and "(Videojuegos)" in detail
    assert await _linked(db, world["single"]) == set()


async def test_quick_add_links_catalog_to_multi_collection(
    client: AsyncClient, db: AsyncSession, world: dict
) -> None:
    data = world["data"]["n64"]
    response = await client.post(
        f"/api/collections/{world['multi']}/items/quick",
        json={
            "catalog_id": data["catalog"],
            "catalog_item_id": data["item"],
            "title": "x",
            "collection_item": {"catalog_item_id": data["item"], "condition": "good"},
        },
    )
    assert response.status_code == 201, response.text
    assert response.json()["auto_assigned"][0]["catalog_ids"] == [data["catalog"]]
    assert data["catalog"] in await _linked(db, world["multi"])


async def test_membership_in_other_collection_links_catalog(
    client: AsyncClient, db: AsyncSession, world: dict
) -> None:
    data = world["data"]["n64"]
    created = (await _add(client, world["multi"], data["item"])).json()
    response = await client.post(f"/api/items/{created['id']}/collections/{world['single']}")
    assert response.status_code == 200, response.text
    assigned = response.json()["auto_assigned"][0]
    assert assigned["sub_category_ids"] == [str(world["subs"]["n64"].id)]
    assert data["catalog"] in await _linked(db, world["single"])


async def test_membership_other_category_returns_422(
    client: AsyncClient, world: dict
) -> None:
    created = (await _add(client, world["multi"], world["data"]["novel"]["item"])).json()
    response = await client.post(f"/api/items/{created['id']}/collections/{world['single']}")
    assert response.status_code == 422
    assert OTHER_CATEGORY in response.json()["detail"]


async def test_wishlist_create_links_catalog_to_each_collection(
    client: AsyncClient, db: AsyncSession, world: dict
) -> None:
    data = world["data"]["n64"]
    response = await client.post(
        "/api/wishlist",
        json={
            "collection_id": world["multi"],
            "catalog_item_id": data["item"],
            "collection_ids": [world["single"]],
        },
    )
    assert response.status_code == 201, response.text
    by_collection = {a["collection_id"]: a for a in response.json()["auto_assigned"]}
    assert by_collection[world["multi"]]["catalog_ids"] == [data["catalog"]]
    assert by_collection[world["single"]]["sub_category_ids"] == [str(world["subs"]["n64"].id)]
    assert data["catalog"] in await _linked(db, world["multi"])
    assert data["catalog"] in await _linked(db, world["single"])


async def test_wishlist_update_collections_links_new_ones_only(
    client: AsyncClient, db: AsyncSession, world: dict
) -> None:
    data = world["data"]["n64"]
    created = (
        await client.post(
            "/api/wishlist",
            json={"collection_id": world["multi"], "catalog_item_id": data["item"]},
        )
    ).json()
    response = await client.put(
        f"/api/wishlist/{created['id']}",
        json={"collection_ids": [world["multi"], world["mixed"]]},
    )
    assert response.status_code == 200, response.text
    assigned = response.json()["auto_assigned"]
    assert [a["collection_id"] for a in assigned] == [world["mixed"]]
    assert data["catalog"] in await _linked(db, world["mixed"])


async def test_wishlist_other_category_in_single_collection_returns_422(
    client: AsyncClient, world: dict
) -> None:
    response = await client.post(
        "/api/wishlist",
        json={
            "collection_id": world["single"],
            "catalog_item_id": world["data"]["novel"]["item"],
        },
    )
    assert response.status_code == 422
    assert OTHER_CATEGORY in response.json()["detail"]


async def test_wishlist_acquire_and_add_reports_auto_assigned(
    client: AsyncClient, db: AsyncSession, world: dict
) -> None:
    data = world["data"]["n64"]
    created = (
        await client.post(
            "/api/wishlist",
            json={"collection_id": world["single"], "catalog_item_id": data["item"]},
        )
    ).json()
    response = await client.post(
        f"/api/wishlist/{created['id']}/acquire-and-add",
        json={"collection_item": {"catalog_item_id": data["item"], "condition": "good"}},
    )
    assert response.status_code in (200, 201), response.text
    assert response.json()["is_acquired"] is True


async def test_manual_catalog_link_to_single_collection_adds_sub_category(
    client: AsyncClient, db: AsyncSession, world: dict
) -> None:
    data = world["data"]["n64"]
    response = await client.post(
        f"/api/collections/{world['single']}/catalogs",
        json={"catalog_id": data["catalog"]},
    )
    assert response.status_code in (200, 201), response.text
    collection = await db.get(Collection, world["single"])
    await db.refresh(collection)
    assert str(world["subs"]["n64"].id) in collection.sub_category_ids


async def test_single_category_can_be_widened_to_multi_category(
    client: AsyncClient, db: AsyncSession, world: dict
) -> None:
    response = await client.put(
        f"/api/collections/{world['single']}", json={"collection_type": "multi_category"}
    )
    assert response.status_code == 200, response.text
    assert response.json()["collection_type"] == "multi_category"
    added = await _add(client, world["single"], world["data"]["novel"]["item"])
    assert added.status_code == 201


async def test_multi_category_cannot_change_type(client: AsyncClient, world: dict) -> None:
    response = await client.put(
        f"/api/collections/{world['multi']}", json={"collection_type": "mixed"}
    )
    assert response.status_code == 422


async def test_catalog_search_cards_carry_their_main_category(
    client: AsyncClient, world: dict
) -> None:
    response = await client.get("/api/catalog-search/items?q=Novelas")
    assert response.status_code == 200, response.text
    card = response.json()["items"][0]
    assert card["main_category_name"] == "Libros"
    assert card["sub_category_id"] == str(world["subs"]["novel"].id)


async def test_search_with_collection_id_still_lists_only_linked_catalogs(
    client: AsyncClient, world: dict
) -> None:
    await _add(client, world["multi"], world["data"]["n64"]["item"])
    scoped = (await client.get(f"/api/catalog-search/items?collection_id={world['multi']}")).json()
    assert {c["catalog_id"] for c in scoped["items"]} == {world["data"]["n64"]["catalog"]}
    everything = (await client.get("/api/catalog-search/items")).json()
    assert everything["total"] > scoped["total"]
