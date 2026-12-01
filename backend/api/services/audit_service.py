"""Change history: who changed which field of which item, and when."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.audit_log import AuditLog
from core.audit_context import get_actor

#: Columns that change on every write or are derived: never audited.
IGNORED_COLUMNS = frozenset(
    {"updated_at", "created_at", "deleted_at", "search_vector", "parts_summary"}
)


def _jsonable(value: Any) -> Any:
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, (list, tuple)):
        return [_jsonable(v) for v in value]
    if isinstance(value, dict):
        return {k: _jsonable(v) for k, v in value.items()}
    return value


def snapshot(entity: object) -> dict[str, Any]:
    """Current value of every audited column of ``entity`` (JSON-safe)."""
    return {
        col.name: _jsonable(getattr(entity, col.key, None))
        for col in entity.__table__.columns  # type: ignore[attr-defined]
        if col.name not in IGNORED_COLUMNS
    }


def diff(before: dict[str, Any], after: dict[str, Any]) -> dict[str, tuple[Any, Any]]:
    """Fields whose value differs: ``{field: (old, new)}``."""
    return {
        key: (before.get(key), after.get(key))
        for key in after
        if before.get(key) != after.get(key)
    }


class AuditService:
    """Writes and reads the change history."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    def _row(
        self, entity_type: str, entity_id: str, label: str | None, action: str
    ) -> AuditLog:
        actor = get_actor()
        return AuditLog(
            entity_type=entity_type,
            entity_id=entity_id,
            entity_label=label,
            action=action,
            actor_id=actor.user_id if actor else None,
            actor_name=actor.username if actor else None,
        )

    def record_event(
        self, entity_type: str, entity_id: str, action: str, label: str | None = None
    ) -> None:
        """Queue a created / deleted / restored / purged event (caller commits)."""
        self._db.add(self._row(entity_type, entity_id, label, action))

    def record_changes(
        self,
        entity_type: str,
        entity_id: str,
        before: dict[str, Any],
        after: dict[str, Any],
        label: str | None = None,
    ) -> int:
        """Queue one ``updated`` row per changed field; return how many (caller commits)."""
        changes = diff(before, after)
        for field, (old, new) in changes.items():
            row = self._row(entity_type, entity_id, label, "updated")
            row.field, row.old_value, row.new_value = field, old, new
            self._db.add(row)
        return len(changes)

    async def list_entries(
        self,
        *,
        entity_type: str | None = None,
        entity_id: str | None = None,
        actor_name: str | None = None,
        skip: int = 0,
        limit: int = 100,
    ) -> list[AuditLog]:
        """History rows, newest first."""
        query = select(AuditLog)
        if entity_type:
            query = query.where(AuditLog.entity_type == entity_type)
        if entity_id:
            query = query.where(AuditLog.entity_id == entity_id)
        if actor_name:
            query = query.where(AuditLog.actor_name == actor_name)
        result = await self._db.execute(
            query.order_by(AuditLog.created_at.desc(), AuditLog.id).offset(skip).limit(limit)
        )
        return list(result.scalars())
