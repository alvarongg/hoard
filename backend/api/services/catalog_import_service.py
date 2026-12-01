"""Business logic for catalog import (entity_type='catalog').

Sibling to JsonImportService (which handles collection exports). Parses a
catalog envelope, resolves or creates the target sub-category, and applies the
catalog + its items idempotently (create / update / skip by natural key).
"""

from __future__ import annotations

import json
from datetime import date

from pydantic import ValidationError as PydanticValidationError
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.schemas.catalog_import import (
    CatalogEnvelope,
    CatalogItemPayload,
    CatalogMeta,
)
from api.schemas.csv_import import BatchImportResult
from api.schemas.import_data import (
    ImportEntityChange,
    ImportPreview,
)
from api.schemas.import_data import (
    ImportError as ImportErrorEntry,
)
from core.barcode import normalize_barcode
from core.exceptions import ValidationError
from core.reference_data import slugify

MAX_FILE_SIZE = 10 * 1024 * 1024  # 10 MB: manual uploads
#: Official library files are verified against the manifest checksum.
OFFICIAL_MAX_FILE_SIZE = 64 * 1024 * 1024  # 64 MB
SUPPORTED_VERSIONS = frozenset({"1.0", "2.0"})

# Columns that a payload item may set directly on CatalogItem.
# NOTE: alternate_titles and language_codes are intentionally excluded here.
# In the real PostgreSQL schema those columns are native arrays (text[]),
# while the ORM types them as JSON, so writing them directly raises a
# DatatypeMismatch. We preserve that data inside custom_fields (jsonb) instead.
_ITEM_DIRECT_FIELDS = (
    "title",
    "subtitle",
    "region",
    "language",
    "developer",
    "publisher",
    "manufacturer",
    "brand",
    "related_items_group",
    "variation",
    "variation_details",
    "rarity",
    "production_run",
    "is_prototype",
    "is_limited_edition",
    "is_promotional",
    "cover_image_url",
    "country",
)

#: Key inside ``custom_fields`` that lists the fields an admin edited by hand.
#: Entries are column names (``"title"``) or ``"custom_fields.<key>"``.
EDITED_FIELDS_KEY = "edited_fields"


def _slugify(value: str) -> str:
    return slugify(value)


def _parse_release_date(raw: str | None) -> date | None:
    if not raw:
        return None
    try:
        return date.fromisoformat(raw)
    except ValueError:
        # Never fabricate a date; drop unparseable values.
        return None


def _components_to_json(components) -> list[dict] | None:
    if not components:
        return None
    return [c.model_dump(exclude_none=True) for c in components]


def _dump_list(entries) -> list[dict] | None:
    if not entries:
        return None
    return [e.model_dump(exclude_none=True) for e in entries]


def _images_to_json(images) -> list[dict] | None:
    if not images:
        return None
    return [i.model_dump(exclude_none=True) for i in images]


def _barcode_fields(payload: CatalogItemPayload) -> dict:
    """Barcode columns carried by the payload; omitted when it has none."""
    codes = (payload.barcode, payload.ean, payload.upc, payload.isbn)
    canonical = next((c for c in map(normalize_barcode, codes) if c), None)
    if canonical is None:
        return {}
    return {
        "barcode": canonical,
        "ean": payload.ean,
        "upc": payload.upc,
        "isbn": payload.isbn,
    }


