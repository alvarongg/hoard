"""Search across the copies the user owns (every collection, memberships included)."""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import date
from typing import Any

from sqlalchemy import Text, and_, case, cast, distinct, exists, func, or_, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import (
    Collection,
    CollectionItem,
    CollectionItemMembership,
    membership_filter,
)
from api.models.image import ItemImage
from api.models.supplier import Supplier
from api.services.cover_resolver import CoverResolver
from api.services.valuation_service import Valuation, as_date
from core.text_search import correct_tokens, highlight_ranges, tokenize, vocabulary

SORTS = ("relevance", "recent", "title", "value", "paid", "change", "acquired")
VALUE_SORTS = {"value", "paid", "change"}
MAX_PAGE_SIZE = 100
VOCABULARY_SAMPLE = 20000

FACETS = (
    "collection",
    "kind",
    "platform",
    "region",
    "condition",
    "parts",
    "authenticity",
    "source",
)


@dataclass
class SearchParams:
    q: str | None = None
    collection_ids: list[str] = field(default_factory=list)
    kinds: list[str] = field(default_factory=list)
    platforms: list[str] = field(default_factory=list)
    regions: list[str] = field(default_factory=list)
    countries: list[str] = field(default_factory=list)
    year_min: int | None = None
    year_max: int | None = None
    conditions: list[str] = field(default_factory=list)
    parts: list[str] = field(default_factory=list)
    authenticity: list[str] = field(default_factory=list)
    to_complete: bool | None = None
    to_improve: bool | None = None
    sources: list[str] = field(default_factory=list)
    paid_min: float | None = None
    paid_max: float | None = None
    value_min: float | None = None
    value_max: float | None = None
    acquired_from: date | None = None
    acquired_to: date | None = None
    has_photos: bool | None = None
    has_price: bool | None = None
    tags: list[str] = field(default_factory=list)
    #: Resolved from ``tags`` by ``search`` (item ids holding every tag).
    tag_item_ids: list[str] | None = None
    #: token -> spelling variants, filled by the service when the query needs typo tolerance.
    expanded: dict[str, list[str]] = field(default_factory=dict)
    sort: str = "recent"
    page: int = 1
    page_size: int = 24

    @property
    def needs_valuation(self) -> bool:
        return self.sort in VALUE_SORTS or any(
            v is not None for v in (self.paid_min, self.paid_max, self.value_min, self.value_max)
        )


_PURCHASE_SOURCE = func.coalesce(Supplier.name, CollectionItem.acquisition_source)
_REGION = func.coalesce(CollectionItem.region, CatalogItem.region)
_COUNTRY = func.coalesce(CollectionItem.country_of_origin, CatalogItem.country)
_ACQUIRED = func.coalesce(CollectionItem.acquisition_date, CollectionItem.purchase_date)
_DISPLAY_TITLE = func.coalesce(CollectionItem.title_override, CatalogItem.title)


def _from(stmt):
    return (
        stmt.select_from(CollectionItem)
        .join(CatalogItem, CatalogItem.id == CollectionItem.catalog_item_id)
        .join(Catalog, Catalog.id == CatalogItem.catalog_id)
        .outerjoin(Supplier, Supplier.id == CollectionItem.supplier_id)
    )


