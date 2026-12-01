"""Faceted search over catalog items (global and per catalog) and variants.

All filtering is done in SQL so it works on PostgreSQL (production, ~150k
items) and SQLite (tests). Facet counts follow the usual rule: the counts of a
facet ignore that facet's own filter so the user can widen a selection.
"""

from __future__ import annotations

import re
import time
from dataclasses import dataclass, field

from sqlalchemy import String, and_, cast, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import Catalog, CatalogItem
from api.services.catalog_image_service import CatalogImageService, is_local_url
from core.exceptions import NotFoundError

MAX_FACET_VALUES = 200
CACHE_TTL_SECONDS = 60.0
SORTS = ("title", "year_desc", "year_asc", "recent")

# Effective (joined) expressions.
_PLATFORM = func.coalesce(CatalogItem.custom_fields["platform"].as_string(), Catalog.platform)
_BRAND = func.coalesce(Catalog.brand, CatalogItem.brand)
_GENRE = CatalogItem.custom_fields["genre"].as_string()
_LABEL = CatalogItem.custom_fields["label"].as_string()
_FORMAT = CatalogItem.custom_fields["format"].as_string()
_UNLICENSED = cast(CatalogItem.custom_fields["unlicensed"].as_string(), String)
_LANG_NORM = func.replace(
    func.replace(func.replace(func.coalesce(CatalogItem.language, ""), "+", ","), " ", ""),
    "/", ",",
)

#: facet name -> (expression, multi-value separator or None)
FACETS: dict[str, tuple[object, str | None]] = {
    "kind": (Catalog.kind, None),
    "brand": (_BRAND, None),
    "region": (CatalogItem.region, "/"),
    "country": (CatalogItem.country, None),
    "platform": (_PLATFORM, None),
    "variation": (CatalogItem.variation, None),
    "publisher": (CatalogItem.publisher, None),
    "developer": (CatalogItem.developer, None),
    "genre": (_GENRE, None),
    "language": (CatalogItem.language, ","),
    "label": (_LABEL, None),
    "format": (_FORMAT, None),
}
DEFAULT_FACETS = ("kind", "brand", "region", "country")


@dataclass
class SearchParams:
    q: str = ""
    catalog_id: str | None = None
    #: Restrict to any of these catalogs (e.g. those linked to a collection).
    catalog_ids: tuple[str, ...] = ()
    year_min: int | None = None
    year_max: int | None = None
    unlicensed: bool | None = None
    filters: dict[str, list[str]] = field(default_factory=dict)
    sort: str = "title"
    skip: int = 0
    limit: int = 48
    facets: tuple[str, ...] = DEFAULT_FACETS

    def cache_key(self) -> tuple:
        return (
            self.q, self.catalog_id, self.catalog_ids, self.year_min, self.year_max,
            self.unlicensed,
            tuple(sorted((k, tuple(sorted(v))) for k, v in self.filters.items() if v)),
            tuple(sorted(self.facets)),
        )


_cache: dict[tuple, tuple[float, dict]] = {}


def invalidate_cache() -> None:
    """Drop cached facet/total results (call after any catalog write)."""
    _cache.clear()


def _like_escape(token: str) -> str:
    return token.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _token_match(expr, values: list[str], sep: str):
    """Match any of ``values`` as a whole token of a ``sep``-separated column."""
    ors = []
    for v in values:
        esc = _like_escape(v)
        padded = sep + expr + sep
        ors.append(padded.ilike(f"%{sep}{esc}{sep}%", escape="\\"))
    return or_(*ors)


def _condition(name: str, values: list[str]):
    expr, sep = FACETS[name]
    if name == "language":
        return _token_match(_LANG_NORM, values, ",")  # type: ignore[arg-type]
    if sep:
        return _token_match(expr, values, sep)
    return expr.in_(values)  # type: ignore[attr-defined]


