"""Helpers for reading ORM relationships without triggering lazy loads."""

from __future__ import annotations

from typing import Any

from sqlalchemy import inspect
from sqlalchemy.orm.base import NO_VALUE


def loaded_attr(obj: Any, name: str) -> Any:
    """Return ``obj.<name>`` only when it is already loaded, else ``None``."""
    try:
        value = inspect(obj).attrs[name].loaded_value
    except Exception:  # not a mapped instance
        return getattr(obj, name, None)
    return None if value is NO_VALUE else value
