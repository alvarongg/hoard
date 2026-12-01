"""Business logic for catalogs and catalog items."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import Catalog, CatalogItem
from api.models.category import SubCategory
from api.models.standard_component import StandardComponent
from api.schemas.catalog import (
    CatalogCreate,
    CatalogImageIn,
    CatalogItemCreate,
    CatalogItemResponse,
    CatalogItemUpdate,
    CatalogUpdate,
)
from api.services.audit_service import AuditService, snapshot
from api.services.catalog_image_service import CatalogImageService, is_local_url
from api.services.catalog_import_service import EDITED_FIELDS_KEY
from api.services.catalog_search_service import invalidate_cache
from api.services.component_templates import ROLES, template_for
from api.services.trash_service import TrashService
from core.config import get_settings
from core.exceptions import DuplicateError, NotFoundError, ValidationError
from core.image_roles import UNASSIGNED_TYPE

#: Provenance fields of contributed pictures that an edit of the list must keep.
KEPT_IMAGE_KEYS = ("origin_url", "sha256", "thumb_url", "width", "height",
                   "added_at", "contributed_by")


class CatalogService:
    """Handles CRUD operations and business rules for catalogs and catalog items."""

    def __init__(self, db: AsyncSession, upload_dir: str | None = None) -> None:
        self._db = db
        self._upload_dir = upload_dir or get_settings().UPLOAD_DIR

    # ------------------------------------------------------------------
    # Catalogs
    # ------------------------------------------------------------------

    async def list_catalogs(
        self, skip: int = 0, limit: int = 100
    ) -> list[Catalog]:
        """Return all catalogs ordered by name, with pagination."""
        result = await self._db.execute(
            select(Catalog)
            .order_by(Catalog.name)
            .offset(skip)
            .limit(limit)
        )
        return list(result.scalars().all())

    async def get_catalog(self, catalog_id: str) -> Catalog:
        """Return a single catalog by id.

        Raises:
            NotFoundError: If the catalog does not exist.
        """
        catalog = await self._db.get(Catalog, catalog_id)
        if catalog is None:
            raise NotFoundError(f"Catalog '{catalog_id}' not found")
        return catalog

    async def create_catalog(self, data: CatalogCreate) -> Catalog:
        """Create a new catalog.

        Raises:
            ValidationError: If the sub_category_id does not exist.
            DuplicateError: If a catalog with the same name exists
                for the same sub-category.
        """
        sub_category = await self._db.get(SubCategory, data.sub_category_id)
        if sub_category is None:
            raise ValidationError(
                f"Sub-category '{data.sub_category_id}' does not exist"
            )

        await self._check_catalog_name_unique(
            data.sub_category_id, data.name
        )

        catalog = Catalog(**data.model_dump())
        self._db.add(catalog)
        await self._db.commit()
        await self._db.refresh(catalog)
        invalidate_cache()
        return catalog

    async def update_catalog(
        self, catalog_id: str, data: CatalogUpdate
    ) -> Catalog:
        """Partially update a catalog.

        Raises:
            NotFoundError: If the catalog does not exist.
            DuplicateError: If the new name conflicts with another
                catalog under the same sub-category.
        """
        catalog = await self.get_catalog(catalog_id)
        update_data = data.model_dump(exclude_unset=True)

        if "name" in update_data and update_data["name"] != catalog.name:
            await self._check_catalog_name_unique(
                catalog.sub_category_id, update_data["name"]
            )

        for field, value in update_data.items():
            setattr(catalog, field, value)

        await self._db.commit()
        await self._db.refresh(catalog)
        invalidate_cache()
        return catalog

    async def delete_catalog(self, catalog_id: str) -> None:
        """Delete a catalog and its items (cascade).

        Raises:
            NotFoundError: If the catalog does not exist.
        """
        catalog = await self.get_catalog(catalog_id)
        await self._db.delete(catalog)
        await self._db.commit()
        invalidate_cache()

    # ------------------------------------------------------------------
    # Catalog Items
    # ------------------------------------------------------------------

    async def list_items(
        self, catalog_id: str, skip: int = 0, limit: int = 100
    ) -> list[CatalogItem]:
        """Return items for a catalog, ordered by title, with pagination."""
        result = await self._db.execute(
            select(CatalogItem)
            .where(CatalogItem.catalog_id == catalog_id)
            .order_by(CatalogItem.title)
            .offset(skip)
            .limit(limit)
        )
        return list(result.scalars().all())

    async def get_item(self, item_id: str) -> CatalogItem:
        """Return a single catalog item by id.

        Raises:
            NotFoundError: If the item does not exist.
        """
        item = await self._db.get(CatalogItem, item_id)
        if item is None or item.deleted_at is not None:
            raise NotFoundError(f"Catalog item '{item_id}' not found")
        return item

    async def create_item(
        self, catalog_id: str, data: CatalogItemCreate
    ) -> CatalogItem:
        """Create a new catalog item in the given catalog.

        The parent catalog's ``total_items`` counter is incremented in the
        same transaction as the insert.

        Raises:
            NotFoundError: If the catalog does not exist.
        """
        catalog = await self.get_catalog(catalog_id)

        item_data = data.model_dump()
        item_data["catalog_id"] = catalog_id
        item = CatalogItem(**item_data)
        self._db.add(item)
        catalog.total_items = (catalog.total_items or 0) + 1
        await self._db.commit()
        await self._db.refresh(item)
        invalidate_cache()
        return item

    async def update_item(
        self, item_id: str, data: CatalogItemUpdate
    ) -> CatalogItem:
        """Partially update a catalog item and remember what was edited by hand.

        Changed columns (and changed ``custom_fields`` keys) are recorded in
        ``custom_fields.edited_fields`` so a later re-import of the official
        catalog does not overwrite them.

        Raises:
            NotFoundError: If the item does not exist.
        """
        item = await self.get_item(item_id)
        before = snapshot(item)
        update_data = data.model_dump(exclude_unset=True)
        old_cf = dict(item.custom_fields or {})
        edited = set(old_cf.get(EDITED_FIELDS_KEY) or [])

        new_cf: dict | None = None
        for field, value in update_data.items():
            if field == "custom_fields":
                new_cf = dict(value or {})
                new_cf.pop(EDITED_FIELDS_KEY, None)
                # The import identity must survive a full custom_fields replace.
                if "external_id" in old_cf:
                    new_cf["external_id"] = old_cf["external_id"]
                for key in set(new_cf) | set(old_cf):
                    if key != EDITED_FIELDS_KEY and new_cf.get(key) != old_cf.get(key):
                        edited.add(f"custom_fields.{key}")
                continue
            if getattr(item, field) != value:
                edited.add(field)
            setattr(item, field, value)

        final_cf = new_cf if new_cf is not None else old_cf
        if edited:
            final_cf[EDITED_FIELDS_KEY] = sorted(edited)
        if new_cf is not None or edited:
            item.custom_fields = final_cf

        AuditService(self._db).record_changes(
            "catalog_item", item.id, before, snapshot(item), item.title
        )
        await self._db.commit()
        await self._db.refresh(item)
        invalidate_cache()
        return item

    async def delete_item(self, item_id: str) -> None:
        """Move a catalog item to the trash.

        Raises:
            NotFoundError: If the item does not exist.
            ValidationError: If a collection still holds a copy of it.
        """
        item = await self.get_item(item_id)
        await TrashService(self._db).move_to_trash("catalog_item", item)
        await self._db.commit()
        invalidate_cache()

    # ------------------------------------------------------------------
    # Presentation (typed images with offline URLs)
    # ------------------------------------------------------------------

    async def present(self, items: list[CatalogItem]) -> list[CatalogItemResponse]:
        """Build responses whose images carry the offline ``local_url``."""
        svc = CatalogImageService(self._db, self._upload_dir)
        urls = [u for it in items for u in svc.item_urls(it)]
        mapping = await svc.local_urls(urls)
        out: list[CatalogItemResponse] = []
        for it in items:
            resp = CatalogItemResponse.model_validate(it)
            for img in resp.images or []:
                img.local_url = img.url if is_local_url(img.url) else mapping.get(img.url)
            classified = [i for i in resp.images or [] if i.type != UNASSIGNED_TYPE]
            cover = it.cover_image_url or (classified[0].url if classified else None)
            if cover:
                resp.cover_local_url = cover if is_local_url(cover) else mapping.get(cover)
            out.append(resp)
        return out

    # ------------------------------------------------------------------
    # Photos (admin)
    # ------------------------------------------------------------------

    async def add_photos(
        self, item_id: str, files: list[bytes], image_type: str = "photo"
    ) -> CatalogItem:
        """Store uploaded photos and append them to the item (``manual``)."""
        item = await self.get_item(item_id)
        svc = CatalogImageService(self._db, self._upload_dir)
        images = list(item.images or [])
        for raw in files:
            stored = await svc.store_upload(raw)
            if any(i.get("url") == stored["url"] for i in images):
                continue  # identical file already attached
            images.append(
                {"url": stored["url"], "type": image_type, "source": "manual", "manual": True}
            )
        item.images = images
        classified = [i for i in images if i.get("type") != UNASSIGNED_TYPE]
        if not item.cover_image_url and classified:
            item.cover_image_url = classified[0]["url"]
        await self._db.commit()
        await self._db.refresh(item)
        invalidate_cache()
        return item

    async def replace_images(
        self, item_id: str, images: list[CatalogImageIn]
    ) -> CatalogItem:
        """Reorder / delete / retype photos. The first one becomes the cover.

        Only URLs the item already has, or locally stored uploads, are accepted.
        Marks ``images`` as hand-edited so imports leave the list alone.
        """
        item = await self.get_item(item_id)
        known = {i.get("url"): i for i in (item.images or []) if isinstance(i, dict)}
        if item.cover_image_url:
            known.setdefault(item.cover_image_url, {})
        out: list[dict] = []
        for img in images:
            prev = known.get(img.url)
            if prev is None and not is_local_url(img.url):
                raise ValidationError(f"Unknown image url '{img.url}'")
            manual = bool((prev or {}).get("manual")) or img.manual or is_local_url(img.url)
            kept = {k: v for k, v in (prev or {}).items() if k in KEPT_IMAGE_KEYS}
            entry = {**kept, "url": img.url, "type": img.type, "source": img.source
                     or (prev or {}).get("source"), "manual": manual,
                     "page_url": (prev or {}).get("page_url"),
                     "license": (prev or {}).get("license")}
            out.append({k: v for k, v in entry.items() if v is not None})
        item.images = out or None
        # Unclassified pictures never become the cover by themselves.
        classified = [i for i in out if i.get("type") != UNASSIGNED_TYPE]
        item.cover_image_url = classified[0]["url"] if classified else None
        cf = dict(item.custom_fields or {})
        cf[EDITED_FIELDS_KEY] = sorted(
            set(cf.get(EDITED_FIELDS_KEY) or []) | {"images", "cover_image_url"}
        )
        item.custom_fields = cf
        await self._db.commit()
        await self._db.refresh(item)
        invalidate_cache()
        return item

    # ------------------------------------------------------------------
    # Components (effective template)
    # ------------------------------------------------------------------

    async def effective_components(self, item_id: str) -> dict:
        """Item override > catalog template > sub-category standard components >
        kind default."""
        item = await self.get_item(item_id)
        catalog = await self.get_catalog(item.catalog_id)
        if item.components:
            return {"source": "item", "components": _normalize(item.components)}
        if catalog.components:
            return {"source": "catalog", "components": _normalize(catalog.components)}
        rows = (
            await self._db.execute(
                select(StandardComponent)
                .where(StandardComponent.sub_category_id == catalog.sub_category_id)
                .order_by(StandardComponent.sort_order, StandardComponent.component_name)
            )
        ).scalars().all()
        if rows:
            comps = [
                {
                    "key": r.key or _slug(r.component_name),
                    "name_es": r.component_name,
                    "name_en": r.name_en,
                    "role": r.component_type if r.component_type in ROLES else "accessory",
                    "default": bool(r.is_default),
                }
                for r in rows
            ]
            if not any(c["role"] == "primary" for c in comps):
                comps[0]["role"] = "primary"
            return {"source": "sub_category", "components": comps}
        return {
            "source": "kind_default",
            "components": template_for(catalog.kind, catalog.media),
        }

    async def set_item_components(self, item_id: str, parts: list[dict]) -> dict:
        """Admin: write the item's parts override and keep it across re-imports."""
        from api.services.part_type_service import PartTypeService

        item = await self.get_item(item_id)
        clean = await PartTypeService(self._db).validate_parts(parts)
        if not clean:
            raise ValidationError(
                "An item needs at least one part; use reset to restore the template"
            )
        item.components = clean
        self._mark_edited(item, "components")
        await self._db.commit()
        invalidate_cache()
        return await self.effective_components(item_id)

    async def reset_item_components(self, item_id: str) -> dict:
        """Admin: drop the override so the catalog template applies again."""
        item = await self.get_item(item_id)
        item.components = None
        cf = dict(item.custom_fields or {})
        cf[EDITED_FIELDS_KEY] = sorted(set(cf.get(EDITED_FIELDS_KEY) or []) - {"components"})
        item.custom_fields = cf
        await self._db.commit()
        invalidate_cache()
        return await self.effective_components(item_id)

    async def set_catalog_components(
        self, catalog_id: str, parts: list[dict], clear_item_overrides: bool = False
    ) -> dict:
        """Admin: edit the catalog template (applies to every item without override)."""
        from api.services.part_type_service import PartTypeService

        catalog = await self.get_catalog(catalog_id)
        catalog.components = await PartTypeService(self._db).validate_parts(parts) or None
        cleared = 0
        if clear_item_overrides:
            rows = (
                await self._db.execute(
                    select(CatalogItem).where(
                        CatalogItem.catalog_id == catalog_id,
                        CatalogItem.components.is_not(None),
                    )
                )
            ).scalars().all()
            for it in rows:
                it.components = None
                cf = dict(it.custom_fields or {})
                cf[EDITED_FIELDS_KEY] = sorted(
                    set(cf.get(EDITED_FIELDS_KEY) or []) - {"components"}
                )
                it.custom_fields = cf
                cleared += 1
        await self._db.commit()
        invalidate_cache()
        return {"components": catalog.components or [], "cleared_overrides": cleared}

    @staticmethod
    def _mark_edited(item: CatalogItem, field: str) -> None:
        cf = dict(item.custom_fields or {})
        cf[EDITED_FIELDS_KEY] = sorted(set(cf.get(EDITED_FIELDS_KEY) or []) | {field})
        item.custom_fields = cf

    # ------------------------------------------------------------------
    # Search
    # ------------------------------------------------------------------

    async def search_items(
        self, query: str, skip: int = 0, limit: int = 100
    ) -> list[CatalogItem]:
        """Search catalog items by title using case-insensitive matching."""
        result = await self._db.execute(
            select(CatalogItem)
            .where(CatalogItem.title.ilike(f"%{query}%"))
            .order_by(CatalogItem.title)
            .offset(skip)
            .limit(limit)
        )
        return list(result.scalars().all())

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    async def _check_catalog_name_unique(
        self, sub_category_id: str, name: str
    ) -> None:
        """Raise DuplicateError if a catalog with this name exists
        under the same sub-category."""
        result = await self._db.execute(
            select(Catalog).where(
                Catalog.sub_category_id == sub_category_id,
                Catalog.name == name,
            )
        )
        if result.scalar_one_or_none() is not None:
            raise DuplicateError(
                f"A catalog named '{name}' already exists "
                "in this sub-category"
            )


def _slug(value: str) -> str:
    import re

    return re.sub(r"[^a-z0-9]+", "_", value.lower()).strip("_") or "component"


def _normalize(components: list[dict]) -> list[dict]:
    out = []
    for c in components:
        out.append(
            {
                "key": c.get("key"),
                "name_es": c.get("name_es"),
                "name_en": c.get("name_en"),
                "role": c.get("role", "accessory"),
                "default": bool(c.get("default", True)),
            }
        )
    return out