def _like_escape(token: str) -> str:
    return token.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _conditions(p: SearchParams, exclude: str | None = None) -> list[Any]:
    out: list[Any] = []
    if p.q:
        for raw in p.q.split():
            token = (tokenize(raw) or [raw.lower()])[0]
            like = f"%{_like_escape(raw)}%"
            folded = [
                CatalogItem.search_text.like(f"%{_like_escape(v)}%", escape="\\")
                for v in p.expanded.get(token, [token])
            ]
            out.append(
                or_(
                    *folded,
                    CollectionItem.title_override.ilike(like, escape="\\"),
                    CatalogItem.title.ilike(like, escape="\\"),
                    CatalogItem.subtitle.ilike(like, escape="\\"),
                    CatalogItem.version_name.ilike(like, escape="\\"),
                    CatalogItem.variation.ilike(like, escape="\\"),
                    CollectionItem.variant_description.ilike(like, escape="\\"),
                    CollectionItem.notes.ilike(like, escape="\\"),
                    CollectionItem.serial_number.ilike(like, escape="\\"),
                    CollectionItem.lot_number.ilike(like, escape="\\"),
                    Catalog.name.ilike(like, escape="\\"),
                    cast(CollectionItem.tags, Text).ilike(like, escape="\\"),
                )
            )
    if p.collection_ids and exclude != "collection":
        out.append(or_(*(membership_filter(c) for c in p.collection_ids)))
    if p.kinds and exclude != "kind":
        out.append(Catalog.kind.in_(p.kinds))
    if p.platforms and exclude != "platform":
        out.append(Catalog.platform.in_(p.platforms))
    if p.regions and exclude != "region":
        out.append(_REGION.in_(p.regions))
    if p.countries:
        out.append(_COUNTRY.in_(p.countries))
    if p.year_min is not None:
        out.append(CatalogItem.release_year >= p.year_min)
    if p.year_max is not None:
        out.append(CatalogItem.release_year <= p.year_max)
    if p.conditions and exclude != "condition":
        out.append(CollectionItem.condition.in_(p.conditions))
    if p.parts and exclude != "parts":
        out.append(CollectionItem.parts_summary["code"].as_string().in_(p.parts))
    if p.authenticity and exclude != "authenticity":
        out.append(CollectionItem.authenticity.in_(p.authenticity))
    if p.to_complete is not None:
        out.append(CollectionItem.to_complete.is_(p.to_complete))
    if p.to_improve is not None:
        out.append(CollectionItem.to_improve.is_(p.to_improve))
    if p.sources and exclude != "source":
        out.append(_PURCHASE_SOURCE.in_(p.sources))
    if p.acquired_from is not None:
        out.append(_ACQUIRED >= p.acquired_from)
    if p.acquired_to is not None:
        out.append(_ACQUIRED <= p.acquired_to)
    if p.has_photos is not None:
        has = exists().where(ItemImage.collection_item_id == CollectionItem.id)
        out.append(has if p.has_photos else ~has)
    if p.has_price is not None:
        price = CollectionItem.purchase_price.is_not(None)
        out.append(price if p.has_price else ~price)
    if p.tag_item_ids is not None:
        out.append(CollectionItem.id.in_(p.tag_item_ids))
    return out


def _order(sort: str, q: str | None = None):
    if sort == "relevance" and tokenize(q):
        phrase = _like_escape(" ".join(tokenize(q)))
        bucket = case(
            (CatalogItem.search_text.like(f"{phrase}%", escape="\\"), 0),
            (CatalogItem.search_text.like(f"% {phrase}%", escape="\\"), 1),
            else_=2,
        )
        return [bucket, func.lower(_DISPLAY_TITLE), CollectionItem.id]
    if sort == "title":
        return [func.lower(_DISPLAY_TITLE), CollectionItem.id]
    if sort == "acquired":
        return [_ACQUIRED.desc().nulls_last(), CollectionItem.id]
    return [CollectionItem.created_at.desc(), CollectionItem.id]


