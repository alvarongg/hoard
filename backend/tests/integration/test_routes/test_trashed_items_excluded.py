"""Wave-2 integration: items in the trash must vanish from every report and list.

Covers the global soft-delete filter against loans, notifications, locations,
shelf, gaps, ROI and the "my items" search.
"""

from __future__ import annotations

from collections.abc import AsyncGenerator
from datetime import date, timedelta
from decimal import Decimal
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from api.dependencies import get_db
from api.models.base import Base
from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection, CollectionItem
from core import events
from main import app

_engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
_Session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)


async def _override_get_db() -> AsyncGenerator[AsyncSession, None]:
    async with _Session() as session:
        yield session


@pytest.fixture(autouse=True)
async def _setup_db() -> AsyncGenerator[None, None]:
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    events.event_bus.clear()


@pytest.fixture()
async def client() -> AsyncGenerator[AsyncClient, None]:
    app.dependency_overrides[get_db] = _override_get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


async def _seed() -> dict[str, str]:
    async with _Session() as s:
        main = MainCategory(name="Games", slug="games")
        s.add(main)
        await s.flush()
        sub = SubCategory(main_category_id=main.id, name="NES", slug="nes")
        s.add(sub)
        await s.flush()
        catalog = Catalog(sub_category_id=sub.id, name="NES Games")
        collection = Collection(name="Mine", collection_type="mixed")
        s.add_all([catalog, collection])
        await s.flush()
        cat_item = CatalogItem(catalog_id=catalog.id, title="Trashable Quest")
        s.add(cat_item)
        await s.flush()
        item = CollectionItem(
            collection_id=collection.id,
            catalog_item_id=cat_item.id,
            condition="good",
            purchase_price=Decimal("50"),
            purchase_currency="USD",
            purchase_date=date.today() - timedelta(days=30),
        )
        s.add(item)
        await s.commit()
        return {"item": item.id, "collection": collection.id}


async def _prepare(client: AsyncClient) -> dict[str, str]:
    ids = await _seed()
    overdue = (date.today() - timedelta(days=3)).isoformat()
    lend = await client.post(
        f"/api/collection-items/{ids['item']}/loans",
        json={"borrower_name": "Ana", "expected_return": overdue},
    )
    assert lend.status_code == 201, lend.text
    sched = await client.post(
        f"/api/collection-items/{ids['item']}/maintenance",
        json={"maintenance_type": "Trashable battery", "due_date": overdue},
    )
    assert sched.status_code == 201, sched.text
    loc = await client.post("/api/locations", json={"name": "Shelf A"})
    assert loc.status_code == 201, loc.text
    ids["location"] = loc.json()["id"]
    moved = await client.post(
        "/api/locations/move-items",
        json={"item_ids": [ids["item"]], "location_id": ids["location"]},
    )
    assert moved.status_code == 200, moved.text
    return ids


def _requests(ids: dict[str, str]) -> dict[str, str]:
    return {
        "loans": "/api/loans?status=active",
        "maintenance": "/api/maintenance?state=pending",
        "notifications": "/api/notifications",
        "location_items": f"/api/locations/{ids['location']}/items",
        "shelf": f"/api/collections/{ids['collection']}/shelf",
        "my_items": "/api/my-items/search?q=Trashable",
        "roi": f"/api/reports/roi?collection_id={ids['collection']}",
    }


async def _get(client: AsyncClient, url: str) -> Any:
    resp = await client.get(url)
    assert resp.status_code == 200, (url, resp.text)
    return resp.text


async def test_trashed_item_disappears_from_lists_and_reports(client: AsyncClient) -> None:
    ids = await _prepare(client)
    urls = _requests(ids)
    for name, url in urls.items():
        before = await _get(client, url)
        assert ids["item"] in before or "Trashable" in before, f"{name} should list the item"

    assert (await client.delete(f"/api/items/{ids['item']}")).status_code == 204

    for name, url in urls.items():
        after = await _get(client, url)
        assert ids["item"] not in after, f"{name} still lists a trashed item"
        assert "Trashable" not in after, f"{name} still shows a trashed item title"


async def test_live_item_is_counted_in_location_tree(client: AsyncClient) -> None:
    await _prepare(client)
    tree = (await client.get("/api/locations")).json()
    assert tree[0]["item_count"] == 1


async def test_trashed_item_not_counted_in_location_tree_or_gaps(client: AsyncClient) -> None:
    ids = await _prepare(client)
    assert (await client.delete(f"/api/items/{ids['item']}")).status_code == 204
    tree = (await client.get("/api/locations")).json()
    assert tree[0]["item_count"] == 0
    assert tree[0]["total_item_count"] == 0
    gaps = await client.get(f"/api/collections/{ids['collection']}/gaps")
    assert gaps.status_code == 200
    assert ids["item"] not in gaps.text
