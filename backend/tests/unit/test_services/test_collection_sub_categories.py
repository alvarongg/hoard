"""Unit tests: N sub-categories per collection and automatic catalog assignment."""

from __future__ import annotations

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import CollectionCatalog
from api.schemas.collection import CollectionCreate, CollectionUpdate
from api.schemas.collection_item import CollectionItemCreate
from api.services.collection_catalog_service import resolve_catalog_ids
from api.services.collection_item_service import CollectionItemService
from api.services.collection_service import CollectionService
from core.bootstrap import SUB_CATEGORY_BACKFILL
from core.exceptions import ValidationError


@pytest.fixture()
async def db_session() -> AsyncSession:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    async with factory() as session:
        yield session
    await engine.dispose()


@pytest.fixture()
def service(db_session: AsyncSession) -> CollectionService:
    return CollectionService(db_session)


async def _sub(db: AsyncSession, main: MainCategory, slug: str) -> SubCategory:
    sub = SubCategory(main_category_id=main.id, name=slug.title(), slug=slug)
    db.add(sub)
    await db.flush()
    return sub


@pytest.fixture()
async def world(db_session: AsyncSession) -> dict:
    """Games (famicom, fds, switch) and Music (vinyl); one catalog each, two for famicom."""
    games = MainCategory(name="Games", slug="games")
    music = MainCategory(name="Music", slug="music")
    db_session.add_all([games, music])
    await db_session.flush()
    subs = {s: await _sub(db_session, games, s) for s in ("famicom", "fds", "switch")}
    subs["vinyl"] = await _sub(db_session, music, "vinyl")
    catalogs: dict[str, list[Catalog]] = {}
    for slug, names in {
        "famicom": ["Famicom A", "Famicom B"], "fds": ["FDS"], "vinyl": ["Vinyl"],
    }.items():
        catalogs[slug] = [Catalog(sub_category_id=subs[slug].id, name=n) for n in names]
        db_session.add_all(catalogs[slug])
    db_session.add(
        Catalog(sub_category_id=subs["switch"].id, name="Old Switch", is_active=False)
    )
    await db_session.commit()
    return {"subs": subs, "catalogs": catalogs}


def _create(world: dict, *slugs: str, name: str = "Nintendo") -> CollectionCreate:
    return CollectionCreate(
        name=name,
        collection_type="single_category",
        sub_category_ids=[str(world["subs"][s].id) for s in slugs],
    )


class TestCreate:
    async def test_create_with_two_sub_categories_stores_both(self, service, world):
        collection = await service.create(_create(world, "famicom", "fds"))
        assert set(collection.sub_category_ids) == {
            str(world["subs"]["famicom"].id), str(world["subs"]["fds"].id),
        }
        assert collection.restricted_to_sub_category_id == collection.sub_categories[0].id

    async def test_create_exposes_shared_main_category_id(self, service, world):
        collection = await service.create(_create(world, "famicom", "fds"))
        assert collection.main_category_id == str(world["subs"]["famicom"].main_category_id)

    async def test_create_with_legacy_single_id_still_works(self, service, world):
        data = CollectionCreate(
            name="Legacy",
            collection_type="single_category",
            restricted_to_sub_category_id=str(world["subs"]["fds"].id),
        )
        collection = await service.create(data)
        assert collection.sub_category_ids == [str(world["subs"]["fds"].id)]

    async def test_create_with_sub_categories_of_two_categories_raises(
        self, service, world
    ):
        with pytest.raises(ValidationError, match="same category"):
            await service.create(_create(world, "famicom", "vinyl"))

    async def test_create_with_unknown_sub_category_raises(self, service):
        data = CollectionCreate(
            name="X",
            collection_type="single_category",
            sub_category_ids=["00000000-0000-0000-0000-000000000001"],
        )
        with pytest.raises(ValidationError, match="does not exist"):
            await service.create(data)

    async def test_create_single_category_without_sub_categories_is_invalid(self):
        with pytest.raises(ValueError):
            CollectionCreate(name="X", collection_type="single_category")

    async def test_create_assigns_active_catalogs_of_every_sub_category(
        self, service, world, db_session
    ):
        collection = await service.create(_create(world, "famicom", "fds", "switch"))
        expected = {str(c.id) for c in world["catalogs"]["famicom"] + world["catalogs"]["fds"]}
        assert set(collection.auto_assigned_catalog_ids) == expected
        linked = (
            await db_session.execute(select(CollectionCatalog.catalog_id))
        ).scalars().all()
        assert {str(c) for c in linked} == expected

    async def test_create_without_catalogs_assigns_nothing(self, service, world):
        collection = await service.create(_create(world, "switch"))
        assert collection.auto_assigned_catalog_ids == []

    async def test_create_mixed_ignores_sub_categories(self, service):
        collection = await service.create(
            CollectionCreate(name="Mix", collection_type="mixed")
        )
        assert collection.sub_category_ids == []