class CollectionSearchService:
    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def search(self, p: SearchParams) -> dict[str, Any]:
        p.page = max(1, p.page)
        p.page_size = max(1, min(MAX_PAGE_SIZE, p.page_size))
        sort = p.sort if p.sort in SORTS else "recent"
        p.sort = sort
        if p.tags:
            p.tag_item_ids = await self._ids_with_tags(p.tags)
        fuzzy = await self._widen_if_empty(p)
        conds = _conditions(p)
        valuation: Valuation | None = None
        if p.needs_valuation:
            rows = list(
                (
                    await self._db.execute(
                        _from(select(CollectionItem))
                        .where(and_(true(), *conds))
                        .order_by(*_order("recent"))
                    )
                ).scalars()
            )
            valuation = await Valuation.load(self._db, rows)
            rows = self._filter_values(rows, valuation, p)
            rows = self._sort_values(rows, valuation, p)
            total = len(rows)
            page_rows = rows[(p.page - 1) * p.page_size : p.page * p.page_size]
        else:
            total = (
                await self._db.execute(
                    _from(select(func.count(CollectionItem.id))).where(and_(true(), *conds))
                )
            ).scalar_one()
            page_rows = list(
                (
                    await self._db.execute(
                        _from(select(CollectionItem))
                        .where(and_(true(), *conds))
                        .order_by(*_order(sort, p.q))
                        .limit(p.page_size)
                        .offset((p.page - 1) * p.page_size)
                    )
                ).scalars()
            )
            valuation = await Valuation.load(self._db, page_rows)
        items = await self._serialize(page_rows, valuation)
        words = {w for t in tokenize(p.q) for w in p.expanded.get(t, [t])}
        for item in items:
            item["highlight"] = {"title": highlight_ranges(item["title"], words)}
        return {
            "fuzzy": fuzzy,
            "items": items,
            "total": total,
            "page": p.page,
            "page_size": p.page_size,
            "pages": max(1, math.ceil(total / p.page_size)),
            "sort": sort,
            "facets": await self._facets(p),
        }

    async def _widen_if_empty(self, p: SearchParams) -> bool:
        """Typo tolerance: with no hits, map tokens to close words of the owned titles."""
        p.expanded = {}
        tokens = tokenize(p.q)
        if not tokens:
            return False
        count = (
            await self._db.execute(
                _from(select(func.count(CollectionItem.id))).where(and_(true(), *_conditions(p)))
            )
        ).scalar_one()
        if count:
            return False
        base = SearchParams(**{**p.__dict__, "q": None, "expanded": {}})
        texts = (
            await self._db.execute(
                _from(select(CatalogItem.search_text))
                .where(and_(true(), *_conditions(base)))
                .limit(VOCABULARY_SAMPLE)
            )
        ).scalars()
        fixed = correct_tokens(tokens, vocabulary(texts))
        p.expanded = {t: v for t, v in fixed.items() if v != [t]}
        return bool(p.expanded)

    # -- value filters / sort (Python: needs FX and price history) ------------

    async def _ids_with_tags(self, tags: list[str]) -> list[str]:
        """Ids of the copies carrying every tag (case-insensitive)."""
        wanted = {t.strip().lower() for t in tags if t.strip()}
        rows = await self._db.execute(
            select(CollectionItem.id, CollectionItem.tags).where(CollectionItem.tags.is_not(None))
        )
        return [
            item_id
            for item_id, item_tags in rows.all()
            if wanted <= {str(t).lower() for t in (item_tags or [])}
        ]

    @staticmethod
    def _filter_values(
        rows: list[CollectionItem], v: Valuation, p: SearchParams
    ) -> list[CollectionItem]:
        def keep(item: CollectionItem) -> bool:
            if p.paid_min is not None or p.paid_max is not None:
                paid = v.paid_usd(item)
                if paid is None:
                    return False
                if p.paid_min is not None and paid < p.paid_min:
                    return False
                if p.paid_max is not None and paid > p.paid_max:
                    return False
            if p.value_min is not None or p.value_max is not None:
                value = v.value(item).usd
                if value is None:
                    return False
                if p.value_min is not None and value < p.value_min:
                    return False
                if p.value_max is not None and value > p.value_max:
                    return False
            return True

        return [r for r in rows if keep(r)]

    @staticmethod
    def _sort_values(
        rows: list[CollectionItem], v: Valuation, p: SearchParams
    ) -> list[CollectionItem]:
        if p.sort == "value":
            key = lambda i: v.value(i).usd  # noqa: E731
        elif p.sort == "paid":
            key = lambda i: v.paid_usd(i)  # noqa: E731
        elif p.sort == "change":
            key = lambda i: _change_pct(v.paid_usd(i), v.value(i).usd)  # noqa: E731
        else:
            return rows
        known = [r for r in rows if key(r) is not None]
        unknown = [r for r in rows if key(r) is None]
        known.sort(key=key, reverse=True)
        return known + unknown

    # -- serialization --------------------------------------------------------

    async def _serialize(self, rows: list[CollectionItem], v: Valuation) -> list[dict[str, Any]]:
        if not rows:
            return []
        ids = [r.id for r in rows]
        cat_ids = sorted({r.catalog_item_id for r in rows})
        cat = {
            ci.id: (ci, c, sub, main)
            for ci, c, sub, main in (
                await self._db.execute(
                    select(CatalogItem, Catalog, SubCategory.name, MainCategory.name)
                    .join(Catalog, Catalog.id == CatalogItem.catalog_id)
                    .outerjoin(SubCategory, SubCategory.id == Catalog.sub_category_id)
                    .outerjoin(MainCategory, MainCategory.id == SubCategory.main_category_id)
                    .where(CatalogItem.id.in_(cat_ids))
                )
            ).all()
        }
        covers = await CoverResolver(self._db).resolve(
            {k: (v[0].cover_image_url, v[0].images) for k, v in cat.items()}
        )
        members: dict[str, set[str]] = {r.id: {r.collection_id} for r in rows}
        for item_id, coll_id in (
            await self._db.execute(
                select(
                    CollectionItemMembership.collection_item_id,
                    CollectionItemMembership.collection_id,
                ).where(CollectionItemMembership.collection_item_id.in_(ids))
            )
        ).all():
            members[item_id].add(coll_id)
        names = {
            cid: name
            for cid, name in (
                await self._db.execute(
                    select(Collection.id, Collection.name).where(
                        Collection.id.in_({c for s in members.values() for c in s})
                    )
                )
            ).all()
        }
        photos: dict[str, str] = {}
        for item_id, path in (
            await self._db.execute(
                select(ItemImage.collection_item_id, ItemImage.file_path)
                .where(ItemImage.collection_item_id.in_(ids))
                .order_by(ItemImage.is_primary.asc(), ItemImage.sort_order.desc())
            )
        ).all():
            photos[item_id] = path  # last write wins = primary first by ordering
        suppliers = {
            sid: name
            for sid, name in (
                await self._db.execute(
                    select(Supplier.id, Supplier.name).where(
                        Supplier.id.in_({r.supplier_id for r in rows if r.supplier_id})
                    )
                )
            ).all()
        }
        out = []
        for r in rows:
            ci, c, sub_name, main_name = cat[r.catalog_item_id]
            cover = covers[ci.id]
            val = v.value(r)
            paid = v.paid_usd(r)
            out.append(
                {
                    "id": r.id,
                    "collection_id": r.collection_id,
                    "collections": [
                        {"id": cid, "name": names.get(cid, "")}
                        for cid in sorted(members[r.id], key=lambda x: names.get(x, ""))
                    ],
                    "title": r.title_override or ci.title,
                    "edition": r.variant_description or ci.version_name or ci.variation,
                    "catalog_id": c.id,
                    "catalog_item_id": ci.id,
                    "catalog_name": c.name,
                    "kind": c.kind,
                    "platform": c.platform,
                    "region": r.region or ci.region,
                    "serial_number": r.serial_number,
                    "lot_number": r.lot_number,
                    "country": r.country_of_origin or ci.country,
                    "year": ci.release_year,
                    "condition": r.condition,
                    "parts_code": (r.parts_summary or {}).get("code"),
                    "authenticity": r.authenticity,
                    "to_complete": bool(r.to_complete),
                    "to_improve": bool(r.to_improve),
                    "source": suppliers.get(r.supplier_id) or r.acquisition_source,
                    "tags": list(r.tags or []),
                    "acquired_at": as_date(r.acquisition_date or r.purchase_date),
                    "purchase_price": float(r.purchase_price)
                    if r.purchase_price is not None
                    else None,
                    "purchase_currency": r.purchase_currency,
                    "paid_usd": paid,
                    "value_usd": val.usd,
                    "value_source": val.source,
                    "change_pct": _change_pct(paid, val.usd),
                    "photo_path": photos.get(r.id),
                    "cover_image_url": cover.url,
                    "cover_fallback_url": cover.fallback_url,
                    "origin": _origin(ci, c, sub_name, main_name),
                    "created_at": r.created_at,
                }
            )
        return out

    # -- facets ---------------------------------------------------------------

    async def _facets(self, p: SearchParams) -> dict[str, list[dict[str, Any]]]:
        exprs = {
            "kind": Catalog.kind,
            "platform": Catalog.platform,
            "region": _REGION,
            "condition": CollectionItem.condition,
            "parts": CollectionItem.parts_summary["code"].as_string(),
            "authenticity": CollectionItem.authenticity,
            "source": _PURCHASE_SOURCE,
        }
        out: dict[str, list[dict[str, Any]]] = {}
        for name, expr in exprs.items():
            stmt = (
                _from(select(expr.label("v"), func.count(distinct(CollectionItem.id)).label("n")))
                .where(and_(true(), *_conditions(p, exclude=name)))
                .group_by(expr)
                .order_by(func.count(distinct(CollectionItem.id)).desc(), expr)
                .limit(60)
            )
            out[name] = [
                {"value": v, "count": n}
                for v, n in (await self._db.execute(stmt)).all()
                if v not in (None, "")
            ]
        stmt = (
            select(
                CollectionItemMembership.collection_id,
                Collection.name,
                func.count(distinct(CollectionItem.id)),
            )
            .select_from(CollectionItem)
            .join(CatalogItem, CatalogItem.id == CollectionItem.catalog_item_id)
            .join(Catalog, Catalog.id == CatalogItem.catalog_id)
            .outerjoin(Supplier, Supplier.id == CollectionItem.supplier_id)
            .join(
                CollectionItemMembership,
                CollectionItemMembership.collection_item_id == CollectionItem.id,
            )
            .join(Collection, Collection.id == CollectionItemMembership.collection_id)
            .where(and_(true(), *_conditions(p, exclude="collection")))
            .group_by(CollectionItemMembership.collection_id, Collection.name)
            .order_by(Collection.name)
        )
        out["collection"] = [
            {"value": cid, "label": name, "count": n}
            for cid, name, n in (await self._db.execute(stmt)).all()
        ]
        return out


def _change_pct(paid: float | None, value: float | None) -> float | None:
    if not paid or value is None:
        return None
    return (value - paid) / paid * 100.0


def _origin(ci: CatalogItem, c: Catalog, sub: str | None, main: str | None) -> dict[str, Any]:
    """Same shape as :class:`api.schemas.item_origin.ItemOrigin`."""
    return {
        "category": main, "sub_category": sub, "catalog_id": c.id, "catalog_name": c.name,
        "platform": c.platform, "region": ci.region, "language": ci.language,
        "year": ci.release_year,
    }
