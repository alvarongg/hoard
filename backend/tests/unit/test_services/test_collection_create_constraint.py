"""Regression: creating collections must satisfy ``check_single_category_restriction``.

The original bug (production 500): ``create`` added the Collection and then ran
queries, whose autoflush emitted the INSERT with ``restricted_to_sub_category_id``
NULL before it was assigned. SQLite tests did not see it because the model had no CHECK.
"""

from __future__ import annotations

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.models.base import Base
from api.models.catalog import Catalog
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection
from api.schemas.collection import CollectionCreate
from api.services.collection_catalog_service import (
    CollectionCatalogService,
    resolve_catalog_ids,
)
from api.services.collection_service import CollectionService
from api.services.json_import_service import importable_collection_type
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
async def subs(db_session: AsyncSession) -> dict[str, SubCategory]:
    games = MainCategory(name="Games", slug="games")
    music = MainCategory(name="Music", slug="music")
    db_session.add_all([games, music])
    await db_session.flush()
    rows = {
        "nes": SubCategory(main_category_id=games.id, name="NES", slug="nes"),
        "snes": SubCategory(main_category_id=games.id, name="SNES", slug="snes"),
        "vinyl": SubCategory(main_category_id=music.id, name="Vinyl", slug="vinyl"),
    }
    db_session.add_all(rows.values())
    await db_session.commit()
    return rows


def _create(**overrides: object) -> CollectionCreate:
    return CollectionCreate(**{"name": "Pokemon", **overrides})  # type: ignore[arg-type]


class TestModelConstraint:
    async def test_single_category_row_without_restriction_is_rejected(
        self, db_session: AsyncSession
    ) -> None:
        db_session.add(Collection(name="Bad", collection_type="single_category"))
        with pytest.raises(IntegrityError, match="check_single_category_restriction"):
            await db_session.flush()

    @pytest.mark.parametrize("kind", ["multi_category", "mixed"])
    async def test_other_types_without_restriction_are_accepted(
        self, db_session: AsyncSession, kind: str
    ) -> None:
        db_session.add(Collection(name="Ok", collection_type=kind))
        await db_session.flush()


class TestCreateSingleCategory:
    async def test_one_sub_category_sets_legacy_column_and_link(
        self, db_session: AsyncSession, subs: dict[str, SubCategory]
    ) -> None:
        created = await CollectionService(db_session).create(
            _create(sub_category_ids=[str(subs["nes"].id)])
        )
        assert str(created.restricted_to_sub_category_id) == str(subs["nes"].id)
        assert created.sub_category_ids == [str(subs["nes"].id)]

    async def test_several_sub_categories_mirror_first_one(
        self, db_session: AsyncSession, subs: dict[str, SubCategory]
    ) -> None:
        ids = [str(subs["snes"].id), str(subs["nes"].id)]
        created = await CollectionService(db_session).create(_create(sub_category_ids=ids))
        assert str(created.restricted_to_sub_category_id) == ids[0]
        assert set(created.sub_category_ids) == set(ids)

    async def test_legacy_restricted_id_only_still_works(
        self, db_session: AsyncSession, subs: dict[str, SubCategory]
    ) -> None:
        created = await CollectionService(db_session).create(
            _create(restricted_to_sub_category_id=str(subs["nes"].id))
        )
        assert created.sub_category_ids == [str(subs["nes"].id)]

    async def test_unknown_sub_category_raises_validation_error_not_integrity(
        self, db_session: AsyncSession
    ) -> None:
        with pytest.raises(ValidationError, match="does not exist"):
            await CollectionService(db_session).create(
                _create(sub_category_ids=["00000000-0000-0000-0000-0000000000aa"])
            )

    async def test_sub_categories_of_different_categories_raise_validation_error(
        self, db_session: AsyncSession, subs: dict[str, SubCategory]
    ) -> None:
        with pytest.raises(ValidationError, match="same category"):
            await CollectionService(db_session).create(
                _create(sub_category_ids=[str(subs["nes"].id), str(subs["vinyl"].id)])
            )


class TestCreateOtherTypes:
    @pytest.mark.parametrize("kind", ["multi_category", "mixed"])
    async def test_without_restriction(self, db_session: AsyncSession, kind: str) -> None:
        created = await CollectionService(db_session).create(_create(collection_type=kind))
        assert created.restricted_to_sub_category_id is None
        assert created.sub_category_ids == []

    async def test_multi_category_with_unknown_restriction_raises_validation_error(
        self, db_session: AsyncSession
    ) -> None:
        with pytest.raises(ValidationError, match="does not exist"):
            await CollectionService(db_session).create(
                _create(
                    collection_type="multi_category",
                    restricted_to_sub_category_id="00000000-0000-0000-0000-0000000000aa",
                )
            )


