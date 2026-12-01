"""Quick-add orchestration: supplier, catalog, and catalog-item+collection-item.

Each quick-add creates an entity with minimal data and opens a
PendingCompletion listing the recommended fields still missing, so the
collector can complete them later from the Pending tab.
"""

from __future__ import annotations

import re

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection, CollectionCatalog, CollectionItem
from api.models.supplier import Supplier
from api.schemas.quick_add import (
    CatalogItemQuickAdd,
    CatalogQuickAdd,
    SupplierQuickAdd,
)
from api.services.pending_service import PendingService
from core.exceptions import NotFoundError, ValidationError

# Main category under which quick-created themed catalogs are filed.
_QUICK_MAIN_CATEGORY_NAME = "General"
_QUICK_MAIN_CATEGORY_SLUG = "general"

_SUPPLIER_PENDING_FIELDS = ["type", "city", "website", "email"]
_CATALOG_ITEM_PENDING_FIELDS = [
    "region",
    "manufacturer",
    "publisher",
    "release_date",
]


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug or "item"


class QuickAddService:
    """Orchestrates minimal-data creation flows."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db
        self._pending = PendingService(db)

    # ------------------------------------------------------------------
    # Supplier
    # ------------------------------------------------------------------

    async def quick_add_supplier(self, data: SupplierQuickAdd) -> Supplier:
        supplier = Supplier(name=data.name, country=data.country)
        self._db.add(supplier)
        await self._db.flush()
        missing = [f for f in _SUPPLIER_PENDING_FIELDS]
        if not data.country:
            missing.append("country")
        await self._pending.open(
            "supplier", supplier.id, missing, commit=False
        )
        await self._db.commit()
        await self._db.refresh(supplier)
        return supplier

    # ------------------------------------------------------------------
    # Catalog
    # ------------------------------------------------------------------

    async def _quick_catalog_sub_category(
        self, collection: Collection, tematica: str
    ) -> SubCategory:
        """A single_category collection files the catalog under its own sub-category.

        Otherwise the new catalog would sit in a generic sub-category whose items
        the collection rejects (422) when the collector tries to add them.
        """
        if collection.collection_type == "single_category":
            sub = await self._db.get(SubCategory, collection.restricted_to_sub_category_id)
            if sub is not None:
                return sub
        return await self._resolve_quick_sub_category(tematica)

    async def _resolve_quick_sub_category(self, tematica: str) -> SubCategory:
        """Find or create a sub-category for the given theme."""
        main = (
            await self._db.execute(
                select(MainCategory).where(
                    MainCategory.slug == _QUICK_MAIN_CATEGORY_SLUG
                )
            )
        ).scalar_one_or_none()
        if main is None:
            main = MainCategory(
                name=_QUICK_MAIN_CATEGORY_NAME,
                slug=_QUICK_MAIN_CATEGORY_SLUG,
            )
            self._db.add(main)
            await self._db.flush()

        slug = _slugify(tematica)
        sub = (
            await self._db.execute(
                select(SubCategory).where(
                    SubCategory.main_category_id == main.id,
                    SubCategory.slug == slug,
                )
            )
        ).scalar_one_or_none()
        if sub is None:
            sub = SubCategory(
                main_category_id=main.id, name=tematica, slug=slug
            )
            self._db.add(sub)
            await self._db.flush()
        return sub

    async def quick_add_catalog(
        self, collection_id: str, data: CatalogQuickAdd
    ) -> Catalog:
        collection = await self._db.get(Collection, collection_id)
        if collection is None:
            raise NotFoundError(f"Collection '{collection_id}' not found")

        sub = await self._quick_catalog_sub_category(collection, data.tematica)
        # Enforce catalog name uniqueness within the sub-category.
        existing = (
            await self._db.execute(
                select(Catalog).where(
                    Catalog.sub_category_id == sub.id,
                    Catalog.name == data.name,
                )
            )
        ).scalar_one_or_none()
        catalog = existing or Catalog(
            sub_category_id=sub.id,
            name=data.name,
            description=f"Temática: {data.tematica}",
        )
        if existing is None:
            self._db.add(catalog)
            await self._db.flush()

        # Link to the collection (idempotent).
        link = await self._db.get(
            CollectionCatalog, (collection_id, catalog.id)
        )
        if link is None:
            self._db.add(
                CollectionCatalog(
                    collection_id=collection_id,
                    catalog_id=catalog.id,
                    is_primary=data.is_primary,
                )
            )
        await self._pending.open(
            "catalog", catalog.id, ["description", "source_url"], commit=False
        )
        await self._db.commit()
        await self._db.refresh(catalog)
        return catalog

    # ------------------------------------------------------------------
    # Catalog item + collection item (one operation)
    # ------------------------------------------------------------------

    async def quick_add_catalog_item_and_collection_item(
        self, collection_id: str, data: CatalogItemQuickAdd
    ) -> CollectionItem:
        collection = await self._db.get(Collection, collection_id)
        if collection is None:
            raise NotFoundError(f"Collection '{collection_id}' not found")
        catalog = await self._db.get(Catalog, data.catalog_id)
        if catalog is None:
            raise NotFoundError(f"Catalog '{data.catalog_id}' not found")
        # The catalog must be associated with the collection.
        link = await self._db.get(
            CollectionCatalog, (collection_id, data.catalog_id)
        )
        if link is None and data.catalog_item_id is not None:
            # A catalog item proposed by /lookup: link its catalog on the fly.
            self._db.add(CollectionCatalog(collection_id=collection_id, catalog_id=catalog.id))
        elif link is None:
            raise ValidationError(
                "El catálogo no está asociado a la colección; "
                "asocialo o creá uno rápido primero"
            )

        from api.models.collection import CollectionItemMembership
        from api.services.collection_item_service import (
            CollectionItemService,
            sync_authenticity,
        )
        from api.services.collection_sub_category_service import allowed_sub_category_ids

        if collection.collection_type == "single_category" and str(
            catalog.sub_category_id
        ) not in allowed_sub_category_ids(collection):
            raise ValidationError(
                "El item no pertenece a la sub-categoría de esta colección"
            )
        catalog_item = await self._resolve_catalog_item(catalog, data)
        from api.services.item_parts_service import ItemPartsService

        src = data.collection_item
        ci_payload = src.model_dump(exclude={"purchase_source", "parts"})
        sync_authenticity(ci_payload)
        if ci_payload.get("improve_parts") is not None:
            ci_payload["improve_parts"] = [dict(p) for p in ci_payload["improve_parts"]]
        await CollectionItemService(self._db)._apply_source(  # noqa: SLF001
            ci_payload, src.purchase_source
        )
        ci_payload["catalog_item_id"] = catalog_item.id
        ci_payload["barcode"] = data.barcode or src.barcode
        if ci_payload.get("custom_fields") is None:
            ci_payload.pop("custom_fields", None)
        collection_item = CollectionItem(
            collection_id=collection_id, **ci_payload
        )
        self._db.add(collection_item)
        await self._db.flush()
        self._db.add(
            CollectionItemMembership(
                collection_id=collection_id, collection_item_id=collection_item.id
            )
        )
        parts = ItemPartsService(self._db)
        rows = await parts.ensure_parts(collection_item, src.parts)
        await parts._refresh_summary(collection_item, rows)  # noqa: SLF001

        if data.catalog_item_id is None:
            await self._pending.open(
                "catalog_item",
                catalog_item.id,
                list(_CATALOG_ITEM_PENDING_FIELDS),
                commit=False,
            )
        await self._db.commit()
        await self._db.refresh(collection_item)
        # Reload with the catalog_item relationship so the response can
        # resolve catalog_title/catalog_name without a lazy async load.
        result = await self._db.execute(
            select(CollectionItem)
            .options(
                selectinload(CollectionItem.catalog_item).selectinload(
                    CatalogItem.catalog
                )
            )
            .where(CollectionItem.id == collection_item.id)
        )
        return result.scalar_one()

    async def _resolve_catalog_item(
        self, catalog: Catalog, data: CatalogItemQuickAdd
    ) -> CatalogItem:
        """Reuse the proposed catalog item, or create a minimal one."""
        if data.catalog_item_id is not None:
            existing = await self._db.get(CatalogItem, data.catalog_item_id)
            if existing is None or str(existing.catalog_id) != str(catalog.id):
                raise NotFoundError(
                    f"Catalog item '{data.catalog_item_id}' not found in the catalog"
                )
            if data.barcode and not existing.barcode:
                existing.barcode = data.barcode
            return existing
        catalog_item = CatalogItem(
            catalog_id=catalog.id, title=data.title, barcode=data.barcode
        )
        self._db.add(catalog_item)
        await self._db.flush()
        catalog.total_items = (catalog.total_items or 0) + 1
        return catalog_item
