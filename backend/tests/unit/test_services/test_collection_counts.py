"""Item / wishlist counts on the collection list (batched, soft-delete aware)."""

from __future__ import annotations

from datetime import datetime

import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection, CollectionItem, CollectionItemMembership
from api.models.wishlist import WishlistItem, WishlistItemCollection
from api.schemas.collection import CollectionResponse
from api.services.collection_service import CollectionService


@pytest.fixture()
async def db() -> AsyncSession:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    async with factory() as session:
        yield session
    await engine.dispose()


async def _catalog_item(db: AsyncSession) -> CatalogItem:
    main = MainCategory(name="Games", slug="games")
    db.add(main)
    await db.flush()
    sub = SubCategory(main_category_id=main.id, name="N64", slug="n64")
    db.add(sub)
    await db.flush()
    catalog = Catalog(sub_category_id=sub.id, name="N64")
    db.add(catalog)
    await db.flush()
    item = CatalogItem(catalog_id=catalog.id, title="Mario", custom_fields={})
    db.add(item)
    await db.flush()
    return item


def _collection(name: str) -> Collection:
    return Collection(name=name, collection_type="multi_category")


def _copy(collection_id: str, catalog_item_id: str, **kw) -> CollectionItem:
    return CollectionItem(
        collection_id=collection_id,
        catalog_item_id=catalog_item_id,
        condition="mint",
        custom_fields={},
        **kw,
    )


def _wish(collection_id: str, catalog_item_id: str, **kw) -> WishlistItem:
    return WishlistItem(collection_id=collection_id, catalog_item_id=catalog_item_id, **kw)


class TestCollectionListCounts:
    @pytest.mark.asyncio
    async def test_list_empty_collection_returns_zero_counts(self, db: AsyncSession) -> None:
        db.add(_collection("A"))
        await db.commit()
        [row] = await CollectionService(db).list()
        assert (row.item_count, row.wishlist_count) == (0, 0)

    @pytest.mark.asyncio
    async def test_list_counts_items_membership_and_skips_trash(self, db: AsyncSession) -> None:
        cat = await _catalog_item(db)
        a, b = _collection("A"), _collection("B")
        db.add_all([a, b])
        await db.flush()
        shared = _copy(a.id, cat.id)
        trashed = _copy(a.id, cat.id, deleted_at=datetime(2026, 1, 1))
        db.add_all([shared, trashed, _copy(b.id, cat.id)])
        await db.flush()
        db.add(CollectionItemMembership(collection_id=b.id, collection_item_id=shared.id))
        await db.commit()
        rows = {c.name: c for c in await CollectionService(db).list()}
        assert rows["A"].item_count == 1
        assert rows["B"].item_count == 2

    @pytest.mark.asyncio
    async def test_list_counts_pending_wishlist_with_links(self, db: AsyncSession) -> None:
        cat = await _catalog_item(db)
        a, b = _collection("A"), _collection("B")
        db.add_all([a, b])
        await db.flush()
        multi = _wish(a.id, cat.id)
        acquired = _wish(a.id, cat.id, is_acquired=True)
        trashed = _wish(a.id, cat.id, deleted_at=datetime(2026, 1, 1))
        db.add_all([multi, acquired, trashed])
        await db.flush()
        db.add_all([
            WishlistItemCollection(wishlist_item_id=multi.id, collection_id=a.id),
            WishlistItemCollection(wishlist_item_id=multi.id, collection_id=b.id),
        ])
        await db.commit()
        rows = {c.name: c for c in await CollectionService(db).list()}
        assert rows["A"].wishlist_count == 1
        assert rows["B"].wishlist_count == 1

    @pytest.mark.asyncio
    async def test_response_schema_exposes_counts(self, db: AsyncSession) -> None:
        db.add(_collection("A"))
        await db.commit()
        [row] = await CollectionService(db).list()
        payload = CollectionResponse.model_validate(row).model_dump()
        assert payload["item_count"] == 0 and payload["wishlist_count"] == 0
