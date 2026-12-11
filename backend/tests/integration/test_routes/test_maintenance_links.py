"""Integration tests: external links of maintenance tasks over the REST API."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from tests.integration.test_routes.test_consumables_v2 import (  # noqa: F401
    _seed_item,
    _setup_db,
    client,
)

YT = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"


def _in(days: int) -> str:
    return (date.today() + timedelta(days=days)).isoformat()


async def _task(client: Any, **extra: Any) -> dict[str, Any]:
    item_id = await _seed_item()
    resp = await client.post(
        f"/api/collection-items/{item_id}/maintenance",
        json={"maintenance_type": "battery", "due_date": _in(3), **extra},
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


class TestMaintenanceLinksApi:
    async def test_add_link_detects_youtube_and_suggests_video(self, client) -> None:
        task = await _task(client)
        resp = await client.post(f"/api/maintenance/{task['id']}/links", json={"url": YT})
        assert resp.status_code == 201
        body = resp.json()
        assert (body["provider"], body["kind"], body["video_id"]) == (
            "youtube", "video", "dQw4w9WgXcQ")

    async def test_explicit_kind_overrides_suggestion(self, client) -> None:
        task = await _task(client)
        resp = await client.post(
            f"/api/maintenance/{task['id']}/links",
            json={"url": "https://www.amazon.com/dp/B0", "kind": "manual", "title": " Pila "},
        )
        assert (resp.json()["kind"], resp.json()["title"]) == ("manual", "Pila")

    async def test_invalid_url_is_rejected(self, client) -> None:
        task = await _task(client)
        resp = await client.post(
            f"/api/maintenance/{task['id']}/links", json={"url": "javascript:alert(1)"})
        assert resp.status_code in (400, 422)

    async def test_unknown_task_returns_404(self, client) -> None:
        resp = await client.post(
            "/api/maintenance/00000000-0000-0000-0000-000000000000/links", json={"url": YT})
        assert resp.status_code == 404

    async def test_links_are_in_task_list_and_planner(self, client) -> None:
        task = await _task(client, links=[{"url": YT}])
        assert task["links"][0]["provider"] == "youtube"
        planner = (await client.get("/api/maintenance?state=all")).json()
        assert planner[0]["links"][0]["url"] == YT
        listed = (await client.get(f"/api/maintenance/{task['id']}/links")).json()
        assert len(listed) == 1

    async def test_update_kind_and_title_then_delete(self, client) -> None:
        task = await _task(client, links=[{"url": "https://example.com/a"}])
        link_id = task["links"][0]["id"]
        resp = await client.put(
            f"/api/maintenance/links/{link_id}", json={"kind": "diagram", "title": "Esquema"})
        assert (resp.json()["kind"], resp.json()["title"]) == ("diagram", "Esquema")
        assert (await client.delete(f"/api/maintenance/links/{link_id}")).status_code == 204
        assert (await client.get(f"/api/maintenance/{task['id']}/links")).json() == []
        assert (await client.delete(f"/api/maintenance/links/{link_id}")).status_code == 404

    async def test_invalid_kind_is_rejected(self, client) -> None:
        task = await _task(client)
        resp = await client.post(
            f"/api/maintenance/{task['id']}/links", json={"url": YT, "kind": "bogus"})
        assert resp.status_code == 422

    async def test_link_limit_per_task(self, client) -> None:
        task = await _task(client)
        for i in range(30):
            ok = await client.post(
                f"/api/maintenance/{task['id']}/links", json={"url": f"https://e.com/{i}"})
            assert ok.status_code == 201
        over = await client.post(
            f"/api/maintenance/{task['id']}/links", json={"url": "https://e.com/x"})
        assert over.status_code in (400, 422)

    async def test_completing_recurring_task_copies_links_to_next(self, client) -> None:
        task = await _task(client, interval_days=30, links=[
            {"url": YT}, {"url": "https://www.ebay.com/itm/1", "title": "Pila"}])
        done = await client.post(f"/api/maintenance/{task['id']}/complete", json={})
        nxt = done.json()["next"]
        assert {(link["url"], link["kind"]) for link in nxt["links"]} == {
            (YT, "video"), ("https://www.ebay.com/itm/1", "purchase")}
        assert nxt["links"][0]["id"] not in {link["id"] for link in task["links"]}

    async def test_deleting_task_removes_links(self, client) -> None:
        task = await _task(client, links=[{"url": YT}])
        assert (await client.delete(f"/api/maintenance/{task['id']}")).status_code == 204
        assert (await client.get(f"/api/maintenance/{task['id']}/links")).status_code == 404
