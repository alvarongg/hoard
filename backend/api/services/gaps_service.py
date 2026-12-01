"""Collection gaps: which catalog items a collection is still missing.

A "set" here is a catalog (the unit a collection is linked to). For every catalog
of a collection the service reports completeness, what is missing and what it
would cost to complete it (latest USD price of each missing item, loose copies
preferred as the cheapest way to fill a gap).
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import Catalog, CatalogItem
from api.models.collection import CollectionItem, membership_filter
from api.models.price_history import CatalogPriceHistory
from api.models.wishlist import WishlistItem
from api.services.collection_catalog_service import resolve_catalog_ids
from api.services.cover_resolver import apply_covers
from core.text_search import escape_like, tokenize

SORTS = ("title", "price_asc", "price_desc", "year", "priority")
MAX_PAGE_SIZE = 200
PREFERRED_CONDITION = "loose"

_LATEST_PRICE = (
    select(CatalogPriceHistory.price)
    .where(
        CatalogPriceHistory.catalog_item_id == CatalogItem.id,
        CatalogPriceHistory.currency == "USD",
    )
    .order_by(
        case((CatalogPriceHistory.condition == PREFERRED_CONDITION, 0), else_=1),
        CatalogPriceHistory.price_date.desc(),
    )
    .limit(1)
    .correlate(CatalogItem)
    .scalar_subquery()
)


def _owned_ids(collection_id: str):
    return select(CollectionItem.catalog_item_id).where(membership_filter(collection_id))


def _percent(owned: int, total: int) -> float:
    return round(owned * 100.0 / total, 1) if total else 100.0


class GapsService:
    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def overview(self, collection_id: str) -> dict[str, Any]:
        """Completeness per catalog plus collection totals."""
        catalog_ids = await resolve_catalog_ids(self._db, collection_id)
        if not catalog_ids:
            return {"collection_id": collection_id, "catalogs": [], "totals": _totals([])}
        owned = _owned_ids(collection_id)
        is_owned = CatalogItem.id.in_(owned)
        rows = (
            await self._db.execute(
                select(
                    Catalog.id, Catalog.name, Catalog.kind, Catalog.platform,
                    func.count(CatalogItem.id),
                    func.sum(case((is_owned, 1), else_=0)),
                    func.sum(case((is_owned, 0), else_=_LATEST_PRICE)),
                    func.sum(case((is_owned, 0), (_LATEST_PRICE.is_(None), 0), else_=1)),
                )
                .select_from(Catalog)
                .join(CatalogItem, CatalogItem.catalog_id == Catalog.id)
                .where(Catalog.id.in_(catalog_ids))
                .group_by(Catalog.id, Catalog.name, Catalog.kind, Catalog.platform)
                .order_by(Catalog.name)
            )
        ).all()
        wished = await self._wishlist_counts(collection_id)
        catalogs = [
            {
                "catalog_id": r[0], "name": r[1], "kind": r[2], "platform": r[3],
                "total": r[4], "owned": int(r[5] or 0), "missing": r[4] - int(r[5] or 0),
                "percent": _percent(int(r[5] or 0), r[4]),
                "estimated_cost_usd": round(float(r[6] or 0), 2),
                "priced_missing": int(r[7] or 0),
                "wishlisted": wished.get(r[0], 0),
            }
            for r in rows
        ]
        return {"collection_id": collection_id, "catalogs": catalogs, "totals": _totals(catalogs)}

    async def missing(
        self,
        collection_id: str,
        catalog_id: str,
        *,
        sort: str = "title",
        q: str | None = None,
        skip: int = 0,
        limit: int = 48,
    ) -> dict[str, Any]:
        """Items of ``catalog_id`` the collection does not hold, with price and priority."""
        catalog_ids = await resolve_catalog_ids(self._db, collection_id)
        if catalog_id not in catalog_ids:
            return {"items": [], "total": 0, "estimated_cost_usd": 0.0, "skip": skip,
                    "limit": limit}
        limit = max(1, min(MAX_PAGE_SIZE, limit))
        conds = [
            CatalogItem.catalog_id == catalog_id,
            CatalogItem.id.not_in(_owned_ids(collection_id)),
        ]
        conds += [
            CatalogItem.search_text.like(f"%{escape_like(t)}%", escape="\\")
            for t in tokenize(q)
        ]
        price = _LATEST_PRICE.label("price")
        total, cost = (
            await self._db.execute(
                select(func.count(CatalogItem.id), func.sum(_LATEST_PRICE)).where(*conds)
            )
        ).one()
        wished = await self._wishlist_map(collection_id)
        rows = (
            await self._db.execute(
                select(
                    CatalogItem.id, CatalogItem.title, CatalogItem.region,
                    CatalogItem.release_year, CatalogItem.cover_image_url, price,
                    CatalogItem.images,
                )
                .where(*conds)
                .order_by(*self._order(sort, wished), CatalogItem.title, CatalogItem.id)
                .offset(skip).limit(limit)
            )
        ).all()
        items = [self._row(r, wished) for r in rows]
        await apply_covers(self._db, items, {r[0]: (r[4], r[6]) for r in rows})
        return {
            "items": items, "total": total, "skip": skip, "limit": limit,
            "estimated_cost_usd": round(float(cost or 0), 2),
        }

    @staticmethod
    def _order(sort: str, wished: dict[str, tuple[str, int]]) -> list:
        if sort == "price_asc":
            return [_LATEST_PRICE.asc().nulls_last()]
        if sort == "price_desc":
            return [_LATEST_PRICE.desc().nulls_last()]
        if sort == "year":
            return [CatalogItem.release_year.asc().nulls_last()]
        if sort == "priority" and wished:
            ids = list(wished)
            boost = case(
                *[(CatalogItem.id == i, -wished[i][1]) for i in ids[:500]], else_=1
            )
            return [boost]
        return []

    @staticmethod
    def _row(r: Any, wished: dict[str, tuple[str, int]]) -> dict[str, Any]:
        wish = wished.get(str(r[0]))
        return {
            "id": r[0], "title": r[1], "region": r[2], "release_year": r[3],
            "cover_url": r[4],
            "price_usd": float(r[5]) if r[5] is not None else None,
            "in_wishlist": wish is not None,
            "wishlist_item_id": wish[0] if wish else None,
            "priority": wish[1] if wish else None,
        }

    async def _wishlist_map(self, collection_id: str) -> dict[str, tuple[str, int]]:
        rows = (
            await self._db.execute(
                select(WishlistItem.catalog_item_id, WishlistItem.id, WishlistItem.priority)
                .where(
                    WishlistItem.collection_id == collection_id,
                    WishlistItem.is_active.is_(True),
                    WishlistItem.is_acquired.is_(False),
                )
            )
        ).all()
        return {str(r[0]): (str(r[1]), int(r[2] or 3)) for r in rows}

    async def _wishlist_counts(self, collection_id: str) -> dict[str, int]:
        rows = (
            await self._db.execute(
                select(CatalogItem.catalog_id, func.count(WishlistItem.id))
                .join(WishlistItem, WishlistItem.catalog_item_id == CatalogItem.id)
                .where(
                    WishlistItem.collection_id == collection_id,
                    WishlistItem.is_active.is_(True),
                    WishlistItem.is_acquired.is_(False),
                )
                .group_by(CatalogItem.catalog_id)
            )
        ).all()
        return {r[0]: r[1] for r in rows}


def _totals(catalogs: list[dict[str, Any]]) -> dict[str, Any]:
    total = sum(c["total"] for c in catalogs)
    owned = sum(c["owned"] for c in catalogs)
    return {
        "total": total, "owned": owned, "missing": total - owned,
        "percent": _percent(owned, total),
        "estimated_cost_usd": round(sum(c["estimated_cost_usd"] for c in catalogs), 2),
    }
