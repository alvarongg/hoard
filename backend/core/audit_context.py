"""Who is making the current request (read by the audit hook in services)."""

from __future__ import annotations

from contextvars import ContextVar
from dataclasses import dataclass


@dataclass(frozen=True)
class Actor:
    """The authenticated user behind the current request."""

    user_id: str
    username: str


_current_actor: ContextVar[Actor | None] = ContextVar("current_actor", default=None)


def set_actor(actor: Actor | None) -> None:
    """Bind the actor to the current context."""
    _current_actor.set(actor)


def get_actor() -> Actor | None:
    """Return the actor of the current context, if any."""
    return _current_actor.get()