def build_conditions(p: SearchParams, exclude: set[str] | None = None) -> list:
    """SQL conditions for ``p`` leaving out the filters named in ``exclude``."""
    exclude = exclude or set()
    conds: list = []
    if p.catalog_id:
        conds.append(CatalogItem.catalog_id == p.catalog_id)
    if p.catalog_ids:
        conds.append(CatalogItem.catalog_id.in_(p.catalog_ids))
    for token in p.q.split()[:6]:
        conds.append(CatalogItem.title.ilike(f"%{_like_escape(token)}%", escape="\\"))
    for name, values in p.filters.items():
        if values and name in FACETS and name not in exclude:
            conds.append(_condition(name, values))
    if "year" not in exclude:
        if p.year_min is not None:
            conds.append(CatalogItem.release_year >= p.year_min)
        if p.year_max is not None:
            conds.append(CatalogItem.release_year <= p.year_max)
    if p.unlicensed is not None and "unlicensed" not in exclude:
        flag = _UNLICENSED.in_(["true", "1"])
        conds.append(flag if p.unlicensed else or_(_UNLICENSED.is_(None), ~flag))
    return conds


def _base(*cols):
    return select(*cols).select_from(CatalogItem).join(
        Catalog, Catalog.id == CatalogItem.catalog_id
    )


def _order(sort: str) -> list:
    if sort == "year_desc":
        return [CatalogItem.release_year.desc().nulls_last(), CatalogItem.title, CatalogItem.id]
    if sort == "year_asc":
        return [CatalogItem.release_year.asc().nulls_last(), CatalogItem.title, CatalogItem.id]
    if sort == "recent":
        return [CatalogItem.created_at.desc(), CatalogItem.id]
    return [CatalogItem.title, CatalogItem.id]


_SPLIT = {"/": re.compile(r"\s*/\s*"), ",": re.compile(r"\s*[,+/]\s*")}


def _merge_multi(rows, sep: str) -> list[dict]:
    counts: dict[str, int] = {}
    pattern = _SPLIT[sep]
    for value, n in rows:
        for part in pattern.split(str(value)):
            part = part.strip()
            if part:
                counts[part] = counts.get(part, 0) + n
    ordered = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    return [{"value": k, "count": v} for k, v in ordered[:MAX_FACET_VALUES]]