class TestUpdate:
    async def test_adding_sub_category_assigns_only_new_catalogs(
        self, service, world, db_session
    ):
        collection = await service.create(_create(world, "famicom"))
        updated = await service.update(
            str(collection.id),
            CollectionUpdate(sub_category_ids=[
                str(world["subs"]["famicom"].id), str(world["subs"]["fds"].id),
            ]),
        )
        assert updated.auto_assigned_catalog_ids == [str(world["catalogs"]["fds"][0].id)]
        count = len((await db_session.execute(select(CollectionCatalog))).scalars().all())
        assert count == 3

    async def test_resaving_same_sub_categories_does_not_duplicate(
        self, service, world, db_session
    ):
        collection = await service.create(_create(world, "famicom"))
        updated = await service.update(
            str(collection.id),
            CollectionUpdate(sub_category_ids=[str(world["subs"]["famicom"].id)]),
        )
        assert updated.auto_assigned_catalog_ids == []
        count = len((await db_session.execute(select(CollectionCatalog))).scalars().all())
        assert count == 2

    async def test_removing_sub_category_keeps_catalogs_and_reports_zero_orphans(
        self, service, world, db_session
    ):
        collection = await service.create(_create(world, "famicom", "fds"))
        updated = await service.update(
            str(collection.id),
            CollectionUpdate(sub_category_ids=[str(world["subs"]["famicom"].id)]),
        )
        assert updated.sub_category_ids == [str(world["subs"]["famicom"].id)]
        assert updated.orphaned_item_count == 0
        count = len((await db_session.execute(select(CollectionCatalog))).scalars().all())
        assert count == 3

    async def test_removing_sub_category_with_items_keeps_items_and_warns(
        self, service, world, db_session
    ):
        collection = await service.create(_create(world, "famicom", "fds"))
        item_service = CollectionItemService(db_session)
        catalog_item = CatalogItem(catalog_id=world["catalogs"]["fds"][0].id, title="Zelda")
        db_session.add(catalog_item)
        await db_session.commit()
        await item_service.add_item(
            str(collection.id),
            CollectionItemCreate(catalog_item_id=str(catalog_item.id), condition="good"),
        )
        updated = await service.update(
            str(collection.id),
            CollectionUpdate(sub_category_ids=[str(world["subs"]["famicom"].id)]),
        )
        assert updated.orphaned_item_count == 1
        assert len(await item_service.list_by_collection(str(collection.id))) == 1

    async def test_update_sub_categories_on_mixed_collection_raises(self, service):
        collection = await service.create(
            CollectionCreate(name="Mix", collection_type="mixed")
        )
        with pytest.raises(ValidationError):
            await service.update(
                str(collection.id), CollectionUpdate(sub_category_ids=["x"])
            )

    async def test_update_with_empty_list_raises(self, service, world):
        collection = await service.create(_create(world, "famicom"))
        with pytest.raises(ValidationError):
            await service.update(str(collection.id), CollectionUpdate(sub_category_ids=[]))


class TestItemValidation:
    async def _add(self, db: AsyncSession, collection_id: str, catalog: Catalog):
        catalog_item = CatalogItem(catalog_id=catalog.id, title="Game")
        db.add(catalog_item)
        await db.commit()
        return await CollectionItemService(db).add_item(
            collection_id,
            CollectionItemCreate(catalog_item_id=str(catalog_item.id), condition="good"),
        )

    async def test_item_of_any_selected_sub_category_is_accepted(
        self, service, world, db_session
    ):
        collection = await service.create(_create(world, "famicom", "fds"))
        for slug in ("famicom", "fds"):
            item = await self._add(
                db_session, str(collection.id), world["catalogs"][slug][0]
            )
            assert item.id is not None

    async def test_item_of_other_sub_category_of_same_category_adds_it(
        self, service, world, db_session
    ):
        collection = await service.create(_create(world, "famicom", "fds"))
        other = Catalog(sub_category_id=world["subs"]["switch"].id, name="Switch")
        db_session.add(other)
        await db_session.commit()
        item = await self._add(db_session, str(collection.id), other)
        await db_session.refresh(collection)
        assert str(world["subs"]["switch"].id) in collection.sub_category_ids
        assert collection.restricted_to_sub_category_id == collection.sub_categories[0].id
        assert item.auto_assigned[0]["sub_category_ids"] == [str(world["subs"]["switch"].id)]

    async def test_item_of_other_category_is_rejected(self, service, world, db_session):
        collection = await service.create(_create(world, "famicom", "fds"))
        with pytest.raises(ValidationError, match="otra categoría"):
            await self._add(db_session, str(collection.id), world["catalogs"]["vinyl"][0])

    async def test_validate_item_sub_category_uses_all_sub_categories(
        self, service, world
    ):
        collection = await service.create(_create(world, "famicom", "fds"))
        await service.validate_item_sub_category(
            str(collection.id), str(world["subs"]["fds"].id)
        )
        with pytest.raises(ValidationError):
            await service.validate_item_sub_category(
                str(collection.id), str(world["subs"]["switch"].id)
            )


class TestCatalogFallbackAndBackfill:
    async def test_resolve_catalog_ids_falls_back_to_all_sub_categories(
        self, service, world, db_session
    ):
        collection = await service.create(_create(world, "famicom", "fds"))
        await db_session.execute(CollectionCatalog.__table__.delete())
        await db_session.commit()
        ids = await resolve_catalog_ids(db_session, str(collection.id))
        assert len(ids) == 3

    async def test_backfill_links_legacy_sub_category_once(
        self, world, db_session
    ):
        from sqlalchemy import text

        from api.models.collection import Collection

        legacy = Collection(
            name="Legacy", collection_type="single_category",
            restricted_to_sub_category_id=world["subs"]["famicom"].id,
        )
        db_session.add(legacy)
        await db_session.commit()
        for _ in range(2):
            await db_session.execute(text(SUB_CATEGORY_BACKFILL))
        await db_session.commit()
        db_session.expire_all()
        await db_session.refresh(legacy)
        assert legacy.sub_category_ids == [str(world["subs"]["famicom"].id)]
