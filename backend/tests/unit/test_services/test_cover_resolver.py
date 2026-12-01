"""Unit tests for the offline cover resolver (wishlist / collection cards)."""

from __future__ import annotations

from collections.abc import AsyncGenerator

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.models.base import Base
from api.models.catalog_image import STATUS_DONE, STATUS_FAILED, STATUS_PENDING, CatalogImage
from api.schemas.item_origin import catalog_display_fields, origin_from_catalog_item
from api.services.catalog_image_service import local_url_for, url_hash
from api.services.cover_resolver import (
    CoverResolver,
    ResolvedCover,
    cover_candidates,
    pick_cover,
)

# Real production URL: libretro git symlink with URL-encoded parentheses / comma.
OOT = (
    "https://raw.githubusercontent.com/libretro-thumbnails/Nintendo_-_Nintendo_64/master/"
    "Named_Boxarts/Legend%20of%20Zelda%2C%20The%20-%20Ocarina%20of%20Time%20%28USA%29"
    "%20%28Rev%202%29.png"
)
OOT_DECODED = OOT.replace("%20", " ").replace("%2C", ",").replace("%28", "(").replace("%29", ")")
BOX = "https://x.test/box_front.png"
TITLE = "https://x.test/title.png"


@pytest.fixture()
async def db() -> AsyncGenerator[AsyncSession, None]:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with async_sessionmaker(engine, expire_on_commit=False)() as session:
        yield session
    await engine.dispose()


async def _mirror(db: AsyncSession, url: str, status: str = STATUS_DONE) -> None:
    db.add(CatalogImage(url_hash=url_hash(url), source_url=url, status=status))
    await db.commit()


class TestCoverCandidates:
    def test_cover_candidates_with_images_orders_cover_box_front_then_rest(self) -> None:
        images = [{"url": TITLE, "type": "title_screen"}, {"url": BOX, "type": "box_front"}]
        assert cover_candidates(OOT, images) == [OOT, BOX, TITLE]

    def test_cover_candidates_with_duplicates_and_junk_dedupes(self) -> None:
        images = [{"url": OOT, "type": "box_front"}, {"type": "x"}, "bad", {"url": ""}]
        assert cover_candidates(OOT, images) == [OOT]

    def test_cover_candidates_without_cover_uses_box_front(self) -> None:
        assert cover_candidates(None, [{"url": BOX, "type": "box_front"}]) == [BOX]

    def test_cover_candidates_with_unassigned_image_never_uses_it_as_cover(self) -> None:
        images = [{"url": BOX, "type": "unassigned"}]
        assert cover_candidates(None, images) == []

    def test_cover_candidates_with_nothing_returns_empty(self) -> None:
        assert cover_candidates(None, None) == []


class TestPickCover:
    def test_pick_cover_mirrored_encoded_url_returns_local_with_remote_fallback(self) -> None:
        got = pick_cover([OOT], {url_hash(OOT): STATUS_DONE})
        assert got == ResolvedCover(local_url_for(url_hash(OOT)), OOT)
        assert got.url.startswith("/uploads/catalog/")

    def test_pick_cover_encoding_is_part_of_the_key(self) -> None:
        # The mirror hashes the exact stored string: decoded parentheses are another URL.
        assert url_hash(OOT) != url_hash(OOT_DECODED)
        got = pick_cover([OOT_DECODED], {url_hash(OOT): STATUS_DONE})
        assert got == ResolvedCover(OOT_DECODED, None)

    def test_pick_cover_failed_cover_falls_back_to_mirrored_box_front(self) -> None:
        states = {url_hash(OOT): STATUS_FAILED, url_hash(BOX): STATUS_DONE}
        assert pick_cover([OOT, BOX], states).url == local_url_for(url_hash(BOX))

    def test_pick_cover_already_local_url_is_kept(self) -> None:
        local = "/uploads/catalog/ab/abc.webp"
        assert pick_cover([local], {}) == ResolvedCover(local, None)

    def test_pick_cover_not_mirrored_returns_remote(self) -> None:
        assert pick_cover([OOT, BOX], {}) == ResolvedCover(OOT, None)

    def test_pick_cover_no_candidates_returns_none(self) -> None:
        assert pick_cover([], {}) == ResolvedCover(None, None)


class TestCoverResolver:
    async def test_resolve_mirrored_cover_returns_local(self, db: AsyncSession) -> None:
        await _mirror(db, OOT)
        got = await CoverResolver(db).resolve({"k": (OOT, None)})
        assert got["k"].url == local_url_for(url_hash(OOT))
        assert got["k"].fallback_url == OOT

    async def test_resolve_unknown_url_queues_pending_and_returns_remote(
        self, db: AsyncSession
    ) -> None:
        got = await CoverResolver(db).resolve({"k": (OOT, [{"url": BOX, "type": "box_front"}])})
        assert got["k"] == ResolvedCover(OOT, None)
        rows = (await db.execute(select(CatalogImage.url_hash, CatalogImage.status))).all()
        assert dict(rows) == {url_hash(OOT): STATUS_PENDING, url_hash(BOX): STATUS_PENDING}

    async def test_resolve_known_failed_url_is_not_requeued(self, db: AsyncSession) -> None:
        await _mirror(db, OOT, STATUS_FAILED)
        await CoverResolver(db).resolve({"k": (OOT, None)})
        status = (await db.execute(select(CatalogImage.status))).scalars().all()
        assert status == [STATUS_FAILED]

    async def test_resolve_without_enqueue_writes_nothing(self, db: AsyncSession) -> None:
        await CoverResolver(db, enqueue=False).resolve({"k": (OOT, None)})
        assert (await db.execute(select(CatalogImage))).first() is None

    async def test_resolve_null_cover_uses_mirrored_box_front(self, db: AsyncSession) -> None:
        await _mirror(db, BOX)
        got = await CoverResolver(db).resolve({"k": (None, [{"url": BOX, "type": "box_front"}])})
        assert got["k"].url == local_url_for(url_hash(BOX))


class _Obj:
    def __init__(self, **kw: object) -> None:
        self.__dict__.update(kw)


class TestItemOrigin:
    def test_origin_from_plain_objects_reads_category_path(self) -> None:
        main = _Obj(name="Videojuegos")
        sub = _Obj(name="Nintendo 64", main_category=main)
        catalog = _Obj(id="c1", name="N64 games", platform="Nintendo 64", sub_category=sub)
        item = _Obj(catalog=catalog, region="NA", language="English", release_year=1998)
        origin = origin_from_catalog_item(item)
        assert origin is not None
        assert (origin.category, origin.sub_category, origin.platform) == (
            "Videojuegos", "Nintendo 64", "Nintendo 64",
        )
        assert (origin.region, origin.year, origin.catalog_name) == ("NA", 1998, "N64 games")

    def test_origin_from_none_returns_none(self) -> None:
        assert origin_from_catalog_item(None) is None

    def test_display_fields_prefer_resolved_cover(self) -> None:
        owner = _Obj(resolved_cover=ResolvedCover("/uploads/catalog/a/a.webp", OOT))
        out = catalog_display_fields(owner, _Obj(cover_image_url=OOT))
        assert out["catalog_cover_image_url"] == "/uploads/catalog/a/a.webp"
        assert out["catalog_cover_fallback_url"] == OOT

    def test_display_fields_without_resolution_use_raw_cover(self) -> None:
        out = catalog_display_fields(_Obj(), _Obj(cover_image_url=OOT))
        assert out["catalog_cover_image_url"] == OOT
        assert out["catalog_cover_fallback_url"] is None
