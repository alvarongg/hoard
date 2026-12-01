"""Minimal in-process event bus.

Domain services publish named events (``loan.created``, ``maintenance.completed``...).
Other modules (for example a future outgoing-webhook dispatcher) register
handlers with :func:`subscribe`. Handlers never break the publisher: errors are
logged and swallowed. Nothing here talks to the network.
"""

from __future__ import annotations

import inspect
import logging
from collections import defaultdict
from collections.abc import Awaitable, Callable
from typing import Any

logger = logging.getLogger(__name__)

EventHandler = Callable[[str, dict[str, Any]], Awaitable[None] | None]

WILDCARD = "*"

LOAN_CREATED = "loan.created"
LOAN_RETURNED = "loan.returned"
MAINTENANCE_CREATED = "maintenance.created"
MAINTENANCE_COMPLETED = "maintenance.completed"


class EventBus:
    """Registry of handlers keyed by event name (``*`` receives everything)."""

    def __init__(self) -> None:
        self._handlers: dict[str, list[EventHandler]] = defaultdict(list)

    def subscribe(self, event: str, handler: EventHandler) -> Callable[[], None]:
        """Register ``handler`` for ``event``; returns an unsubscribe function."""
        self._handlers[event].append(handler)

        def unsubscribe() -> None:
            if handler in self._handlers.get(event, []):
                self._handlers[event].remove(handler)

        return unsubscribe

    async def publish(self, event: str, payload: dict[str, Any] | None = None) -> None:
        """Deliver an event to its handlers and to wildcard handlers."""
        data = dict(payload or {})
        for handler in [*self._handlers.get(event, []), *self._handlers.get(WILDCARD, [])]:
            try:
                result = handler(event, data)
                if inspect.isawaitable(result):
                    await result
            except Exception:  # a faulty subscriber must not break the request
                logger.warning("Event handler failed for %s", event, exc_info=True)

    def clear(self) -> None:
        self._handlers.clear()


event_bus = EventBus()


def subscribe(event: str, handler: EventHandler) -> Callable[[], None]:
    """Subscribe to the shared bus."""
    return event_bus.subscribe(event, handler)


async def publish(event: str, payload: dict[str, Any] | None = None) -> None:
    """Publish on the shared bus."""
    await event_bus.publish(event, payload)
