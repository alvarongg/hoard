"""Virtual shelf: a flat, ordered, pageable list of owned copies for spines/covers.

The list is grouped by location / platform / kind on the server so the client can
virtualize thousands of entries and derive group headers from consecutive rows.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import case, func, literal_column, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import Catalog, CatalogItem
from api.models.collection import CollectionItem, membership_filter
from api.models.image import ItemImage
from api.services.cover_resolver import apply_covers
from api.services.location_service import LocationService
from core.text_search import escape_like, tokenize

GROUPS = ("none", "location", "platform", "kind", "condition")
SORTS = ("title", "year", "acquired", "recent")
MAX_PAGE_SIZE = 500
UNASSIGNED = ""

_TITLE = func.coalesce(CollectionItem.title_override, CatalogItem.title)
_GROUP_EXPR = {
    "platform": func.coalesce(Catalog.platform, UNASSIGNED),
    "kind": func.coalesce(Catalog.kind, UNASSIGNED),
    "condition": func.coalesce(CollectionItem.condition, UNASSIGNED),
}
_PHOTO = (
    select(ItemImage.file_path)
    .where(ItemImage.collection_item_id == CollectionItem.id)
    .order_by(ItemImage.is_primary.desc(), ItemImage.sort_order.asc())
    .limit(1)
    .correlate(CollectionItem)
    .scalar_subquery()
)


def location_expr(paths: dict[str, str]):
    """SQL expression: tree path of ``location_id``, else the legacy free-text, else ``""``.

    Single source of truth for "where is this copy": the structured location wins and the
    legacy ``storage_location`` text is only a fallback for items never moved into the tree.
    """
    legacy = func.coalesce(func.nullif(CollectionItem.storage_location, ""), UNASSIGNED)
    if not paths:
        return legacy
    by_tree = case(*[(CollectionItem.location_id == k, v) for k, v in paths.items()], else_=None)
    return func.coalesce(by_tree, legacy)


def _order(sort: str) -> list:
    if sort == "year":
        return [CatalogItem.release_year.asc().nulls_last(), func.lower(_TITLE)]
    if sort == "acquired":
        acquired = func.coalesce(CollectionItem.acquisition_date, CollectionItem.purchase_date)
        return [acquired.desc().nulls_last(), func.lower(_TITLE)]
    if sort == "recent":
        return [CollectionItem.created_at.desc()]
    return [func.lower(_TITLE)]


class ShelfService:
    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    def _where(self, collection_id: str, q: str | None) -> list:
        conds = [membership_filter(collection_id)]
        conds += [
            CatalogItem.search_text.like(f"%{escape_like(t)}%", escape="\\") for t in tokenize(q)
        ]
        return conds

    def _from(self, stmt):
        return (
            stmt.select_from(CollectionItem)
            .join(CatalogItem, CatalogItem.id == CollectionItem.catalog_item_id)
            .join(Catalog, Catalog.id == CatalogItem.catalog_id)
        )

    async def shelf(
        self,
        collection_id: str,
        *,
        group_by: str = "none",
        sort: str = "title",
        q: str | None = None,
        skip: int = 0,
        limit: int = 200,
    ) -> dict[str, Any]:
        group_by = group_by if group_by in GROUPS else "none"
        sort = sort if sort in SORTS else "title"
        limit = max(1, min(MAX_PAGE_SIZE, limit))
        conds = self._where(collection_id, q)
        location = location_expr(await self._location_paths())
        group = location if group_by == "location" else _GROUP_EXPR.get(group_by)
        cols = [
            CollectionItem.id, _TITLE.label("title"), Catalog.platform, Catalog.kind,
            CatalogItem.release_year, CollectionItem.condition,
            location, CatalogItem.cover_image_url,
            _PHOTO.label("photo_path"), CatalogItem.images,
        ]
        if group is not None:
            cols.append(group.label("group"))
        order = [group.asc()] if group is not None else []
        rows = (
            await self._db.execute(
                self._from(select(*cols))
                .where(*conds)
                .order_by(*order, *_order(sort), CollectionItem.id)
                .offset(skip).limit(limit)
            )
        ).all()
        total = (
            await self._db.execute(self._from(select(func.count(CollectionItem.id))).where(*conds))
        ).scalar_one()
        items = [self._item(r, group is not None) for r in rows]
        await apply_covers(self._db, items, {r[0]: (r[7], r[9]) for r in rows})
        return {
            "items": items,
            "total": total, "skip": skip, "limit": limit,
            "group_by": group_by, "sort": sort,
            "groups": await self._groups(conds, group),
        }

    async def _location_paths(self) -> dict[str, str]:
        tree = await LocationService(self._db).tree()
        return {loc_id: tree.path(loc_id) or "" for loc_id in tree.by_id}

    async def _groups(self, conds: list, group) -> list[dict[str, Any]]:
        if group is None:
            return []
        rows = (
            await self._db.execute(
                self._from(select(group.label("g"), func.count(CollectionItem.id)))
                .where(*conds).group_by(literal_column("g")).order_by(literal_column("g"))
            )
        ).all()
        return [{"label": r[0], "count": r[1]} for r in rows]

    @staticmethod
    def _item(r: Any, grouped: bool) -> dict[str, Any]:
        return {
            "id": r[0], "title": r[1], "platform": r[2], "kind": r[3], "year": r[4],
            "condition": r[5], "location": r[6], "cover_url": r[7], "photo_path": r[8],
            "group": r[10] if grouped else None,
        }
