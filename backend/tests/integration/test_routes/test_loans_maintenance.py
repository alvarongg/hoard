"""Integration tests: loans, maintenance planner and notifications."""

from __future__ import annotations

from collections.abc import AsyncGenerator
from datetime import date, timedelta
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


async def _seed_item(title: str = "Zelda") -> str:
    async with _Session() as s:
        main = MainCategory(name=f"V{title}", slug=f"v-{title}")
        s.add(main)
        await s.flush()
        sub = SubCategory(main_category_id=main.id, name="NES", slug="nes")
        s.add(sub)
        await s.flush()
        catalog = Catalog(sub_category_id=sub.id, name="NES Games")
        collection = Collection(name="Mine", collection_type="mixed")
        s.add_all([catalog, collection])
        await s.flush()
        cat_item = CatalogItem(catalog_id=catalog.id, title=title)
        s.add(cat_item)
        await s.flush()
        item = CollectionItem(
            collection_id=collection.id, catalog_item_id=cat_item.id, condition="good"
        )
        s.add(item)
        await s.commit()
        return item.id


def _iso(days: int) -> str:
    return (date.today() + timedelta(days=days)).isoformat()


async def _lend(client: AsyncClient, item_id: str, **extra: Any) -> dict[str, Any]:
    resp = await client.post(
        f"/api/collection-items/{item_id}/loans", json={"borrower_name": "Ana", **extra}
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


class TestLoans:
    async def test_lend_item_returns_201_active_loan(self, client: AsyncClient) -> None:
        item_id = await _seed_item()
        loan = await _lend(client, item_id, expected_return=_iso(7))
        assert loan["status"] == "active"
        assert loan["loaned_at"] == _iso(0)
        assert loan["is_overdue"] is False

    async def test_lend_already_lent_item_returns_422(self, client: AsyncClient) -> None:
        item_id = await _seed_item()
        await _lend(client, item_id)
        resp = await client.post(
            f"/api/collection-items/{item_id}/loans", json={"borrower_name": "Bo"}
        )
        assert resp.status_code == 422

    async def test_lend_unknown_item_returns_404(self, client: AsyncClient) -> None:
        resp = await client.post(
            "/api/collection-items/00000000-0000-0000-0000-000000000009/loans",
            json={"borrower_name": "Ana"},
        )
        assert resp.status_code == 404

    async def test_expected_return_before_loan_date_is_rejected(
        self, client: AsyncClient
    ) -> None:
        item_id = await _seed_item()
        resp = await client.post(
            f"/api/collection-items/{item_id}/loans",
            json={"borrower_name": "Ana", "loaned_at": _iso(0), "expected_return": _iso(-3)},
        )
        assert resp.status_code == 422

    async def test_overdue_loan_is_flagged_and_listed_as_overdue(
        self, client: AsyncClient
    ) -> None:
        item_id = await _seed_item()
        await _lend(client, item_id, loaned_at=_iso(-20), expected_return=_iso(-5))
        listing = (await client.get("/api/loans?status=overdue")).json()
        assert len(listing) == 1
        assert listing[0]["is_overdue"] is True
        assert listing[0]["days_overdue"] == 5
        assert listing[0]["item_title"] == "Zelda"

    async def test_active_list_excludes_returned_and_return_flow(
        self, client: AsyncClient
    ) -> None:
        item_id = await _seed_item()
        loan = await _lend(client, item_id)
        done = await client.post(f"/api/loans/{loan['id']}/return")
        assert done.status_code == 200
        assert done.json()["status"] == "returned"
        assert done.json()["returned_at"] == _iso(0)
        assert (await client.get("/api/loans")).json() == []
        assert len((await client.get("/api/loans?status=returned")).json()) == 1
        again = await client.post(f"/api/loans/{loan['id']}/return")
        assert again.status_code == 422

    async def test_item_can_be_lent_again_after_return_and_history_lists_both(
        self, client: AsyncClient
    ) -> None:
        item_id = await _seed_item()
        first = await _lend(client, item_id)
        await client.post(f"/api/loans/{first['id']}/return")
        await _lend(client, item_id, borrower_name="Cleo")
        history = (await client.get(f"/api/collection-items/{item_id}/loans")).json()
        assert len(history) == 2
        assert {h["status"] for h in history} == {"active", "returned"}

    async def test_update_and_delete_loan(self, client: AsyncClient) -> None:
        item_id = await _seed_item()
        loan = await _lend(client, item_id)
        upd = await client.put(f"/api/loans/{loan['id']}", json={"expected_return": _iso(10)})
        assert upd.status_code == 200
        assert upd.json()["expected_return"] == _iso(10)
        assert (await client.delete(f"/api/loans/{loan['id']}")).status_code == 204
        assert (await client.delete(f"/api/loans/{loan['id']}")).status_code == 404

    async def test_invalid_status_filter_returns_422(self, client: AsyncClient) -> None:
        assert (await client.get("/api/loans?status=bogus")).status_code == 422

    async def test_lend_and_return_publish_events(self, client: AsyncClient) -> None:
        seen: list[str] = []
        events.subscribe("*", lambda e, p: seen.append(e))
        item_id = await _seed_item()
        loan = await _lend(client, item_id)
        await client.post(f"/api/loans/{loan['id']}/return")
        assert seen == [events.LOAN_CREATED, events.LOAN_RETURNED]


async def _schedule(client: AsyncClient, item_id: str, **extra: Any) -> dict[str, Any]:
    body = {"maintenance_type": "battery", "due_date": _iso(3), **extra}
    resp = await client.post(f"/api/collection-items/{item_id}/maintenance", json=body)
    assert resp.status_code == 201, resp.text
    return resp.json()


class TestMaintenancePlanner:
    async def test_create_with_interval_persists_interval(self, client: AsyncClient) -> None:
        item_id = await _seed_item()
        sched = await _schedule(client, item_id, interval_days=365)
        assert sched["interval_days"] == 365

    async def test_complete_recurring_creates_next_from_done_date(
        self, client: AsyncClient
    ) -> None:
        item_id = await _seed_item()
        sched = await _schedule(client, item_id, due_date=_iso(-2), interval_days=30)
        resp = await client.post(
            f"/api/maintenance/{sched['id']}/complete", json={"done_date": _iso(0)}
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["completed"]["is_done"] is True
        assert data["next"]["due_date"] == _iso(30)
        assert data["next"]["interval_days"] == 30
        assert data["next"]["is_done"] is False

    async def test_complete_one_off_has_no_next_and_cannot_repeat(
        self, client: AsyncClient
    ) -> None:
        item_id = await _seed_item()
        sched = await _schedule(client, item_id)
        resp = await client.post(f"/api/maintenance/{sched['id']}/complete")
        assert resp.json()["next"] is None
        again = await client.post(f"/api/maintenance/{sched['id']}/complete")
        assert again.status_code == 422

    async def test_complete_unknown_returns_404(self, client: AsyncClient) -> None:
        resp = await client.post("/api/maintenance/00000000-0000-0000-0000-000000000009/complete")
        assert resp.status_code == 404

    async def test_list_filters_by_state_and_calendar_range(self, client: AsyncClient) -> None:
        item_id = await _seed_item()
        await _schedule(client, item_id, due_date=_iso(-4), maintenance_type="clean")
        await _schedule(client, item_id, due_date=_iso(5))
        far = await _schedule(client, item_id, due_date=_iso(90))
        pending = (await client.get("/api/maintenance?state=pending")).json()
        assert len(pending) == 3
        overdue = (await client.get("/api/maintenance?state=overdue")).json()
        assert [e["maintenance_type"] for e in overdue] == ["clean"]
        assert overdue[0]["is_overdue"] is True
        assert overdue[0]["item_title"] == "Zelda"
        window = (
            await client.get(f"/api/maintenance?state=pending&start={_iso(0)}&end={_iso(30)}")
        ).json()
        assert len(window) == 1 and window[0]["days_until_due"] == 5
        await client.post(f"/api/maintenance/{far['id']}/complete")
        done = (await client.get("/api/maintenance?state=done")).json()
        assert [e["id"] for e in done] == [far["id"]]

    async def test_invalid_state_returns_422(self, client: AsyncClient) -> None:
        assert (await client.get("/api/maintenance?state=nope")).status_code == 422

    async def test_interval_must_be_positive(self, client: AsyncClient) -> None:
        item_id = await _seed_item()
        resp = await client.post(
            f"/api/collection-items/{item_id}/maintenance",
            json={"maintenance_type": "x", "due_date": _iso(1), "interval_days": 0},
        )
        assert resp.status_code == 422

    async def test_events_published_on_create_and_complete(self, client: AsyncClient) -> None:
        seen: list[str] = []
        events.subscribe("*", lambda e, p: seen.append(e))
        item_id = await _seed_item()
        sched = await _schedule(client, item_id)
        await client.post(f"/api/maintenance/{sched['id']}/complete")
        assert seen == [events.MAINTENANCE_CREATED, events.MAINTENANCE_COMPLETED]


class TestNotifications:
    async def test_empty_when_nothing_pending(self, client: AsyncClient) -> None:
        data = (await client.get("/api/notifications")).json()
        assert data == {"items": [], "count": 0, "critical_count": 0}

    async def test_collects_overdue_loans_and_upcoming_maintenance_by_urgency(
        self, client: AsyncClient
    ) -> None:
        a = await _seed_item("A")
        b = await _seed_item("B")
        c = await _seed_item("C")
        await _lend(client, a, loaned_at=_iso(-10), expected_return=_iso(-2))
        await _lend(client, b, expected_return=_iso(2))
        await _schedule(client, c, due_date=_iso(6))
        await _schedule(client, c, due_date=_iso(-1), maintenance_type="clean")
        await _schedule(client, c, due_date=_iso(200), maintenance_type="far")
        data = (await client.get("/api/notifications")).json()
        kinds = [n["kind"] for n in data["items"]]
        assert sorted(kinds) == sorted(
            ["loan_overdue", "maintenance_overdue", "loan_due_soon", "maintenance_due_soon"]
        )
        assert data["critical_count"] == 2
        assert data["count"] == 4
        assert data["items"][-1]["kind"] == "maintenance_due_soon"
        assert all(n["severity"] != "critical" for n in data["items"][2:])

    async def test_returned_loan_stops_notifying(self, client: AsyncClient) -> None:
        item_id = await _seed_item()
        loan = await _lend(client, item_id, loaned_at=_iso(-10), expected_return=_iso(-2))
        await client.post(f"/api/loans/{loan['id']}/return")
        assert (await client.get("/api/notifications")).json()["count"] == 0

    async def test_window_parameters_are_honoured(self, client: AsyncClient) -> None:
        item_id = await _seed_item()
        await _schedule(client, item_id, due_date=_iso(20))
        assert (await client.get("/api/notifications")).json()["count"] == 0
        wide = (await client.get("/api/notifications?maintenance_days_ahead=30")).json()
        assert wide["count"] == 1
