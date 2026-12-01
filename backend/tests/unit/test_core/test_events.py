"""Tests for the in-process event bus."""

from __future__ import annotations

from typing import Any

from core.events import EventBus


class TestEventBus:
    async def test_publish_calls_subscribed_sync_and_async_handlers(self) -> None:
        bus = EventBus()
        seen: list[tuple[str, dict[str, Any]]] = []

        async def async_handler(event: str, payload: dict[str, Any]) -> None:
            seen.append((event, payload))

        bus.subscribe("loan.created", lambda e, p: seen.append((e, p)))
        bus.subscribe("loan.created", async_handler)
        await bus.publish("loan.created", {"id": "1"})
        assert seen == [("loan.created", {"id": "1"})] * 2

    async def test_wildcard_receives_every_event(self) -> None:
        bus = EventBus()
        names: list[str] = []
        bus.subscribe("*", lambda e, p: names.append(e))
        await bus.publish("a")
        await bus.publish("b")
        assert names == ["a", "b"]

    async def test_failing_handler_does_not_break_publish_or_others(self) -> None:
        bus = EventBus()
        ok: list[str] = []

        def boom(event: str, payload: dict[str, Any]) -> None:
            raise RuntimeError("x")

        bus.subscribe("e", boom)
        bus.subscribe("e", lambda e, p: ok.append(e))
        await bus.publish("e")
        assert ok == ["e"]

    async def test_unsubscribe_stops_delivery(self) -> None:
        bus = EventBus()
        calls: list[str] = []
        off = bus.subscribe("e", lambda e, p: calls.append(e))
        off()
        await bus.publish("e")
        assert calls == []
