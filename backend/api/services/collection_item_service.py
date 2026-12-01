"""Business logic for collection items."""

from __future__ import annotations

from collections import defaultdict

from sqlalchemy import exists, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from api.models.catalog import CatalogItem
from api.models.collection import (
    Collection,
    CollectionCatalog,
    CollectionItem,
    CollectionItemMembership,
    membership_filter,
)
from api.models.image import ItemImage
from api.models.supplier import Supplier
from api.models.wishlist import WishlistItem
from api.schemas.collection_item import CollectionItemCreate, CollectionItemUpdate
from api.services.audit_service import AuditService, snapshot
from api.services.collection_sub_category_service import allowed_sub_category_ids
from api.services.cover_resolver import decorate_covers, origin_loader
from api.services.field_schema_service import FieldSchemaService
from api.services.item_parts_service import ItemPartsService
from api.services.trash_service import TrashService
from core.exceptions import NotFoundError, ValidationError

#: purchase_source -> (supplier name, supplier type). Created on first use.
MARKETPLACE_SUPPLIERS: dict[str, tuple[str, str]] = {
    "mercadolibre": ("Mercado Libre", "marketplace"),
    "ebay": ("eBay", "marketplace"),
    "amazon": ("Amazon", "online"),
    "zenmarket": ("ZenMarket", "marketplace"),
    "facebook_marketplace": ("Facebook Marketplace", "marketplace"),
}
#: purchase_source -> label stored in ``acquisition_source``.
TEXT_SOURCES: dict[str, str] = {
    "physical_store": "Tienda física",
    "fair": "Feria / convención",
    "gift": "Regalo",
}

#: Columns of ``CollectionItem`` that ``CollectionItemCreate`` must not pass through.
_CREATE_ONLY = {"purchase_source", "parts"}


def sync_authenticity(payload: dict) -> None:
    """Keep ``authenticity`` and the legacy ``is_authentic`` flag consistent."""
    auth = payload.get("authenticity")
    legacy = payload.get("is_authentic")
    if auth is None and legacy is not None:
        auth = "original" if legacy else "bootleg"
    if auth is not None:
        payload["authenticity"] = auth
        payload["is_authentic"] = auth == "original"
    else:
        payload.pop("authenticity", None)
        payload.pop("is_authentic", None)