class TestCatalogLinks:
    async def _catalog(self, db: AsyncSession, sub: SubCategory, name: str) -> Catalog:
        catalog = Catalog(sub_category_id=sub.id, name=name)
        db.add(catalog)
        await db.commit()
        return catalog

    async def test_associate_catalog_of_same_category_adds_its_sub_category(
        self, db_session: AsyncSession, subs: dict[str, SubCategory]
    ) -> None:
        collection = await CollectionService(db_session).create(
            _create(sub_category_ids=[str(subs["nes"].id)])
        )
        other = await self._catalog(db_session, subs["snes"], "SNES games")
        await CollectionCatalogService(db_session).associate(collection.id, other.id)
        await db_session.refresh(collection)
        assert set(collection.sub_category_ids) == {str(subs["nes"].id), str(subs["snes"].id)}
        assert str(collection.restricted_to_sub_category_id) == str(collection.sub_categories[0].id)

    async def test_associate_catalog_of_other_category_raises_validation_error(
        self, db_session: AsyncSession, subs: dict[str, SubCategory]
    ) -> None:
        collection = await CollectionService(db_session).create(
            _create(sub_category_ids=[str(subs["nes"].id)])
        )
        other = await self._catalog(db_session, subs["vinyl"], "Vinyl")
        with pytest.raises(ValidationError, match="otra categoría"):
            await CollectionCatalogService(db_session).associate(collection.id, other.id)

    async def test_resolve_ignores_linked_catalogs_outside_the_sub_categories(
        self, db_session: AsyncSession, subs: dict[str, SubCategory]
    ) -> None:
        from api.models.collection import CollectionCatalog

        collection = await CollectionService(db_session).create(
            _create(sub_category_ids=[str(subs["nes"].id)])
        )
        mine = await self._catalog(db_session, subs["nes"], "NES games")
        stray = await self._catalog(db_session, subs["snes"], "SNES games")
        # Legacy data: a stray link created before associate() validated.
        db_session.add(CollectionCatalog(collection_id=collection.id, catalog_id=stray.id))
        await db_session.commit()
        resolved = await resolve_catalog_ids(db_session, collection.id)
        assert {str(c) for c in resolved} == {str(mine.id)}


class TestImportType:
    def test_single_category_without_restriction_falls_back(self) -> None:
        assert (
            importable_collection_type("single_category", fallback="mixed", has_restriction=False)
            == "mixed"
        )

    def test_single_category_with_restriction_is_kept(self) -> None:
        assert (
            importable_collection_type("single_category", fallback="mixed", has_restriction=True)
            == "single_category"
        )

    def test_unknown_or_missing_type_uses_fallback(self) -> None:
        assert importable_collection_type("weird", fallback="mixed", has_restriction=False) == "mixed"
        assert importable_collection_type(None, fallback="mixed", has_restriction=False) == "mixed"


class TestQuickAddOnSingleCategory:
    async def test_quick_catalog_is_filed_under_the_collection_sub_category(
        self, db_session: AsyncSession, subs: dict[str, SubCategory]
    ) -> None:
        from api.schemas.quick_add import CatalogQuickAdd
        from api.services.quick_add_service import QuickAddService

        collection = await CollectionService(db_session).create(
            _create(sub_category_ids=[str(subs["nes"].id)])
        )
        catalog = await QuickAddService(db_session).quick_add_catalog(
            collection.id, CatalogQuickAdd(name="Mis rarezas", tematica="Rarezas")
        )
        assert str(catalog.sub_category_id) == str(subs["nes"].id)

    async def _quick_add(self, db_session, collection, catalog):
        from api.schemas.collection_item import CollectionItemCreate
        from api.schemas.quick_add import CatalogItemQuickAdd
        from api.services.quick_add_service import QuickAddService

        return await QuickAddService(db_session).quick_add_catalog_item_and_collection_item(
            collection.id,
            CatalogItemQuickAdd(
                catalog_id=catalog.id,
                title="X",
                collection_item=CollectionItemCreate(
                    catalog_item_id="ignored", condition="good"
                ),
            ),
        )

    async def test_quick_item_from_stray_linked_catalog_adds_its_sub_category(
        self, db_session: AsyncSession, subs: dict[str, SubCategory]
    ) -> None:
        from api.models.collection import CollectionCatalog

        collection = await CollectionService(db_session).create(
            _create(sub_category_ids=[str(subs["nes"].id)])
        )
        stray = Catalog(sub_category_id=subs["snes"].id, name="SNES")
        db_session.add(stray)
        await db_session.flush()
        db_session.add(CollectionCatalog(collection_id=collection.id, catalog_id=stray.id))
        await db_session.commit()
        item = await self._quick_add(db_session, collection, stray)
        await db_session.refresh(collection)
        assert str(subs["snes"].id) in collection.sub_category_ids
        assert item.auto_assigned[0]["sub_category_ids"] == [str(subs["snes"].id)]

    async def test_quick_item_from_other_category_raises_validation_error(
        self, db_session: AsyncSession, subs: dict[str, SubCategory]
    ) -> None:
        collection = await CollectionService(db_session).create(
            _create(sub_category_ids=[str(subs["nes"].id)])
        )
        vinyl = Catalog(sub_category_id=subs["vinyl"].id, name="Vinyl")
        db_session.add(vinyl)
        await db_session.commit()
        with pytest.raises(ValidationError, match="otra categoría"):
            await self._quick_add(db_session, collection, vinyl)
