"""R2: collection search and home dashboard, with deterministic fixtures."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from api.dependencies import get_db
from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection, CollectionItem, CollectionItemMembership
from api.models.fx import FxRate
from api.models.image import ItemImage
from api.models.price_history import CatalogPriceHistory
from api.models.price_watch import PriceObservation, PriceWatch
from api.models.wishlist import WishlistItem
from core.database import get_async_session
from main import app

_engine = create_async_engine(
    "sqlite+aiosqlite:///:memory:", poolclass=StaticPool, connect_args={"check_same_thread": False}
)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)

TODAY = date.today()
NOW = datetime.now(UTC).replace(tzinfo=None)


async def _override_db() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as s:
        yield s


def _id() -> str:
    return str(uuid4())


class Seed:
    """Ids of the seeded rows."""


@pytest.fixture()
async def seed() -> AsyncGenerator[Seed, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    s = Seed()
    async with _Session() as db:
        mc = MainCategory(id=_id(), name="Games", slug="games")
        sub = SubCategory(id=_id(), main_category_id=mc.id, name="GB", slug="gb")
        db.add_all([mc, sub])
        await db.flush()
        cat = Catalog(id=_id(), sub_category_id=sub.id, name="Game Boy", kind="game", platform="GB")
        cat2 = Catalog(id=_id(), sub_category_id=sub.id, name="NES", kind="game", platform="NES")
        db.add_all([cat, cat2])
        await db.flush()
        tetris = CatalogItem(
            id=_id(), catalog_id=cat.id, title="Tetris", region="NTSC-U", release_year=1989
        )
        mario = CatalogItem(
            id=_id(), catalog_id=cat2.id, title="Super Mario Bros", region="PAL", release_year=1985
        )
        zelda = CatalogItem(
            id=_id(), catalog_id=cat2.id, title="Zelda", region="NTSC-U", release_year=1987,
            custom_fields={"unverified": True, "edited_fields": ["title"]},
        )
        wish_only = CatalogItem(id=_id(), catalog_id=cat.id, title="Metroid II", release_year=1991)
        mario_other = CatalogItem(
            id=_id(), catalog_id=cat2.id, title="Super Mario Bros", region="NTSC-U", release_year=1985
        )
        db.add_all([tetris, mario, zelda, wish_only, mario_other])
        c1 = Collection(id=_id(), name="Game Boy", collection_type="mixed", goal_items_count=4)
        c2 = Collection(id=_id(), name="NES", collection_type="mixed")
        db.add_all([c1, c2])
        await db.flush()
        a = CollectionItem(
            id=_id(), collection_id=c1.id, catalog_item_id=tetris.id, condition="good",
            parts_summary={"code": "cib", "held": [], "missing": []},
            purchase_price=Decimal("50"), purchase_currency="USD",
            acquisition_date=TODAY - timedelta(days=60), acquisition_source="Mercado Libre",
            notes="con caja", to_improve=True, tags=["retro"],
        )
        b = CollectionItem(
            id=_id(), collection_id=c2.id, catalog_item_id=mario.id, condition="mint",
            parts_summary={"code": "loose", "held": [], "missing": []},
            purchase_price=Decimal("20000"), purchase_currency="ARS",
            acquisition_date=TODAY - timedelta(days=10), authenticity="repro",
        )
        z = CollectionItem(
            id=_id(), collection_id=c2.id, catalog_item_id=zelda.id, condition="poor",
            acquisition_date=TODAY - timedelta(days=5),
        )
        db.add_all([a, b, z])
        await db.flush()
        for item in (a, b, z):
            db.add(CollectionItemMembership(collection_id=item.collection_id, collection_item_id=item.id))
        db.add(CollectionItemMembership(collection_id=c2.id, collection_item_id=a.id))
        db.add(ItemImage(id=_id(), collection_item_id=a.id, file_path="x/a.jpg", file_name="a.jpg",
                         is_primary=True))
        # FX: 1 USD = 1000 ARS the whole time.
        for n in range(0, 101):
            db.add(FxRate(rate_date=TODAY - timedelta(days=n), rate_type="blue", buy=1000, sell=1000))
        # PriceCharting history of the CIB copy: 60 -> 90 over 30 days.
        for days, price in ((40, 60), (0, 90)):
            db.add(CatalogPriceHistory(
                id=_id(), catalog_item_id=tetris.id, condition="cib", is_complete=True,
                price=Decimal(price), currency="USD", source="PriceCharting",
                price_date=TODAY - timedelta(days=days),
            ))
        # Wishlist: Metroid with a shop watch under target, Mario (other edition) with none.
        w1 = WishlistItem(id=_id(), collection_id=c1.id, catalog_item_id=wish_only.id,
                          max_price=Decimal("85"), currency="USD")
        w2 = WishlistItem(id=_id(), collection_id=c1.id, catalog_item_id=mario_other.id,
                          max_price=Decimal("30"), currency="USD")
        db.add_all([w1, w2])
        await db.flush()
        shop = PriceWatch(id=_id(), wishlist_item_id=w1.id, url="https://shop.test/metroid",
                          domain="shop.test", selectors={}, interval_minutes=360,
                          last_checked_at=NOW - timedelta(hours=1), last_status="ok")
        failing = PriceWatch(id=_id(), wishlist_item_id=w2.id, url="https://other.test/mario",
                             domain="other.test", selectors={}, interval_minutes=60,
                             last_checked_at=NOW - timedelta(hours=2), last_status="error",
                             last_error="Hay que iniciar sesión")
        db.add_all([shop, failing])
        await db.flush()
        series = [(20, 100, True), (10, 90, False), (3, 85, True), (0, 80, True)]
        for days, usd, stock in series:
            db.add(PriceObservation(
                id=_id(), watch_id=shop.id, observed_at=NOW - timedelta(days=days, minutes=1),
                ok=True, price=Decimal(usd), currency="USD", price_usd=Decimal(usd),
                price_ars=Decimal(usd * 1000), in_stock=stock,
            ))
        for n in range(3):
            db.add(PriceObservation(
                id=_id(), watch_id=failing.id, observed_at=NOW - timedelta(hours=n + 1),
                ok=False, error="Hay que iniciar sesión",
            ))
        await db.commit()
        s.c1, s.c2 = c1.id, c2.id
        s.a, s.b, s.z = a.id, b.id, z.id
        s.shop, s.w1, s.w2 = shop.id, w1.id, w2.id
    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_async_session] = _override_db
    yield s
    app.dependency_overrides.clear()
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


@pytest.fixture()
async def client(seed: Seed) -> AsyncGenerator[AsyncClient, None]:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac


# ----------------------------------------------------------------------
# Search
# ----------------------------------------------------------------------


async def test_search_text_filters_and_facets(client: AsyncClient, seed: Seed) -> None:
    r = await client.get("/api/my-items/search")
    body = r.json()
    assert r.status_code == 200
    assert body["total"] == 3
    facets = {f: {x["value"]: x["count"] for x in v} for f, v in body["facets"].items()}
    assert facets["kind"] == {"game": 3}
    assert facets["platform"] == {"NES": 2, "GB": 1}
    assert facets["collection"][seed.c2] == 3  # Mario, Zelda + Tetris as member
    assert facets["collection"][seed.c1] == 1
    # Text search over notes, title and tags.
    for q in ("caja", "tetris", "retro"):
        assert (await client.get("/api/my-items/search", params={"q": q})).json()["total"] == 1
    assert (await client.get("/api/my-items/search", params={"q": "tetris nada"})).json()["total"] == 0


async def test_search_collection_membership_and_other_filters(client: AsyncClient, seed: Seed) -> None:
    # Tetris is also a member of the NES collection.
    body = (await client.get("/api/my-items/search", params={"collection": seed.c2})).json()
    assert body["total"] == 3
    body = (await client.get("/api/my-items/search", params={"collection": seed.c1})).json()
    assert [i["title"] for i in body["items"]] == ["Tetris"]
    checks = {
        "platform": ("NES", 2),
        "region": ("PAL", 1),
        "condition": ("poor", 1),
        "parts": ("cib", 1),
        "authenticity": ("repro", 1),
        "source": ("Mercado Libre", 1),
    }
    for key, (value, expected) in checks.items():
        got = (await client.get("/api/my-items/search", params={key: value})).json()["total"]
        assert got == expected, key
    assert (await client.get("/api/my-items/search", params={"year_min": 1988})).json()["total"] == 1
    assert (await client.get("/api/my-items/search", params={"year_max": 1985})).json()["total"] == 1
    assert (await client.get("/api/my-items/search", params={"to_improve": "true"})).json()["total"] == 1
    assert (await client.get("/api/my-items/search", params={"has_photos": "true"})).json()["total"] == 1
    assert (await client.get("/api/my-items/search", params={"has_photos": "false"})).json()["total"] == 2
    got = await client.get(
        "/api/my-items/search",
        params={"acquired_from": str(TODAY - timedelta(days=12)), "acquired_to": str(TODAY)},
    )
    assert got.json()["total"] == 2
    # Facet of a filtered field keeps its siblings selectable.
    body = (await client.get("/api/my-items/search", params={"platform": "GB"})).json()
    plat = {x["value"]: x["count"] for x in body["facets"]["platform"]}
    assert plat == {"NES": 2, "GB": 1}


async def test_search_values_sort_and_ranges(client: AsyncClient, seed: Seed) -> None:
    body = (await client.get("/api/my-items/search", params={"sort": "value"})).json()
    by_title = {i["title"]: i for i in body["items"]}
    # CIB price 90 wins over what was paid; ARS purchase converts at 1000 ARS/USD.
    assert by_title["Tetris"]["value_usd"] == 90 and by_title["Tetris"]["value_source"] == "pricecharting"
    assert by_title["Tetris"]["change_pct"] == pytest.approx(80.0)
    assert by_title["Super Mario Bros"]["paid_usd"] == pytest.approx(20.0)
    assert by_title["Super Mario Bros"]["value_source"] == "paid"
    assert body["items"][0]["title"] == "Tetris"
    assert by_title["Zelda"]["value_usd"] is None
    got = (await client.get("/api/my-items/search", params={"value_min": 50})).json()
    assert [i["title"] for i in got["items"]] == ["Tetris"]
    got = (await client.get("/api/my-items/search", params={"paid_max": 30})).json()
    assert [i["title"] for i in got["items"]] == ["Super Mario Bros"]


async def test_search_pagination_and_title_sort(client: AsyncClient, seed: Seed) -> None:
    p1 = (await client.get("/api/my-items/search", params={"sort": "title", "page_size": 2})).json()
    assert [i["title"] for i in p1["items"]] == ["Super Mario Bros", "Tetris"]
    assert p1["pages"] == 2
    p2 = (
        await client.get("/api/my-items/search", params={"sort": "title", "page_size": 2, "page": 2})
    ).json()
    assert [i["title"] for i in p2["items"]] == ["Zelda"]


# ----------------------------------------------------------------------
# Dashboard
# ----------------------------------------------------------------------


async def test_dashboard_has_every_widget(client: AsyncClient) -> None:
    r = await client.get("/api/dashboard")
    assert r.status_code == 200
    assert set(r.json()) >= {
        "summary", "wishlist", "scans", "movers", "alerts", "activity", "value_history", "quality",
    }


async def test_summary_values_and_goal(client: AsyncClient, seed: Seed) -> None:
    s = (await client.get("/api/dashboard/summary")).json()
    assert s["items_owned"] == 3
    # Tetris 50 + Mario 20000 ARS / 1000 = 20 USD; Zelda has no price.
    assert s["paid_usd"] == pytest.approx(70.0)
    assert s["paid_unknown"] == 1
    assert s["value_usd"] == pytest.approx(110.0)  # 90 (PriceCharting) + 20 (paid)
    assert s["value_ars"] == pytest.approx(110_000.0)
    assert s["gain_pct"] == pytest.approx((110 - 70) / 70 * 100)
    gb = next(c for c in s["collections"] if c["id"] == seed.c1)
    assert gb["completion_pct"] == pytest.approx(25.0)  # 1 of 4


async def test_wishlist_widget(client: AsyncClient, seed: Seed) -> None:
    w = (await client.get("/api/dashboard/wishlist")).json()
    assert w["count"] == 2
    assert w["budget_usd"] == pytest.approx(115.0)
    assert [r["id"] for r in w["under_target"]] == [seed.w1]
    assert w["under_target"][0]["shop"] == "shop.test"
    # Mario (NTSC-U) is wanted while another edition (PAL) is owned.
    assert [r["id"] for r in w["owned_other_edition"]] == [seed.w2]


async def test_movers_percentages_and_verdict(client: AsyncClient, seed: Seed) -> None:
    m = (await client.get("/api/dashboard/movers")).json()
    assert set(m) == {"7", "30", "90"}
    # Shop series 100 -> 90 -> 85 -> 80: 30d window starts at 100 => -20 % in USD and ARS.
    drop = m["30"]["wishlist"]["drops"][0]
    assert drop["id"] == seed.w1
    assert drop["pct_usd"] == pytest.approx(-20.0)
    assert drop["pct_ars"] == pytest.approx(-20.0)
    assert drop["verdict"] == "real_down"
    assert drop["spark"][0] == 100 and drop["spark"][-1] == 80
    # 7 days window: 85 -> 80 (-5.9 %), so it is a drop there too.
    assert m["7"]["wishlist"]["drops"][0]["pct_usd"] == pytest.approx(-5.882, abs=0.01)
    # Owned Tetris CIB 60 (40 days ago) -> 90 now: outside 30 d the baseline is the first point.
    rise90 = m["90"]["owned"]["rises"][0]
    assert rise90["title"] == "Tetris"
    assert rise90["pct_usd"] == pytest.approx(50.0)


async def test_alerts_and_dismissal(client: AsyncClient, seed: Seed) -> None:
    alerts = (await client.get("/api/dashboard/alerts")).json()["items"]
    kinds = {a["kind"] for a in alerts}
    assert {"under_target", "watch_failing", "new_low"} <= kinds
    assert "back_in_stock" not in kinds  # restock happened days ago but sequence ended in stock
    under = next(a for a in alerts if a["kind"] == "under_target")
    r = await client.post("/api/dashboard/alerts/dismiss", json={"key": under["key"]})
    assert r.status_code == 204
    after = (await client.get("/api/dashboard/alerts")).json()
    assert under["key"] not in {a["key"] for a in after["items"]}
    shown = (await client.get("/api/dashboard/alerts", params={"include_dismissed": "true"})).json()
    assert under["key"] in {a["key"] for a in shown["items"]}
    await client.post("/api/dashboard/alerts/restore")
    assert under["key"] in {a["key"] for a in (await client.get("/api/dashboard/alerts")).json()["items"]}


async def test_scans_errors_and_next_check(client: AsyncClient, seed: Seed) -> None:
    sc = (await client.get("/api/dashboard/scans")).json()
    assert sc["latest"][0]["shop"] in {"shop.test", "other.test"}
    stock = [x for x in sc["latest"] if x["watch_id"] == seed.shop and x["stock_change"]]
    assert stock, "the out-of-stock -> in-stock change must show"
    assert sc["errors"][0]["needs_attention"] is True
    assert sc["next_check"]["due_at"] is not None


async def test_activity_value_history_and_quality(client: AsyncClient, seed: Seed) -> None:
    act = (await client.get("/api/dashboard/activity")).json()
    assert {e["kind"] for e in act} >= {"added"}
    hist = (await client.get("/api/dashboard/value-history")).json()["points"]
    assert hist[-1]["date"] == TODAY.isoformat()
    assert hist[-1]["paid_usd"] == pytest.approx(70.0)
    assert hist[-1]["value_usd"] == pytest.approx(110.0)
    assert hist[-1]["value_ars"] == pytest.approx(110_000.0)
    assert hist[0]["paid_usd"] == pytest.approx(50.0)  # first day: only Tetris
    q = (await client.get("/api/dashboard/quality")).json()
    assert q["no_photo_count"] == 2
    assert q["unverified_count"] == 1  # admin sees the count
    assert q["unverified"][0]["title"] == "Zelda"
    assert q["edited_catalog_count"] == 1


async def test_quality_hides_unverified_from_non_admins(client: AsyncClient) -> None:
    from api.auth import get_current_user
    from api.models.user import User

    member = User(id=_id(), username="member", password_hash="x", role="user", is_active=True)
    app.dependency_overrides[get_current_user] = lambda: member
    q = (await client.get("/api/dashboard/quality")).json()
    assert q["unverified_count"] is None and q["unverified"] == []
    full = (await client.get("/api/dashboard")).json()
    assert full["quality"]["unverified_count"] is None