class CollectionItemService:
    """Handles CRUD operations and business rules for collection items."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    # ------------------------------------------------------------------
    # Reads
    # ------------------------------------------------------------------

    @staticmethod
    def _load_options():
        return (
            origin_loader(CollectionItem.catalog_item),
            selectinload(CollectionItem.memberships),
        )

    async def list_by_collection(
        self,
        collection_id: str,
        skip: int = 0,
        limit: int = 100,
        *,
        to_complete: bool | None = None,
        to_improve: bool | None = None,
        from_wishlist: bool | None = None,
        authenticity: str | None = None,
    ) -> list[CollectionItem]:
        """Return the copies held by a collection (home or membership).

        Raises:
            NotFoundError: If the collection does not exist.
        """
        await self._get_collection(collection_id)

        query = (
            select(CollectionItem)
            .options(*self._load_options())
            .where(membership_filter(collection_id))
        )
        if to_complete is not None:
            query = query.where(CollectionItem.to_complete.is_(to_complete))
        if to_improve is not None:
            query = query.where(CollectionItem.to_improve.is_(to_improve))
        if authenticity is not None:
            query = query.where(CollectionItem.authenticity == authenticity)
        if from_wishlist is not None:
            acquired = exists().where(
                WishlistItem.acquired_collection_item_id == CollectionItem.id,
                WishlistItem.collection_id == collection_id,
            )
            query = query.where(acquired if from_wishlist else ~acquired)
        result = await self._db.execute(
            query.order_by(CollectionItem.created_at.desc()).offset(skip).limit(limit)
        )
        items = list(result.scalars().all())
        await self._decorate(items, collection_id)
        return items

    async def list_goals(self, collection_id: str | None = None) -> list[CollectionItem]:
        """Copies marked "Incompleto" and/or "A mejorar" (optionally within a collection)."""
        query = (
            select(CollectionItem)
            .options(*self._load_options())
            .where(or_(CollectionItem.to_complete.is_(True), CollectionItem.to_improve.is_(True)))
        )
        if collection_id:
            await self._get_collection(collection_id)
            query = query.where(membership_filter(collection_id))
        result = await self._db.execute(query.order_by(CollectionItem.created_at.desc()))
        items = list(result.scalars())
        await self._decorate(items, collection_id)
        return items

    async def get_by_id(self, item_id: str) -> CollectionItem:
        """Return a single collection item by id.

        Raises:
            NotFoundError: If the item does not exist.
        """
        result = await self._db.execute(
            select(CollectionItem)
            .options(*self._load_options())
            .where(CollectionItem.id == item_id)
            .execution_options(populate_existing=True)
        )
        item = result.scalar_one_or_none()
        if item is None:
            raise NotFoundError(f"Collection item '{item_id}' not found")
        await self._decorate([item])
        return item

    async def _decorate(
        self, items: list[CollectionItem], collection_id: str | None = None
    ) -> None:
        """Attach derived read-only attributes used by the response schema."""
        if not items:
            return
        ids = [i.id for i in items]
        primary = {
            r.collection_item_id: r.file_path
            for r in (
                await self._db.execute(
                    select(ItemImage).where(
                        ItemImage.collection_item_id.in_(ids),
                        ItemImage.is_primary.is_(True),
                    )
                )
            ).scalars()
        }
        wish_q = select(WishlistItem.acquired_collection_item_id).where(
            WishlistItem.acquired_collection_item_id.in_(ids)
        )
        if collection_id is not None:
            wish_q = wish_q.where(WishlistItem.collection_id == collection_id)
        acquired = set((await self._db.execute(wish_q)).scalars())
        sup_ids = {i.supplier_id for i in items if i.supplier_id}
        sup_names: dict[str, str] = {}
        if sup_ids:
            sup_names = {
                s.id: s.name
                for s in (
                    await self._db.execute(select(Supplier).where(Supplier.id.in_(sup_ids)))
                ).scalars()
            }
        for item in items:
            cols = {item.collection_id} | {m.collection_id for m in item.memberships}
            item.collection_ids = sorted(cols)  # type: ignore[attr-defined]
            item.primary_image_path = primary.get(item.id)  # type: ignore[attr-defined]
            item.from_wishlist = item.id in acquired  # type: ignore[attr-defined]
            item.supplier_name = sup_names.get(item.supplier_id or "")  # type: ignore[attr-defined]
            catalog = item.catalog_item.catalog if item.catalog_item else None
            item.sub_category_id = catalog.sub_category_id if catalog else None  # type: ignore[attr-defined]
        await decorate_covers(self._db, items)

    # ------------------------------------------------------------------
    # Writes
    # ------------------------------------------------------------------

    async def add_item(
        self,
        collection_id: str,
        data: CollectionItemCreate,
    ) -> CollectionItem:
        """Add a catalog item to a collection and create its parts.

        Raises:
            NotFoundError: If the collection or catalog item does not exist.
            ValidationError: If the item's category is incompatible.
        """
        collection = await self._get_collection(collection_id)
        catalog_item = await self._get_catalog_item(data.catalog_item_id)

        self._validate_category_compatibility(collection, catalog_item)

        payload = data.model_dump(exclude=_CREATE_ONLY)
        await FieldSchemaService(self._db).validate_values(
            catalog_item.catalog.sub_category_id, data.custom_fields, enforce_required=True
        )
        if payload.get("custom_fields") is None:
            payload.pop("custom_fields", None)
        sync_authenticity(payload)
        if payload.get("improve_parts") is not None:
            payload["improve_parts"] = [dict(p) for p in payload["improve_parts"]]
        await self._apply_source(payload, data.purchase_source)

        item = CollectionItem(collection_id=collection_id, **payload)
        self._db.add(item)
        await self._db.flush()
        self._db.add(
            CollectionItemMembership(collection_id=collection_id, collection_item_id=item.id)
        )
        await self._ensure_catalog_linked(collection_id, catalog_item.catalog_id)

        parts = ItemPartsService(self._db)
        rows = await parts.ensure_parts(item, data.parts)
        await parts._refresh_summary(item, rows)  # noqa: SLF001
        AuditService(self._db).record_event(
            "collection_item", item.id, "created", catalog_item.title
        )
        await self._db.commit()
        return await self.get_by_id(item.id)

    async def update(
        self,
        item_id: str,
        data: CollectionItemUpdate,
    ) -> CollectionItem:
        """Partially update a collection item.

        Raises:
            NotFoundError: If the item does not exist.
            ValidationError: If ``catalog_item_id`` is not another edition of the
                same ``related_items_group``.
        """
        item = await self.get_by_id(item_id)
        before = snapshot(item)
        update_data = data.model_dump(exclude_unset=True)
        purchase_source = update_data.pop("purchase_source", None)
        sync_authenticity(update_data)
        if update_data.get("improve_parts") is not None:
            update_data["improve_parts"] = [dict(p) for p in update_data["improve_parts"]]
        if purchase_source:
            await self._apply_source(update_data, purchase_source)
        if update_data.get("location_id"):
            from api.models.location import Location

            if await self._db.get(Location, update_data["location_id"]) is None:
                raise NotFoundError(f"Location {update_data['location_id']} not found")
        new_catalog_id = update_data.pop("catalog_item_id", None)
        if new_catalog_id and new_catalog_id != item.catalog_item_id:
            await self._validate_edition(item, new_catalog_id)
            item.catalog_item_id = new_catalog_id

        if "custom_fields" in update_data:
            current = await self._get_catalog_item(item.catalog_item_id)
            await FieldSchemaService(self._db).validate_values(
                current.catalog.sub_category_id,
                update_data["custom_fields"],
                enforce_required=True,
            )

        for field, value in update_data.items():
            setattr(item, field, value)

        await self._db.flush()
        await ItemPartsService(self._db).refresh(item)
        AuditService(self._db).record_changes(
            "collection_item", item.id, before, snapshot(item), item.title_override
        )
        await self._db.commit()
        return await self.get_by_id(item.id)

    async def delete(self, item_id: str) -> None:
        """Move the physical copy to the trash (restorable from there).

        Raises:
            NotFoundError: If the item does not exist.
        """
        item = await self.get_by_id(item_id)
        await TrashService(self._db).move_to_trash("collection_item", item)
        await self._db.commit()

    # ------------------------------------------------------------------
    # Memberships
    # ------------------------------------------------------------------

    async def add_to_collection(self, item_id: str, collection_id: str) -> CollectionItem:
        """Make an existing copy also part of ``collection_id``.

        Marks any active wishlist entry of that collection for the same catalog
        item as acquired by this copy.

        Raises:
            NotFoundError: If the item or collection does not exist.
            ValidationError: If the collection's restriction rejects the item.
        """
        item = await self.get_by_id(item_id)
        collection = await self._get_collection(collection_id)
        catalog_item = await self._get_catalog_item(item.catalog_item_id)
        self._validate_category_compatibility(collection, catalog_item)
        if collection_id not in item.collection_ids:  # type: ignore[attr-defined]
            self._db.add(
                CollectionItemMembership(
                    collection_id=collection_id, collection_item_id=item.id
                )
            )
            await self._ensure_catalog_linked(collection_id, catalog_item.catalog_id)
        wishes = (
            await self._db.execute(
                select(WishlistItem).where(
                    WishlistItem.collection_id == collection_id,
                    WishlistItem.catalog_item_id == item.catalog_item_id,
                    WishlistItem.is_acquired.is_(False),
                )
            )
        ).scalars()
        from datetime import date

        for wish in wishes:
            wish.is_acquired = True
            wish.acquired_date = date.today()
            wish.acquired_collection_item_id = item.id
        await self._db.commit()
        return await self.get_by_id(item_id)

    async def remove_from_collection(self, item_id: str, collection_id: str) -> CollectionItem:
        """Remove a copy from one collection without deleting it.

        If it is the home collection, another membership becomes the home.

        Raises:
            NotFoundError: If the copy is not in that collection.
            ValidationError: If it is the only collection (delete the copy instead).
        """
        item = await self.get_by_id(item_id)
        cols = list(item.collection_ids)  # type: ignore[attr-defined]
        if collection_id not in cols:
            raise NotFoundError(f"Item '{item_id}' is not in collection '{collection_id}'")
        if len(cols) == 1:
            raise ValidationError(
                "La copia está en una sola colección: eliminala en vez de quitarla"
            )
        for m in list(item.memberships):
            if m.collection_id == collection_id:
                await self._db.delete(m)
        if item.collection_id == collection_id:
            item.collection_id = next(c for c in cols if c != collection_id)
        await self._db.commit()
        self._db.expire_all()
        return await self.get_by_id(item_id)

    async def memberships_for(self, collection_ids: list[str]) -> dict[str, list[str]]:
        """Map collection -> item ids it holds (used by stats/tests)."""
        out: dict[str, list[str]] = defaultdict(list)
        for cid in collection_ids:
            rows = await self._db.execute(
                select(CollectionItem.id).where(membership_filter(cid))
            )
            out[cid] = [r for (r,) in rows.all()]
        return dict(out)

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    async def _apply_source(self, payload: dict, purchase_source: str | None) -> None:
        """Translate the fixed purchase-source option into supplier / text."""
        if not purchase_source:
            return
        if purchase_source in MARKETPLACE_SUPPLIERS:
            name, kind = MARKETPLACE_SUPPLIERS[purchase_source]
            payload["supplier_id"] = await self._get_or_create_supplier(name, kind)
            payload["acquisition_source"] = None
        else:
            if purchase_source == "other":
                payload["acquisition_source"] = payload.get("acquisition_source") or "Otro"
            else:
                payload["acquisition_source"] = TEXT_SOURCES[purchase_source]
            if purchase_source == "gift":
                payload["acquisition_type"] = "gift"

    async def _get_or_create_supplier(self, name: str, kind: str) -> str:
        from sqlalchemy import func

        existing = (
            await self._db.execute(
                select(Supplier).where(func.lower(Supplier.name) == name.lower())
            )
        ).scalars().first()
        if existing is not None:
            return existing.id
        supplier = Supplier(name=name, type=kind, is_active=True)
        self._db.add(supplier)
        await self._db.flush()
        return supplier.id

    async def _validate_edition(self, item: CollectionItem, new_catalog_id: str) -> None:
        current = await self._get_catalog_item(item.catalog_item_id)
        other = await self._get_catalog_item(new_catalog_id)
        group = current.related_items_group
        if not group or other.related_items_group != group:
            raise ValidationError("La edición debe pertenecer al mismo juego/modelo")

    async def _get_collection(self, collection_id: str) -> Collection:
        """Fetch a collection or raise NotFoundError."""
        collection = await self._db.get(Collection, collection_id)
        if collection is None:
            raise NotFoundError(
                f"Collection '{collection_id}' not found"
            )
        return collection

    async def _ensure_catalog_linked(
        self, collection_id: str, catalog_id: str
    ) -> None:
        """Idempotently link a catalog to a collection (N:M)."""
        existing = await self._db.get(
            CollectionCatalog, (collection_id, catalog_id)
        )
        if existing is None:
            self._db.add(
                CollectionCatalog(
                    collection_id=collection_id, catalog_id=catalog_id
                )
            )

    async def _get_catalog_item(self, catalog_item_id: str) -> CatalogItem:
        """Fetch a catalog item with its catalog relationship loaded."""
        result = await self._db.execute(
            select(CatalogItem)
            .options(selectinload(CatalogItem.catalog))
            .where(CatalogItem.id == catalog_item_id)
        )
        catalog_item = result.scalar_one_or_none()
        if catalog_item is None:
            raise NotFoundError(
                f"Catalog item '{catalog_item_id}' not found"
            )
        return catalog_item

    @staticmethod
    def _validate_category_compatibility(
        collection: Collection,
        catalog_item: CatalogItem,
    ) -> None:
        """Ensure the catalog item belongs to the collection's restricted sub-category."""
        if collection.collection_type != "single_category":
            return

        if str(catalog_item.catalog.sub_category_id) not in allowed_sub_category_ids(
            collection
        ):
            raise ValidationError(
                "El item no pertenece a la sub-categoría de esta colección"
            )
