"""Automatic catalog / sub-category assignment when an item enters a collection.

Adding an item (or a wishlist entry) whose catalog is not yet part of the
collection links that catalog instead of rejecting the request. A
``single_category`` collection also gains the item's sub-category, as long as it
belongs to the same main category as the ones it already has.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import Catalog
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection, CollectionCatalog
from api.services.collection_sub_category_service import (
    CollectionSubCategoryService,
    allowed_sub_category_ids,
    normalize_ids,
)
from core.exceptions import ValidationError

OTHER_CATEGORY_MESSAGE = (
    "Este ítem es de otra categoría ({item_category}). Esta colección es de una "
    "sola categoría ({collection_category}). Cambiá el tipo de la colección a "
    "multi-categoría o elegí otro ítem."
)


class OtherCategoryError(ValidationError):
    """The item's category differs from the one of a single_category collection."""


@dataclass
class AutoAssignReport:
    """What was linked automatically to one collection."""

    collection_id: str
    collection_name: str
    catalogs: list[dict[str, str]] = field(default_factory=list)
    sub_categories: list[dict[str, str]] = field(default_factory=list)

    @property
    def is_empty(self) -> bool:
        return not self.catalogs and not self.sub_categories

    def to_dict(self) -> dict:
        """Shape of the ``auto_assigned`` entries of the API responses."""
        return {
            "collection_id": self.collection_id,
            "collection_name": self.collection_name,
            "catalog_ids": [c["id"] for c in self.catalogs],
            "sub_category_ids": [s["id"] for s in self.sub_categories],
            "catalogs": self.catalogs,
            "sub_categories": self.sub_categories,
        }


def reports_to_dicts(reports: list[AutoAssignReport]) -> list[dict]:
    """Serialisable entries, skipping reports where nothing changed."""
    return [r.to_dict() for r in reports if not r.is_empty]


class CollectionAutoAssignService:
    """Makes a collection accept the catalog of an item that is being added."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def ensure_catalog_accepted(
        self, collection: Collection, catalog: Catalog
    ) -> AutoAssignReport:
        """Link ``catalog`` (and its sub-category when needed) to ``collection``.

        Idempotent: nothing is added when the collection already accepts it.

        Raises:
            OtherCategoryError: Single-category collection and the item is of
                another main category.
        """
        report = AutoAssignReport(str(collection.id), collection.name)
        if collection.collection_type == "single_category":
            await self._ensure_sub_category(collection, catalog, report)
        await self._ensure_catalog_linked(collection, catalog, report)
        return report

    async def _ensure_sub_category(
        self, collection: Collection, catalog: Catalog, report: AutoAssignReport
    ) -> None:
        if str(catalog.sub_category_id) in allowed_sub_category_ids(collection):
            return
        current = normalize_ids(
            collection.sub_category_ids, collection.restricted_to_sub_category_id
        )
        new_sub = await self._db.get(SubCategory, catalog.sub_category_id)
        await self._require_same_category(current, new_sub)
        sync = await CollectionSubCategoryService(self._db).apply(
            collection, [*current, str(new_sub.id)]
        )
        report.sub_categories.append({"id": str(new_sub.id), "name": new_sub.name})
        await self._db.flush()
        await self._name_catalogs(sync.auto_assigned_catalog_ids, report)

    async def _require_same_category(
        self, current_ids: list[str], new_sub: SubCategory | None
    ) -> None:
        if new_sub is None:
            raise ValidationError("Sub-category of the catalog does not exist")
        if not current_ids:
            return
        existing = await self._db.get(SubCategory, current_ids[0])
        if existing is None or existing.main_category_id == new_sub.main_category_id:
            return
        item_main = await self._db.get(MainCategory, new_sub.main_category_id)
        own_main = await self._db.get(MainCategory, existing.main_category_id)
        raise OtherCategoryError(
            OTHER_CATEGORY_MESSAGE.format(
                item_category=item_main.name if item_main else "?",
                collection_category=own_main.name if own_main else "?",
            )
        )

    async def _name_catalogs(self, catalog_ids: list[str], report: AutoAssignReport) -> None:
        for catalog_id in catalog_ids:
            catalog = await self._db.get(Catalog, catalog_id)
            if catalog is not None:
                report.catalogs.append({"id": str(catalog.id), "name": catalog.name})

    async def _ensure_catalog_linked(
        self, collection: Collection, catalog: Catalog, report: AutoAssignReport
    ) -> None:
        key = (str(collection.id), str(catalog.id))
        if await self._db.get(CollectionCatalog, key) is not None:
            return
        self._db.add(CollectionCatalog(collection_id=key[0], catalog_id=key[1]))
        await self._db.flush()
        if all(c["id"] != key[1] for c in report.catalogs):
            report.catalogs.append({"id": key[1], "name": catalog.name})