class CatalogSearchService:
    """Read-only search/facet/variant queries."""

    def __init__(self, db: AsyncSession, upload_dir: str) -> None:
        self._db = db
        self._images = CatalogImageService(db, upload_dir)

    # ------------------------------------------------------------------

    async def search(self, p: SearchParams, *, with_facets: bool = True) -> dict:
        cols = (
            CatalogItem.id, CatalogItem.title, CatalogItem.subtitle,
            CatalogItem.catalog_id, Catalog.name.label("catalog_name"),
            Catalog.kind, _BRAND.label("brand"), _PLATFORM.label("platform"),
            CatalogItem.region, CatalogItem.country, CatalogItem.language,
            CatalogItem.variation, CatalogItem.release_year,
            CatalogItem.cover_image_url, CatalogItem.images,
            CatalogItem.related_items_group,
        )
        conds = build_conditions(p)
        stmt = (
            _base(*cols).where(*conds).order_by(*_order(p.sort))
            .offset(p.skip).limit(p.limit)
        )
        rows = (await self._db.execute(stmt)).all()
        items = [self._card(r) for r in rows]
        await self._attach_local(items)

        extras: dict = {}
        if with_facets:
            extras = await self._totals_and_facets(p)
        else:
            extras = {"total": await self._count(conds)}
        return {"items": items, **extras, "skip": p.skip, "limit": p.limit}

    async def _count(self, conds: list) -> int:
        return (
            await self._db.execute(_base(func.count()).where(*conds))
        ).scalar_one()

    async def _totals_and_facets(self, p: SearchParams) -> dict:
        key = p.cache_key()
        hit = _cache.get(key)
        now = time.monotonic()
        if hit and now - hit[0] < CACHE_TTL_SECONDS:
            return hit[1]
        out: dict = {"total": await self._count(build_conditions(p)), "facets": {}}
        for name in p.facets:
            if name == "year":
                out["year_range"] = await self._year_range(p)
            elif name == "unlicensed":
                out["facets"]["unlicensed"] = await self._unlicensed_facet(p)
            elif name in FACETS:
                out["facets"][name] = await self._facet(p, name)
        if "year" not in p.facets:
            out["year_range"] = await self._year_range(p)
        _cache[key] = (now, out)
        if len(_cache) > 256:
            _cache.pop(next(iter(_cache)))
        return out

    async def _facet(self, p: SearchParams, name: str) -> list[dict]:
        expr, sep = FACETS[name]
        conds = build_conditions(p, {name})
        n = func.count()
        stmt = (
            _base(expr, n)  # type: ignore[arg-type]
            .where(*conds, expr.is_not(None))  # type: ignore[attr-defined]
            .group_by(expr)
            .order_by(n.desc())
            .limit(MAX_FACET_VALUES if not sep else 5000)
        )
        rows = (await self._db.execute(stmt)).all()
        if sep:
            return _merge_multi([(r[0], r[1]) for r in rows], sep)
        return [{"value": str(r[0]), "count": r[1]} for r in rows if str(r[0]).strip()]

    async def _year_range(self, p: SearchParams) -> dict:
        conds = build_conditions(p, {"year"})
        row = (
            await self._db.execute(
                _base(func.min(CatalogItem.release_year), func.max(CatalogItem.release_year))
                .where(*conds)
            )
        ).one()
        return {"min": row[0], "max": row[1]}

    async def _unlicensed_facet(self, p: SearchParams) -> dict:
        conds = build_conditions(p, {"unlicensed"})
        flag = _UNLICENSED.in_(["true", "1"])
        n = (await self._db.execute(_base(func.count()).where(*conds, flag))).scalar_one()
        return {"unlicensed": n}

    # ------------------------------------------------------------------

    @staticmethod
    def _card(r) -> dict:
        images = [i for i in (r.images or []) if isinstance(i, dict) and i.get("url")]
        cover = (images[0]["url"] if images else None) or r.cover_image_url
        return {
            "id": r.id,
            "title": r.title,
            "subtitle": r.subtitle,
            "catalog_id": r.catalog_id,
            "catalog_name": r.catalog_name,
            "kind": r.kind,
            "brand": r.brand,
            "platform": r.platform,
            "region": r.region,
            "country": r.country,
            "language": r.language,
            "variation": r.variation,
            "release_year": r.release_year,
            "cover_url": cover,
            "cover_local_url": None,
            "image_count": len(images) or (1 if r.cover_image_url else 0),
            "related_items_group": r.related_items_group,
        }

    async def _attach_local(self, cards: list[dict]) -> None:
        urls = [c["cover_url"] for c in cards if c["cover_url"]]
        mapping = await self._images.local_urls(urls)
        for c in cards:
            url = c["cover_url"]
            if not url:
                continue
            if is_local_url(url):
                c["cover_local_url"] = url
            else:
                c["cover_local_url"] = mapping.get(url)

    # ------------------------------------------------------------------

    async def variants(self, item_id: str) -> list[dict]:
        """Every item sharing ``related_items_group`` with ``item_id``."""
        item = await self._db.get(CatalogItem, item_id)
        if item is None:
            raise NotFoundError(f"Catalog item '{item_id}' not found")
        if not item.related_items_group:
            return []
        cols = (
            CatalogItem.id, CatalogItem.title, CatalogItem.subtitle,
            CatalogItem.catalog_id, Catalog.name.label("catalog_name"),
            Catalog.kind, _BRAND.label("brand"), _PLATFORM.label("platform"),
            CatalogItem.region, CatalogItem.country, CatalogItem.language,
            CatalogItem.variation, CatalogItem.release_year,
            CatalogItem.cover_image_url, CatalogItem.images,
            CatalogItem.related_items_group,
        )
        rows = (
            await self._db.execute(
                _base(*cols)
                .where(CatalogItem.related_items_group == item.related_items_group)
                .order_by(CatalogItem.release_year.asc().nulls_last(),
                          CatalogItem.region, CatalogItem.title, CatalogItem.id)
                .limit(200)
            )
        ).all()
        cards = [self._card(r) for r in rows]
        await self._attach_local(cards)
        for c in cards:
            c["is_current"] = c["id"] == item_id
        return cards


__all__ = ["CatalogSearchService", "SearchParams", "build_conditions", "invalidate_cache"]

_ = and_  # re-exported helper kept for callers composing extra conditions
