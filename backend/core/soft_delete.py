"""Global soft-delete filter.

Collection items, catalog items and wishlist items are never removed right
away: they get ``deleted_at`` and go to the trash. This module hides trashed
rows from *every* ORM SELECT (lazy and eager relationship loads included), so
no service has to remember the filter. Trash code opts out per statement with
``execution_options(include_deleted=True)``.
"""

from __future__ import annotations

from sqlalchemy import event
from sqlalchemy.orm import ORMExecuteState, Session, with_loader_criteria

from api.models.catalog import CatalogItem
from api.models.collection import CollectionItem
from api.models.consumable import Consumable
from api.models.wishlist import WishlistItem

#: Execution option that disables the filter for one statement.
INCLUDE_DELETED = "include_deleted"

#: Models that support the trash.
SOFT_DELETE_MODELS: tuple[type, ...] = (CollectionItem, CatalogItem, WishlistItem, Consumable)


def _hide_deleted(state: ORMExecuteState) -> None:
    if not state.is_select or state.execution_options.get(INCLUDE_DELETED, False):
        return
    options = [
        with_loader_criteria(
            model,
            lambda cls: cls.deleted_at.is_(None),
            include_aliases=True,
        )
        for model in SOFT_DELETE_MODELS
    ]
    state.statement = state.statement.options(*options)


def register() -> None:
    """Attach the filter to every ``Session`` (idempotent)."""
    if not event.contains(Session, "do_orm_execute", _hide_deleted):
        event.listen(Session, "do_orm_execute", _hide_deleted)


register()
