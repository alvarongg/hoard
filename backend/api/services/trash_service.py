"""Trash: soft delete, restore, empty and expiry purge for items."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.app_setting import AppSetting
from api.models.catalog import Catalog, CatalogItem
from api.models.collection import CollectionItem
from api.models.item_attachment import ItemAttachment
from api.models.wishlist import WishlistItem
from api.services.audit_service import AuditService
from api.services.item_attachment_service import remove_item_attachment_files
from core.config import get_settings
from core.exceptions import NotFoundError, ValidationError
from core.soft_delete import INCLUDE_DELETED

ENTITY_MODELS: dict[str, type] = {
    "collection_item": CollectionItem,
    "catalog_item": CatalogItem,
    "wishlist_item": WishlistItem,
}
RETENTION_SETTING_KEY = "trash.retention_days"
DEFAULT_RETENTION_DAYS = 30
MAX_RETENTION_DAYS = 3650


@dataclass
class TrashEntry:
    """One trashed row as shown in the trash page."""

    entity_type: str
    entity_id: str
    label: str
    deleted_at: datetime


def utcnow() -> datetime:
    """Naive UTC now (the schema stores naive timestamps)."""
    return datetime.now(UTC).replace(tzinfo=None)


class TrashService:
    """Moves items to the trash and manages what is in it."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db
        self._pending_file_removals: list[str] = []

    # ------------------------------------------------------------------
    # Moving to the trash
    # ------------------------------------------------------------------

    async def move_to_trash(self, entity_type: str, entity: object) -> None:
        """Mark ``entity`` as deleted (caller commits)."""
        if entity_type == "catalog_item":
            await self._guard_catalog_item(entity)  # type: ignore[arg-type]
            await self._bump_catalog_total(entity.catalog_id, -1)  # type: ignore[attr-defined]
        entity.deleted_at = utcnow()  # type: ignore[attr-defined]
        AuditService(self._db).record_event(
            entity_type, entity.id, "deleted", await self._label(entity_type, entity)  # type: ignore[attr-defined]
        )

    async def _guard_catalog_item(self, item: CatalogItem) -> None:
        in_use = (
            await self._db.execute(
                select(CollectionItem.id).where(CollectionItem.catalog_item_id == item.id).limit(1)
            )
        ).first()
        if in_use is not None:
            raise ValidationError(
                "El ítem del catálogo está en uso por una colección: quitalo de allí primero"
            )

    async def _bump_catalog_total(self, catalog_id: str, delta: int) -> None:
        catalog = await self._db.get(Catalog, catalog_id)
        if catalog is not None:
            catalog.total_items = max(0, (catalog.total_items or 0) + delta)

    # ------------------------------------------------------------------
    # Reads
    # ------------------------------------------------------------------

    async def _trashed(self, entity_type: str, entity_id: str) -> object:
        model = self._model(entity_type)
        row = (
            await self._db.execute(
                select(model)
                .where(model.id == entity_id, model.deleted_at.is_not(None))
                .execution_options(**{INCLUDE_DELETED: True})
            )
        ).scalar_one_or_none()
        if row is None:
            raise NotFoundError(f"'{entity_type}' '{entity_id}' is not in the trash")
        return row

    @staticmethod
    def _model(entity_type: str) -> type:
        model = ENTITY_MODELS.get(entity_type)
        if model is None:
            raise ValidationError(f"Unknown entity type '{entity_type}'")
        return model

    async def _label(self, entity_type: str, row: object) -> str:
        if entity_type == "catalog_item":
            return row.title  # type: ignore[attr-defined]
        if entity_type == "collection_item" and row.title_override:  # type: ignore[attr-defined]
            return row.title_override  # type: ignore[attr-defined]
        catalog_item = (
            await self._db.execute(
                select(CatalogItem)
                .where(CatalogItem.id == row.catalog_item_id)  # type: ignore[attr-defined]
                .execution_options(**{INCLUDE_DELETED: True})
            )
        ).scalar_one_or_none()
        return catalog_item.title if catalog_item else row.id  # type: ignore[attr-defined]

    async def list_entries(
        self, entity_type: str | None = None, skip: int = 0, limit: int = 100
    ) -> list[TrashEntry]:
        """Trashed rows of every type (or one), newest deletion first."""
        types = [entity_type] if entity_type else list(ENTITY_MODELS)
        entries: list[TrashEntry] = []
        for name in types:
            model = self._model(name)
            rows = (
                await self._db.execute(
                    select(model)
                    .where(model.deleted_at.is_not(None))
                    .order_by(model.deleted_at.desc())
                    .limit(skip + limit)
                    .execution_options(**{INCLUDE_DELETED: True})
                )
            ).scalars()
            for row in rows:
                entries.append(
                    TrashEntry(name, row.id, await self._label(name, row), row.deleted_at)
                )
        entries.sort(key=lambda e: e.deleted_at, reverse=True)
        return entries[skip : skip + limit]

    # ------------------------------------------------------------------
    # Restore / purge
    # ------------------------------------------------------------------

    async def restore(self, entity_type: str, entity_id: str) -> TrashEntry:
        """Bring a trashed row back.

        Raises:
            NotFoundError: If it is not in the trash.
            ValidationError: If the catalog item it depends on is still trashed.
        """
        row = await self._trashed(entity_type, entity_id)
        if entity_type != "catalog_item":
            parent = (
                await self._db.execute(
                    select(CatalogItem.deleted_at).where(
                        CatalogItem.id == row.catalog_item_id  # type: ignore[attr-defined]
                    ).execution_options(**{INCLUDE_DELETED: True})
                )
            ).first()
            if parent is not None and parent[0] is not None:
                raise ValidationError("Restaurá primero el ítem del catálogo")
        else:
            await self._bump_catalog_total(row.catalog_id, 1)  # type: ignore[attr-defined]
        label = await self._label(entity_type, row)
        row.deleted_at = None  # type: ignore[attr-defined]
        AuditService(self._db).record_event(entity_type, entity_id, "restored", label)
        await self._db.commit()
        return TrashEntry(entity_type, entity_id, label, utcnow())

    async def purge(self, entity_type: str, entity_id: str) -> None:
        """Delete one trashed row for good."""
        row = await self._trashed(entity_type, entity_id)
        AuditService(self._db).record_event(
            entity_type, entity_id, "purged", await self._label(entity_type, row)
        )
        await self._hard_delete(entity_type, row)
        await self._db.commit()
        self._remove_files()

    async def empty(self) -> int:
        """Delete everything in the trash for good; return how many rows."""
        count = 0
        for name in ENTITY_MODELS:
            count += await self._purge_where(name, None)
        await self._db.commit()
        self._remove_files()
        return count

    async def purge_expired(self) -> int:
        """Delete rows trashed longer than the retention period (0 = never)."""
        days = await self.get_retention_days()
        if days <= 0:
            return 0
        cutoff = utcnow() - timedelta(days=days)
        count = 0
        for name in ENTITY_MODELS:
            count += await self._purge_where(name, cutoff)
        await self._db.commit()
        self._remove_files()
        return count

    async def _purge_where(self, entity_type: str, cutoff: datetime | None) -> int:
        model = self._model(entity_type)
        query = select(model).where(model.deleted_at.is_not(None))
        if cutoff is not None:
            query = query.where(model.deleted_at < cutoff)
        rows = (
            await self._db.execute(query.execution_options(**{INCLUDE_DELETED: True}))
        ).scalars().all()
        for row in rows:
            await self._hard_delete(entity_type, row)
        return len(rows)

    async def _hard_delete(self, entity_type: str, row: object) -> None:
        """Delete a row for good; items also lose their attachment rows (files after commit)."""
        if entity_type == "collection_item":
            item_id = row.id  # type: ignore[attr-defined]
            await self._db.execute(
                delete(ItemAttachment).where(ItemAttachment.collection_item_id == item_id)
            )
            self._pending_file_removals.append(item_id)
        await self._db.delete(row)

    def _remove_files(self) -> None:
        """Remove attachment files of items purged in this call (after a successful commit)."""
        upload_dir = get_settings().UPLOAD_DIR
        for item_id in self._pending_file_removals:
            remove_item_attachment_files(upload_dir, item_id)
        self._pending_file_removals.clear()

    # ------------------------------------------------------------------
    # Retention setting
    # ------------------------------------------------------------------

    async def get_retention_days(self) -> int:
        """Days the trash is kept (0 = keep until emptied by hand)."""
        row = await self._db.get(AppSetting, RETENTION_SETTING_KEY)
        if row is None or not row.value:
            return DEFAULT_RETENTION_DAYS
        return int(row.value.get("days", DEFAULT_RETENTION_DAYS))

    async def set_retention_days(self, days: int) -> int:
        """Persist the retention period.

        Raises:
            ValidationError: If ``days`` is outside 0..MAX_RETENTION_DAYS.
        """
        if not 0 <= days <= MAX_RETENTION_DAYS:
            raise ValidationError(f"days must be between 0 and {MAX_RETENTION_DAYS}")
        row = await self._db.get(AppSetting, RETENTION_SETTING_KEY)
        if row is None:
            self._db.add(AppSetting(key=RETENTION_SETTING_KEY, value={"days": days}))
        else:
            row.value = {"days": days}
        await self._db.commit()
        return days
