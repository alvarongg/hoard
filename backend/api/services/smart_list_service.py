"""Smart lists (per-user saved filters) and the tag index."""

from __future__ import annotations

from collections import Counter
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.audit_log import SavedFilter
from api.models.collection import CollectionItem
from api.schemas.smart_list import SmartListCreate, SmartListFilter, SmartListUpdate
from api.services.collection_search_service import CollectionSearchService
from core.exceptions import DuplicateError, NotFoundError


class SmartListService:
    """CRUD and execution of the current user's smart lists."""

    def __init__(self, db: AsyncSession, user_id: str) -> None:
        self._db = db
        self._user_id = user_id

    async def list(self) -> list[SavedFilter]:
        """The user's smart lists, by name."""
        result = await self._db.execute(
            select(SavedFilter)
            .where(SavedFilter.user_id == self._user_id)
            .order_by(SavedFilter.name)
        )
        return list(result.scalars())

    async def get(self, list_id: str) -> SavedFilter:
        """One of the user's lists.

        Raises:
            NotFoundError: If it does not exist or belongs to someone else.
        """
        row = await self._db.get(SavedFilter, list_id)
        if row is None or row.user_id != self._user_id:
            raise NotFoundError(f"Smart list '{list_id}' not found")
        return row

    async def _ensure_unique(self, name: str, ignore_id: str | None = None) -> None:
        for row in await self.list():
            if row.id != ignore_id and row.name.lower() == name.lower():
                raise DuplicateError(f"A smart list named '{name}' already exists")

    async def create(self, data: SmartListCreate) -> SavedFilter:
        """Save a new list.

        Raises:
            DuplicateError: If the user already has a list with that name.
        """
        await self._ensure_unique(data.name)
        row = SavedFilter(
            user_id=self._user_id,
            name=data.name,
            description=data.description,
            definition=data.definition.model_dump(mode="json"),
        )
        self._db.add(row)
        await self._db.commit()
        await self._db.refresh(row)
        return row

    async def update(self, list_id: str, data: SmartListUpdate) -> SavedFilter:
        """Edit a list (name, description and/or filter)."""
        row = await self.get(list_id)
        changes = data.model_dump(exclude_unset=True)
        if "name" in changes and changes["name"]:
            await self._ensure_unique(changes["name"], ignore_id=row.id)
            row.name = changes["name"]
        if "description" in changes:
            row.description = changes["description"]
        if data.definition is not None:
            row.definition = data.definition.model_dump(mode="json")
        await self._db.commit()
        await self._db.refresh(row)
        return row

    async def delete(self, list_id: str) -> None:
        """Delete a list."""
        await self._db.delete(await self.get(list_id))
        await self._db.commit()

    async def run(self, list_id: str, page: int = 1, page_size: int = 24) -> dict[str, Any]:
        """Evaluate the list against the user's copies."""
        row = await self.get(list_id)
        params = SmartListFilter.model_validate(row.definition).to_params(page, page_size)
        return await CollectionSearchService(self._db).search(params)


async def tag_counts(db: AsyncSession) -> list[tuple[str, int]]:
    """Every tag used by an owned copy with its count (case-insensitive), most used first."""
    rows = await db.execute(
        select(CollectionItem.tags).where(CollectionItem.tags.is_not(None))
    )
    counts: Counter[str] = Counter()
    spelling: dict[str, str] = {}
    for (tags,) in rows.all():
        for tag in tags or []:
            key = str(tag).lower()
            spelling.setdefault(key, str(tag))
            counts[key] += 1
    return [(spelling[k], n) for k, n in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))]