def merge_preserving_edits(existing: CatalogItem, fields: dict) -> dict:
    """Drop from ``fields`` whatever an admin edited by hand on ``existing``.

    * Columns listed in ``custom_fields.edited_fields`` are never overwritten.
    * ``custom_fields.<key>`` entries keep their current value.
    * Photos flagged ``manual`` survive a re-import (appended after the
      official ones); if the admin reordered/deleted official photos
      (``images`` in ``edited_fields``) the whole photo list is kept as is.
    """
    old_cf = dict(existing.custom_fields or {})
    edited = set(old_cf.get(EDITED_FIELDS_KEY) or [])
    out: dict = {}
    for key, value in fields.items():
        if key in edited or (key == "cover_image_url" and "images" in edited):
            continue
        if key == "custom_fields":
            merged = dict(value or {})
            for entry in edited:
                if entry.startswith("custom_fields."):
                    sub = entry.split(".", 1)[1]
                    if sub in old_cf:
                        merged[sub] = old_cf[sub]
                    else:
                        merged.pop(sub, None)
            if EDITED_FIELDS_KEY in old_cf:
                merged[EDITED_FIELDS_KEY] = old_cf[EDITED_FIELDS_KEY]
            out[key] = merged
        elif key == "images":
            manual = [i for i in (existing.images or []) if i.get("manual")]
            official = list(value or [])
            out[key] = (official + manual) or None
        else:
            out[key] = value
    return out


