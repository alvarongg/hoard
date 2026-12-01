"""Streams #34-#36: accent/typo-tolerant search, collection gaps and the virtual shelf."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.dependencies import get_db
from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import (
    Collection,
    CollectionCatalog,
    CollectionItem,
    CollectionItemMembership,
)
from api.models.image import ItemImage
from api.models.price_history import CatalogPriceHistory
from api.models.wishlist import WishlistItem
from api.services.catalog_search_service import invalidate_cache
from core.search_setup import ensure_search_support
from main import app

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)


def _id() -> str:
    return str(uuid4())


async def _override_db() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as s:
        yield s


class Ids:
    collection: str
    other_collection: str
    nes: str
    gb: str
    items: dict[str, str]


@pytest.fixture()
async def ids() -> AsyncGenerator[Ids, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    invalidate_cache()
    out = Ids()
    out.items = {}
    async with _Session() as db:
        mc = MainCategory(id=_id(), name="Games", slug="games")
        sub = SubCategory(id=_id(), main_category_id=mc.id, name="Consoles", slug="consoles")
        db.add_all([mc, sub])
        await db.flush()
        nes = Catalog(id=_id(), sub_category_id=sub.id, name="NES", kind="game", platform="NES")
        gb = Catalog(id=_id(), sub_category_id=sub.id, name="Game Boy", kind="game", platform="GB")
        db.add_all([nes, gb])
        await db.flush()
        specs = [
            ("zelda", nes.id, "The Legend of Zelda", 1986, "https://x.test/z.png"),
            ("mario", nes.id, "Super Mario Bros", 1985, None),
            ("metroid", nes.id, "Metroid", 1986, None),
            ("pokemon", gb.id, "Pokémon Red", 1998, None),
            ("tetris", gb.id, "Tetris", 1989, "https://x.test/t.png"),
        ]
        for key, cat_id, title, year, cover in specs:
            item = CatalogItem(
                id=_id(), catalog_id=cat_id, title=title, release_year=year, cover_image_url=cover
            )
            db.add(item)
            out.items[key] = item.id
        mine = Collection(id=_id(), name="NES", collection_type="mixed")
        other = Collection(id=_id(), name="Otra", collection_type="mixed")
        db.add_all([mine, other])
        await db.flush()
        db.add(CollectionCatalog(collection_id=mine.id, catalog_id=nes.id, is_primary=True))
        copy = CollectionItem(
            id=_id(), collection_id=mine.id, catalog_item_id=out.items["zelda"],
            condition="good", storage_location="Estante A",
        )
        db.add(copy)
        await db.flush()
        db.add(CollectionItemMembership(collection_id=mine.id, collection_item_id=copy.id))
        db.add(ItemImage(id=_id(), collection_item_id=copy.id, file_path="p/z.jpg",
                         file_name="z.jpg", is_primary=True))
        for key, price in (("mario", "12.50"), ("metroid", "30")):
            db.add(CatalogPriceHistory(
                id=_id(), catalog_item_id=out.items[key], condition="loose",
                is_complete=False, price=Decimal(price), currency="USD",
                source="pricecharting", price_date=date(2026, 11, 1),
            ))
        await db.commit()
        out.collection, out.other_collection, out.nes, out.gb = mine.id, other.id, nes.id, gb.id
    app.dependency_overrides[get_db] = _override_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        out.client = client  # type: ignore[attr-defined]
        yield out
    app.dependency_overrides.pop(get_db, None)
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


async def _search(ids: Ids, **params) -> dict:
    r = await ids.client.get("/api/catalog-search/items", params=params)  # type: ignore[attr-defined]
    assert r.status_code == 200, r.text
    return r.json()


def _titles(data: dict) -> list[str]:
    return [i["title"] for i in data["items"]]


class TestCatalogSearch:
    async def test_search_ignores_accents_and_case(self, ids: Ids) -> None:
        assert _titles(await _search(ids, q="POKEMON red")) == ["Pokémon Red"]

    async def test_search_tolerates_typos_and_reports_suggestion(self, ids: Ids) -> None:
        data = await _search(ids, q="zelad")
        assert _titles(data) == ["The Legend of Zelda"]
        assert data["fuzzy"] is True
        assert data["did_you_mean"] == "The Legend of Zelda"

    async def test_exact_match_is_not_marked_fuzzy(self, ids: Ids) -> None:
        data = await _search(ids, q="tetris")
        assert data["fuzzy"] is False and data["did_you_mean"] is None

    async def test_relevance_puts_prefix_matches_first(self, ids: Ids) -> None:
        data = await _search(ids, q="mario")
        assert _titles(data) == ["Super Mario Bros"]
        data = await _search(ids, q="e", sort="relevance")
        assert data["total"] >= 3

    async def test_highlight_ranges_follow_original_text(self, ids: Ids) -> None:
        data = await _search(ids, q="pokemon")
        assert data["items"][0]["highlight"]["title"] == [[0, 7]]

    async def test_filter_has_photo(self, ids: Ids) -> None:
        with_photo = await _search(ids, has_photo="true")
        without = await _search(ids, has_photo="false")
        assert sorted(_titles(with_photo)) == ["Tetris", "The Legend of Zelda"]
        assert with_photo["total"] + without["total"] == 5

    async def test_filter_price_range_uses_latest_usd_price(self, ids: Ids) -> None:
        data = await _search(ids, price_min=20, price_max=40)
        assert _titles(data) == ["Metroid"]

    async def test_filters_combine_with_text_and_collection(self, ids: Ids) -> None:
        data = await _search(ids, q="o", collection_id=ids.collection, has_photo="false")
        assert _titles(data) == ["Metroid", "Super Mario Bros"]

    async def test_suggest_returns_prefix_titles(self, ids: Ids) -> None:
        r = await ids.client.get("/api/catalog-search/suggest", params={"q": "sup"})  # type: ignore[attr-defined]
        assert [s["title"] for s in r.json()] == ["Super Mario Bros"]

    async def test_suggest_empty_query_returns_nothing(self, ids: Ids) -> None:
        r = await ids.client.get("/api/catalog-search/suggest", params={"q": "  "})  # type: ignore[attr-defined]
        assert r.json() == []

    async def test_backfill_fills_missing_search_text(self, ids: Ids) -> None:
        async with _engine.begin() as conn:
            await conn.execute(text("UPDATE catalog_items SET search_text = NULL"))
            await conn.run_sync(ensure_search_support)
        assert _titles(await _search(ids, q="pokemon")) == ["Pokémon Red"]

    async def test_renaming_item_refreshes_search_text(self, ids: Ids) -> None:
        async with _Session() as db:
            item = await db.get(CatalogItem, ids.items["metroid"])
            item.title = "Kirby Éxito"
            await db.commit()
        invalidate_cache()
        assert _titles(await _search(ids, q="exito")) == ["Kirby Éxito"]


class TestMyItemsSearch:
    async def test_my_items_search_is_accent_insensitive_with_highlight(self, ids: Ids) -> None:
        r = await ids.client.get("/api/my-items/search", params={"q": "legend zelda"})  # type: ignore[attr-defined]
        data = r.json()
        assert [i["title"] for i in data["items"]] == ["The Legend of Zelda"]
        assert data["items"][0]["highlight"]["title"]

    async def test_my_items_search_tolerates_typos(self, ids: Ids) -> None:
        r = await ids.client.get("/api/my-items/search", params={"q": "zelad"})  # type: ignore[attr-defined]
        data = r.json()
        assert data["fuzzy"] is True and data["total"] == 1


class TestGaps:
    async def test_overview_reports_completeness_and_cost(self, ids: Ids) -> None:
        r = await ids.client.get(f"/api/collections/{ids.collection}/gaps")  # type: ignore[attr-defined]
        assert r.status_code == 200
        data = r.json()
        nes = data["catalogs"][0]
        assert (nes["total"], nes["owned"], nes["missing"]) == (3, 1, 2)
        assert nes["percent"] == 33.3
        assert nes["estimated_cost_usd"] == 42.5 and nes["priced_missing"] == 2
        assert data["totals"]["missing"] == 2

    async def test_missing_items_sort_by_price_and_flag_wishlist(self, ids: Ids) -> None:
        async with _Session() as db:
            db.add(WishlistItem(
                id=_id(), collection_id=ids.collection, catalog_item_id=ids.items["metroid"],
                priority=5,
            ))
            await db.commit()
        r = await ids.client.get(  # type: ignore[attr-defined]
            f"/api/collections/{ids.collection}/gaps/catalogs/{ids.nes}/missing",
            params={"sort": "price_desc"},
        )
        data = r.json()
        assert [i["title"] for i in data["items"]] == ["Metroid", "Super Mario Bros"]
        assert data["items"][0]["in_wishlist"] and data["items"][0]["priority"] == 5
        assert not data["items"][1]["in_wishlist"]
        assert data["estimated_cost_usd"] == 42.5

    async def test_missing_sorted_by_priority_lists_wished_first(self, ids: Ids) -> None:
        async with _Session() as db:
            db.add(WishlistItem(
                id=_id(), collection_id=ids.collection, catalog_item_id=ids.items["mario"],
                priority=4,
            ))
            await db.commit()
        r = await ids.client.get(  # type: ignore[attr-defined]
            f"/api/collections/{ids.collection}/gaps/catalogs/{ids.nes}/missing",
            params={"sort": "priority"},
        )
        assert r.json()["items"][0]["title"] == "Super Mario Bros"

    async def test_missing_search_filters_by_text(self, ids: Ids) -> None:
        r = await ids.client.get(  # type: ignore[attr-defined]
            f"/api/collections/{ids.collection}/gaps/catalogs/{ids.nes}/missing",
            params={"q": "METROID"},
        )
        assert [i["title"] for i in r.json()["items"]] == ["Metroid"]

    async def test_catalog_outside_collection_returns_empty(self, ids: Ids) -> None:
        r = await ids.client.get(  # type: ignore[attr-defined]
            f"/api/collections/{ids.collection}/gaps/catalogs/{ids.gb}/missing"
        )
        assert r.json()["total"] == 0

    async def test_unknown_collection_returns_404(self, ids: Ids) -> None:
        r = await ids.client.get(f"/api/collections/{_id()}/gaps")  # type: ignore[attr-defined]
        assert r.status_code == 404

    async def test_collection_without_catalogs_has_empty_overview(self, ids: Ids) -> None:
        async with _Session() as db:
            col = await db.get(Collection, ids.other_collection)
            assert col is not None
            col.restricted_to_sub_category_id = None
            await db.commit()
        r = await ids.client.get(f"/api/collections/{ids.other_collection}/gaps")  # type: ignore[attr-defined]
        assert r.json()["catalogs"] == [] and r.json()["totals"]["percent"] == 100.0


class TestShelf:
    async def test_shelf_lists_owned_copies_with_photo(self, ids: Ids) -> None:
        r = await ids.client.get(f"/api/collections/{ids.collection}/shelf")  # type: ignore[attr-defined]
        data = r.json()
        assert data["total"] == 1
        assert data["items"][0]["title"] == "The Legend of Zelda"
        assert data["items"][0]["photo_path"] == "p/z.jpg"

    async def test_shelf_groups_by_location(self, ids: Ids) -> None:
        r = await ids.client.get(  # type: ignore[attr-defined]
            f"/api/collections/{ids.collection}/shelf", params={"group_by": "location"}
        )
        data = r.json()
        assert data["groups"] == [{"label": "Estante A", "count": 1}]
        assert data["items"][0]["group"] == "Estante A"

    async def test_shelf_pagination_and_search(self, ids: Ids) -> None:
        r = await ids.client.get(  # type: ignore[attr-defined]
            f"/api/collections/{ids.collection}/shelf", params={"q": "nothing-here", "limit": 5}
        )
        assert r.json()["total"] == 0 and r.json()["items"] == []

    async def test_shelf_ignores_invalid_group_and_sort(self, ids: Ids) -> None:
        r = await ids.client.get(  # type: ignore[attr-defined]
            f"/api/collections/{ids.collection}/shelf", params={"group_by": "x", "sort": "y"}
        )
        assert r.json()["group_by"] == "none" and r.json()["sort"] == "title"
