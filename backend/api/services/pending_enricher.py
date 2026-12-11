"""Describe the entity behind each pending so the UI can show what it refers to.

One batched query per entity type (no N+1).
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from api.models.catalog import Catalog, CatalogItem
from api.models.collection import Collection, CollectionItem
from api.models.pending import PendingCompletion
from api.models.supplier import Supplier
from api.schemas.pending import PendingEntityInfo, PendingResponse
from api.services.cover_resolver import CoverResolver

InfoMap = dict[tuple[str, str], PendingEntityInfo]


def _text(value: object) -> str | None:
    return None if value is None or value == "" else str(value)


def _values(entity: object, fields: Iterable[str]) -> dict[str, str | None]:
    return {f: _text(getattr(entity, f, None)) for f in fields}


def _fields_for(pendings: list[PendingCompletion], kind: str, eid: str) -> list[str]:
    return [
        f
        for p in pendings
        if p.entity_type == kind and str(p.entity_id) == eid
        for f in p.missing_fields
    ]


class PendingEnricher:
    """Attaches an ``entity`` description to pending records."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def enrich(self, pendings: list[PendingCompletion]) -> list[PendingResponse]:
        """Return responses with the entity info resolved in batch."""
        ids: dict[str, set[str]] = defaultdict(set)
        for p in pendings:
            ids[p.entity_type].add(str(p.entity_id))
        infos: InfoMap = {}
        infos.update(await self._suppliers(ids["supplier"], pendings))
        infos.update(await self._catalogs(ids["catalog"], pendings))
        infos.update(await self._catalog_items(ids["catalog_item"], pendings))
        infos.update(await self._collection_items(ids["collection_item"], pendings))
        out: list[PendingResponse] = []
        for p in pendings:
            resp = PendingResponse.model_validate(p)
            resp.entity = infos.get((p.entity_type, str(p.entity_id))) or PendingEntityInfo(
                exists=False
            )
            out.append(resp)
        return out

    async def _suppliers(self, ids: set[str], pendings: list[PendingCompletion]) -> InfoMap:
        if not ids:
            return {}
        rows = (await self._db.execute(select(Supplier).where(Supplier.id.in_(ids)))).scalars()
        return {
            ("supplier", str(s.id)): PendingEntityInfo(
                title=s.name,
                subtitle=_text(s.type),
                current_values=_values(s, _fields_for(pendings, "supplier", str(s.id))),
            )
            for s in rows
        }

    async def _catalogs(self, ids: set[str], pendings: list[PendingCompletion]) -> InfoMap:
        if not ids:
            return {}
        stmt = (
            select(Catalog).where(Catalog.id.in_(ids)).options(selectinload(Catalog.sub_category))
        )
        return {
            ("catalog", str(c.id)): PendingEntityInfo(
                title=c.name,
                catalog_id=str(c.id),
                catalog_name=c.name,
                sub_category_name=c.sub_category.name if c.sub_category else None,
                current_values=_values(c, _fields_for(pendings, "catalog", str(c.id))),
            )
            for c in (await self._db.execute(stmt)).scalars()
        }

    async def _catalog_items(self, ids: set[str], pendings: list[PendingCompletion]) -> InfoMap:
        if not ids:
            return {}
        stmt = (
            select(CatalogItem)
            .where(CatalogItem.id.in_(ids))
            .options(selectinload(CatalogItem.catalog).selectinload(Catalog.sub_category))
        )
        items = list((await self._db.execute(stmt)).scalars())
        covers = await CoverResolver(self._db).resolve_items(items)
        owners = await self._owners({str(i.id) for i in items})
        return {
            ("catalog_item", str(i.id)): self._item_info(
                i, covers.get(str(i.id)), owners.get(str(i.id)), pendings
            )
            for i in items
        }

    @staticmethod
    def _item_info(item, cover, owner, pendings) -> PendingEntityInfo:
        cat = item.catalog
        return PendingEntityInfo(
            title=item.title,
            subtitle=_text(item.subtitle),
            cover_url=cover.url if cover else None,
            cover_fallback_url=cover.fallback_url if cover else None,
            catalog_id=str(item.catalog_id),
            catalog_name=cat.name if cat else None,
            sub_category_name=cat.sub_category.name if cat and cat.sub_category else None,
            year=item.release_date.year if item.release_date else None,
            region=_text(item.region),
            collection_id=owner[0] if owner else None,
            collection_name=owner[1] if owner else None,
            collection_item_id=owner[2] if owner else None,
            current_values=_values(item, _fields_for(pendings, "catalog_item", str(item.id))),
        )

    async def _collection_items(self, ids: set[str], pendings: list[PendingCompletion]) -> InfoMap:
        if not ids:
            return {}
        stmt = (
            select(CollectionItem)
            .where(CollectionItem.id.in_(ids))
            .options(selectinload(CollectionItem.catalog_item))
        )
        rows = list((await self._db.execute(stmt)).scalars())
        names = await self._collection_names({str(r.collection_id) for r in rows})
        return {
            ("collection_item", str(ci.id)): PendingEntityInfo(
                title=ci.title_override or (ci.catalog_item.title if ci.catalog_item else None),
                collection_id=str(ci.collection_id),
                collection_name=names.get(str(ci.collection_id)),
                collection_item_id=str(ci.id),
                current_values=_values(ci, _fields_for(pendings, "collection_item", str(ci.id))),
            )
            for ci in rows
        }

    async def _collection_names(self, ids: set[str]) -> dict[str, str]:
        if not ids:
            return {}
        rows = await self._db.execute(
            select(Collection.id, Collection.name).where(Collection.id.in_(ids))
        )
        return {str(i): n for i, n in rows.all()}

    async def _owners(self, catalog_item_ids: set[str]) -> dict[str, tuple[str, str, str]]:
        """First owning collection item per catalog item (one query)."""
        if not catalog_item_ids:
            return {}
        stmt = (
            select(
                CollectionItem.catalog_item_id,
                CollectionItem.id,
                Collection.id,
                Collection.name,
            )
            .join(Collection, Collection.id == CollectionItem.collection_id)
            .where(CollectionItem.catalog_item_id.in_(catalog_item_ids))
            .order_by(CollectionItem.created_at)
        )
        owners: dict[str, tuple[str, str, str]] = {}
        for cat_item_id, item_id, col_id, col_name in (await self._db.execute(stmt)).all():
            owners.setdefault(str(cat_item_id), (str(col_id), col_name, str(item_id)))
        return owners