class CatalogImportService:
    """Imports a catalog envelope idempotently."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db
        #: Id of the catalog touched by the last ``execute`` (for follow-up jobs).
        self.last_catalog_id: str | None = None

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    async def preview(
        self, file_content: bytes, *, max_size: int = MAX_FILE_SIZE
    ) -> ImportPreview:
        envelope = self._parse_envelope(file_content, max_size)
        plan, _ = await self._plan(envelope, is_official=False)
        return plan

    async def execute(
        self,
        file_content: bytes,
        *,
        is_official: bool = False,
        max_size: int = MAX_FILE_SIZE,
    ) -> BatchImportResult:
        envelope = self._parse_envelope(file_content, max_size)
        plan, actions = await self._plan(envelope, is_official=is_official)

        created = updated = skipped = 0
        catalog_obj: Catalog | None = None
        for action in actions:
            op = action["op"]
            if op in ("create_sub_category", "create_main_category",
                      "create_catalog", "create_item"):
                self._db.add(action["obj"])
                if op == "create_item":
                    created += 1
            if op in ("create_catalog", "update_catalog"):
                catalog_obj = action["obj"]
            if op == "update_catalog":
                for k, v in action["fields"].items():
                    setattr(action["obj"], k, v)
            elif op == "update_item":
                for k, v in action["fields"].items():
                    setattr(action["obj"], k, v)
                updated += 1
            elif op == "skip":
                skipped += 1

        await self._db.commit()
        if catalog_obj is not None:
            catalog_obj.total_items = (
                await self._db.execute(
                    select(func.count())
                    .select_from(CatalogItem)
                    .where(CatalogItem.catalog_id == catalog_obj.id)
                )
            ).scalar_one()
            await self._db.commit()
            self.last_catalog_id = catalog_obj.id
        return BatchImportResult(
            created_count=created,
            updated_count=updated,
            skipped_count=skipped,
            error_count=len(plan.errors),
        )

    # ------------------------------------------------------------------
    # Parsing
    # ------------------------------------------------------------------

    def _parse_envelope(
        self, file_content: bytes, max_size: int = MAX_FILE_SIZE
    ) -> CatalogEnvelope:
        if len(file_content) > max_size:
            raise ValidationError(f"Import file exceeds the {max_size // (1024 * 1024)} MB limit")
        try:
            data = json.loads(file_content.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise ValidationError(f"Invalid JSON: {exc}") from exc
        if not isinstance(data, dict):
            raise ValidationError("Import payload must be a JSON object")
        if data.get("schema_version") not in SUPPORTED_VERSIONS:
            raise ValidationError(
                f"Unsupported schema_version: {data.get('schema_version')!r}"
            )
        if data.get("entity_type") != "catalog":
            raise ValidationError(
                "Only catalog envelopes are supported here "
                "(entity_type must be 'catalog')"
            )
        try:
            return CatalogEnvelope.model_validate(data)
        except PydanticValidationError as exc:
            raise ValidationError(f"Invalid catalog envelope: {exc}") from exc

    # ------------------------------------------------------------------
    # Planning
    # ------------------------------------------------------------------

    async def _plan(
        self, envelope: CatalogEnvelope, *, is_official: bool
    ) -> tuple[ImportPreview, list[dict]]:
        changes: list[ImportEntityChange] = []
        errors: list[ImportErrorEntry] = []
        actions: list[dict] = []
        to_create = to_update = to_skip = 0

        # Resolve or create the target sub-category.
        sub_category, sub_actions = await self._resolve_sub_category(
            envelope.catalog
        )
        actions.extend(sub_actions)

        # Resolve or create the catalog by natural key (sub_category, name).
        catalog, catalog_action, catalog_change = await self._resolve_catalog(
            envelope.catalog, sub_category, is_official=is_official
        )
        actions.append(catalog_action)
        if catalog_change is not None:
            changes.append(catalog_change)

        # Plan items by natural key (catalog, external_id) or (catalog, title, region).
        by_ext, by_title = await self._load_existing_items(catalog)
        for payload in envelope.items:
            existing_item = self._match_existing(by_ext, by_title, payload)

            fields = self._payload_to_fields(payload)
            if existing_item is None:
                new_item = CatalogItem(catalog=catalog, **fields)
                actions.append({"op": "create_item", "obj": new_item})
                changes.append(
                    ImportEntityChange(
                        entity_type="catalog_item",
                        identifier=payload.external_id or payload.title,
                        action="create",
                    )
                )
                to_create += 1
            elif self._item_needs_update(
                existing_item, merged := merge_preserving_edits(existing_item, fields)
            ):
                actions.append(
                    {"op": "update_item", "obj": existing_item,
                     "fields": merged}
                )
                changes.append(
                    ImportEntityChange(
                        entity_type="catalog_item",
                        identifier=payload.external_id or payload.title,
                        action="update",
                    )
                )
                to_update += 1
            else:
                actions.append({"op": "skip"})
                changes.append(
                    ImportEntityChange(
                        entity_type="catalog_item",
                        identifier=payload.external_id or payload.title,
                        action="skip",
                        reason="already present",
                    )
                )
                to_skip += 1

        preview = ImportPreview(
            schema_version=envelope.schema_version,
            to_create=to_create,
            to_update=to_update,
            to_skip=to_skip,
            changes=changes,
            errors=errors,
        )
        return preview, actions

    # ------------------------------------------------------------------
    # Resolution helpers
    # ------------------------------------------------------------------

    async def _resolve_sub_category(
        self, meta: CatalogMeta
    ) -> tuple[SubCategory, list[dict]]:
        actions: list[dict] = []
        target = meta.target_sub_category

        main = (
            await self._db.execute(
                select(MainCategory).where(
                    MainCategory.name == target.category
                )
            )
        ).scalar_one_or_none()
        main_is_new = main is None
        if main is None:
            main = MainCategory(
                name=target.category, slug=_slugify(target.category)
            )
            actions.append({"op": "create_main_category", "obj": main})

        # Only look for an existing sub-category when the parent already
        # existed; a brand-new main category can have no children yet, and
        # querying against an unflushed parent (no id) fails.
        sub = None
        if not main_is_new:
            sub = (
                await self._db.execute(
                    select(SubCategory).where(
                        SubCategory.name == target.sub_category,
                        SubCategory.main_category_id == main.id,
                    )
                )
            ).scalar_one_or_none()
        if sub is None:
            sub = SubCategory(
                name=target.sub_category,
                slug=_slugify(target.sub_category),
                main_category=main,
            )
            actions.append({"op": "create_sub_category", "obj": sub})

        return sub, actions

    async def _resolve_catalog(
        self, meta: CatalogMeta, sub_category: SubCategory, *,
        is_official: bool,
    ) -> tuple[Catalog, dict, ImportEntityChange | None]:
        existing = None
        if sub_category.id is not None:
            existing = (
                await self._db.execute(
                    select(Catalog).where(
                        Catalog.sub_category_id == sub_category.id,
                        Catalog.name == meta.name,
                    )
                )
            ).scalar_one_or_none()

        meta_fields = {
            "version": meta.version,
            "source_type": meta.source_type,
            "source_name": meta.source_name,
            "source_url": meta.source_url,
            "description": meta.description,
            "is_official": is_official,
            "kind": meta.kind,
            "brand": meta.brand,
            "platform": meta.platform,
            "media": meta.media,
            "components": _components_to_json(meta.components),
            "sources": _dump_list(meta.sources),
        }

        if existing is None:
            catalog = Catalog(
                name=meta.name,
                sub_category=sub_category,
                **meta_fields,
            )
            change = ImportEntityChange(
                entity_type="catalog", identifier=meta.name, action="create"
            )
            return catalog, {"op": "create_catalog", "obj": catalog}, change

        return (
            existing,
            {"op": "update_catalog", "obj": existing, "fields": meta_fields},
            ImportEntityChange(
                entity_type="catalog", identifier=meta.name, action="update"
            ),
        )

    async def _load_existing_items(
        self, catalog: Catalog
    ) -> tuple[dict[str, CatalogItem], dict[tuple[str, str | None], CatalogItem]]:
        """Load the catalog's items once (instead of one query per payload item)."""
        by_ext: dict[str, CatalogItem] = {}
        by_title: dict[tuple[str, str | None], CatalogItem] = {}
        # A freshly-created catalog has no persisted id yet -> no existing items.
        if catalog.id is None:
            return by_ext, by_title
        result = await self._db.execute(
            select(CatalogItem).where(CatalogItem.catalog_id == catalog.id)
        )
        for item in result.scalars():
            ext = (item.custom_fields or {}).get("external_id")
            if ext:
                by_ext.setdefault(ext, item)
            by_title.setdefault((item.title, item.region), item)
        return by_ext, by_title

    @staticmethod
    def _match_existing(
        by_ext: dict[str, CatalogItem],
        by_title: dict[tuple[str, str | None], CatalogItem],
        payload: CatalogItemPayload,
    ) -> CatalogItem | None:
        if payload.external_id:
            return by_ext.get(payload.external_id)
        if payload.region is not None:
            return by_title.get((payload.title, payload.region))
        for (title, _region), item in by_title.items():  # pragma: no cover - rare
            if title == payload.title:
                return item
        return None

    # ------------------------------------------------------------------
    # Field mapping
    # ------------------------------------------------------------------

    def _payload_to_fields(self, payload: CatalogItemPayload) -> dict:
        fields: dict = {}
        for name in _ITEM_DIRECT_FIELDS:
            fields[name] = getattr(payload, name)
        fields["release_date"] = _parse_release_date(payload.release_date)
        fields["release_year"] = payload.release_year or (
            fields["release_date"].year if fields["release_date"] else None
        )
        images = _images_to_json(payload.images)
        fields["images"] = images
        fields["components"] = _components_to_json(payload.components)
        fields["sources"] = _dump_list(payload.sources)
        fields["external_links"] = _dump_list(payload.external_links)
        if images and not fields.get("cover_image_url"):
            fields["cover_image_url"] = images[0]["url"]

        custom = dict(payload.custom_fields or {})
        if payload.external_id:
            custom.setdefault("external_id", payload.external_id)
        # Array columns (text[] in PG) are kept in jsonb custom_fields to avoid
        # the ORM JSON vs native-array datatype mismatch on PostgreSQL.
        if payload.alternate_titles:
            custom.setdefault("alternate_titles", payload.alternate_titles)
        if payload.language_codes:
            custom.setdefault("language_codes", payload.language_codes)
        fields["custom_fields"] = custom
        fields.update(_barcode_fields(payload))
        return fields

    def _item_needs_update(
        self, item: CatalogItem, fields: dict
    ) -> bool:
        for key, value in fields.items():
            if getattr(item, key) != value:
                return True
        return False
