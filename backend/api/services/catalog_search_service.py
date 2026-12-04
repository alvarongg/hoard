"""Faceted search over catalog items (global and per catalog) and variants.

All filtering is done in SQL so it works on PostgreSQL (production, ~150k
items) and SQLite (tests). Facet counts follow the usual rule: the counts of a
facet ignore that facet's own filter so the user can widen a selection.
"""

from __future__ import annotations

import re
import time
from dataclasses import dataclass, field

from sqlalchemy import String, and_, case, cast, func, literal, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.price_history import CatalogPriceHistory
from api.services.catalog_image_service import CatalogImageService, is_local_url
from api.services.search_fuzzy import (
    VOCABULARY_SAMPLE,
    enable_trigram_threshold,
    has_trgm,
    word_pool,
)
from core.dialect import Dialect, current_dialect
from core.exceptions import NotFoundError
from core.image_roles import UNASSIGNED_TYPE, count_unassigned
from core.text_search import correct_tokens, escape_like, highlight_ranges, tokenize

MAX_FACET_VALUES = 200
CACHE_TTL_SECONDS = 60.0
SORTS = ("relevance", "title", "year_desc", "year_asc", "recent")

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

#: Group identity: the variant key, or the item itself when it has none yet.
_GROUP_KEY = func.coalesce(CatalogItem.variant_key, cast(CatalogItem.id, String))
_REGION_ORDER = case(
    (CatalogItem.region == "NA", 0), (CatalogItem.region == "PAL", 1),
    (CatalogItem.region == "JP", 2), else_=3,
)
MAX_VARIANTS_LISTED = 12

_HAS_PHOTO = or_(
    func.coalesce(CatalogItem.cover_image_url, "") != "",
    func.coalesce(cast(CatalogItem.images, String), "null").not_in(["null", "[]"]),
)
_LATEST_PRICE = (
    select(CatalogPriceHistory.price)
    .where(
        CatalogPriceHistory.catalog_item_id == CatalogItem.id,
        CatalogPriceHistory.currency == "USD",
    )
    .order_by(CatalogPriceHistory.price_date.desc())
    .limit(1)
    .correlate(CatalogItem)
    .scalar_subquery()
)


@dataclass
class SearchParams:
    q: str = ""
    catalog_id: str | None = None
    #: Restrict to any of these catalogs (e.g. those linked to a collection).
    catalog_ids: tuple[str, ...] = ()
    year_min: int | None = None
    year_max: int | None = None
    unlicensed: bool | None = None
    has_photo: bool | None = None
    price_min: float | None = None
    price_max: float | None = None
    #: Set by the service: token -> spelling variants once the search turned fuzzy.
    expanded: dict[str, list[str]] = field(default_factory=dict)
    #: Set by the service on PostgreSQL with pg_trgm when the search turned fuzzy.
    trigram: bool = False
    filters: dict[str, list[str]] = field(default_factory=dict)
    #: One result per variant group (same product across regions/languages).
    group_variants: bool = False
    #: Preferred region / language for the representative of each group.
    prefer_region: str | None = None
    prefer_language: str | None = None
    sort: str = "title"
    skip: int = 0
    limit: int = 48
    facets: tuple[str, ...] = DEFAULT_FACETS

    def cache_key(self) -> tuple:
        return (
            self.q, self.catalog_id, self.catalog_ids, self.year_min, self.year_max,
            self.unlicensed, self.has_photo, self.price_min, self.price_max,
            tuple(sorted((k, tuple(sorted(v))) for k, v in self.filters.items() if v)),
            tuple(sorted(self.facets)), self.group_variants,
        )


_cache: dict[tuple, tuple[float, dict]] = {}


def invalidate_cache() -> None:
    """Drop cached facet/total results (call after any catalog write)."""
    _cache.clear()


_like_escape = escape_like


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


def _text_conditions(p: SearchParams) -> list:
    """One condition per query token over the accent-folded ``search_text``."""
    out = []
    for token in tokenize(p.q):
        options = [
            CatalogItem.search_text.like(f"%{escape_like(v)}%", escape="\\")
            for v in p.expanded.get(token, [token])
        ]
        if p.trigram:
            options.append(literal(token).op("<%")(CatalogItem.search_text))
        out.append(or_(*options))
    return out


def _fts_query(tokens: list[str]) -> str:
    """Prefix ``to_tsquery`` text; tokens are folded alphanumerics, so it is safe."""
    return " & ".join(f"{t}:*" for t in tokens)


def build_conditions(p: SearchParams, exclude: set[str] | None = None) -> list:
    """SQL conditions for ``p`` leaving out the filters named in ``exclude``."""
    exclude = exclude or set()
    conds: list = []
    if p.catalog_id:
        conds.append(CatalogItem.catalog_id == p.catalog_id)
    if p.catalog_ids:
        conds.append(CatalogItem.catalog_id.in_(p.catalog_ids))
    if "q" not in exclude:
        conds.extend(_text_conditions(p))
    for name, values in p.filters.items():
        if values and name in FACETS and name not in exclude:
            conds.append(_condition(name, values))
    if "year" not in exclude:
        if p.year_min is not None:
            conds.append(CatalogItem.release_year >= p.year_min)
        if p.year_max is not None:
            conds.append(CatalogItem.release_year <= p.year_max)
    if p.has_photo is not None:
        conds.append(_HAS_PHOTO if p.has_photo else ~_HAS_PHOTO)
    if p.price_min is not None:
        conds.append(_LATEST_PRICE >= p.price_min)
    if p.price_max is not None:
        conds.append(_LATEST_PRICE <= p.price_max)
    if p.unlicensed is not None and "unlicensed" not in exclude:
        flag = _UNLICENSED.in_(["true", "1"])
        conds.append(flag if p.unlicensed else or_(_UNLICENSED.is_(None), ~flag))
    return conds


def _base(*cols):
    return select(*cols).select_from(CatalogItem).join(
        Catalog, Catalog.id == CatalogItem.catalog_id
    )


def _relevance(p: SearchParams, dialect: Dialect) -> list:
    tokens = tokenize(p.q)
    if not tokens:
        return [CatalogItem.title, CatalogItem.id]
    phrase = escape_like(" ".join(tokens))
    text_col = CatalogItem.search_text
    bucket = case(
        (text_col.like(f"{phrase}%", escape="\\"), 0),
        (text_col.like(f"% {phrase}%", escape="\\"), 1),
        (text_col.like(f"%{phrase}%", escape="\\"), 2),
        else_=3,
    )
    order: list = [bucket]
    if dialect is Dialect.POSTGRESQL:
        if p.trigram:
            order.append(func.word_similarity(" ".join(tokens), text_col).desc())
        order.append(
            func.ts_rank_cd(
                func.to_tsvector("simple", func.coalesce(text_col, "")),
                func.to_tsquery("simple", _fts_query(tokens)),
            ).desc()
        )
    order.append(func.length(CatalogItem.title))
    return [*order, CatalogItem.title, CatalogItem.id]


def _representative_order(p: SearchParams) -> list:
    """Which variant stands for its group: user preference, then NA > PAL > JP."""
    order: list = []
    if p.prefer_region:
        order.append(case((func.upper(CatalogItem.region) == p.prefer_region.upper(), 0),
                          else_=1))
    if p.prefer_language:
        order.append(case(
            (_LANG_NORM.ilike(f"%{escape_like(p.prefer_language)}%", escape="\\"), 0),
            else_=1,
        ))
    return [*order, _REGION_ORDER, CatalogItem.id]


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

    async def _make_fuzzy(self, p: SearchParams, tokens: list[str]) -> bool:
        """Widen ``p`` to tolerate typos; True when something changed."""
        if await has_trgm(self._db):
            await enable_trigram_threshold(self._db)
            p.trigram = True
            return True
        rows = (
            await self._db.execute(
                _base(CatalogItem.search_text)
                .where(*build_conditions(p, {"q"}))
                .limit(VOCABULARY_SAMPLE)
            )
        ).scalars().all()
        expanded = correct_tokens(tokens, word_pool(list(rows)))
        p.expanded = {t: v for t, v in expanded.items() if v != [t]}
        return bool(p.expanded)

    async def _prepare_text_query(self, p: SearchParams) -> bool:
        """Fall back to fuzzy matching when the plain query finds nothing."""
        tokens = tokenize(p.q)
        p.expanded, p.trigram = {}, False
        if not tokens or await self._count(build_conditions(p)):
            return False
        return await self._make_fuzzy(p, tokens)

    def _highlights(self, p: SearchParams, items: list[dict]) -> None:
        tokens = tokenize(p.q)
        words = {w for t in tokens for w in p.expanded.get(t, [t])}
        for item in items:
            item["highlight"] = {
                "title": highlight_ranges(item["title"], words),
                "subtitle": highlight_ranges(item["subtitle"], words),
            }

    async def suggest(self, q: str, limit: int = 8) -> list[dict]:
        """Autocomplete: titles starting with, then containing, the typed text."""
        p = SearchParams(q=q)
        tokens = tokenize(q)
        if not tokens:
            return []
        stmt = (
            _base(CatalogItem.id, CatalogItem.title, Catalog.name.label("catalog_name"))
            .where(*build_conditions(p))
            .order_by(*_relevance(p, current_dialect(self._db)))
            .limit(limit)
        )
        rows = (await self._db.execute(stmt)).all()
        return [{"id": r.id, "title": r.title, "catalog_name": r.catalog_name} for r in rows]

    async def search(self, p: SearchParams, *, with_facets: bool = True) -> dict:
        fuzzy = await self._prepare_text_query(p)
        cols = (
            CatalogItem.id, CatalogItem.title, CatalogItem.subtitle,
            CatalogItem.catalog_id, Catalog.name.label("catalog_name"),
            Catalog.kind, _BRAND.label("brand"), _PLATFORM.label("platform"),
            CatalogItem.region, CatalogItem.country, CatalogItem.language,
            CatalogItem.variation, CatalogItem.release_year,
            CatalogItem.cover_image_url, CatalogItem.images,
            CatalogItem.related_items_group, CatalogItem.variant_key,
        )
        conds = build_conditions(p)
        order = (
            _relevance(p, current_dialect(self._db)) if p.sort == "relevance" else _order(p.sort)
        )
        stmt = _base(*cols).where(*conds)
        if p.group_variants:
            ranked = (
                _base(CatalogItem.id.label("rid"), func.row_number().over(
                    partition_by=_GROUP_KEY, order_by=_representative_order(p)).label("rn"))
                .where(*conds).subquery()
            )
            stmt = _base(*cols).join(ranked, ranked.c.rid == CatalogItem.id).where(ranked.c.rn == 1)
        stmt = stmt.order_by(*order).offset(p.skip).limit(p.limit)
        rows = (await self._db.execute(stmt)).all()
        items = [self._card(r) for r in rows]
        if p.group_variants:
            await self._attach_variants(items)
        await self._attach_local(items)
        await self._attach_categories(items)
        self._highlights(p, items)

        extras: dict = {}
        if with_facets:
            extras = await self._totals_and_facets(p)
        else:
            extras = {"total": await self._count(conds, p.group_variants)}
        return {
            "items": items, **extras, "skip": p.skip, "limit": p.limit,
            "fuzzy": fuzzy,
            "did_you_mean": items[0]["title"] if fuzzy and items else None,
        }

    async def _count(self, conds: list, grouped: bool = False) -> int:
        n = func.count(_GROUP_KEY.distinct()) if grouped else func.count()
        return (await self._db.execute(_base(n).where(*conds))).scalar_one()

    async def _attach_variants(self, cards: list[dict]) -> None:
        """Add ``variant_count`` and a summary of every sibling (one query)."""
        keys = {c["variant_key"] for c in cards if c["variant_key"]}
        siblings: dict[str, list[dict]] = {}
        if keys:
            rows = (
                await self._db.execute(
                    select(CatalogItem.id, CatalogItem.variant_key, CatalogItem.region,
                           CatalogItem.country, CatalogItem.language)
                    .where(CatalogItem.variant_key.in_(keys))
                    .order_by(_REGION_ORDER, CatalogItem.region, CatalogItem.id)
                )
            ).all()
            for r in rows:
                siblings.setdefault(r.variant_key, []).append(
                    {"id": r.id, "region": r.region, "country": r.country,
                     "language": r.language}
                )
        for c in cards:
            group = siblings.get(c["variant_key"], [])
            c["variant_count"] = max(len(group), 1)
            c["variants"] = group[:MAX_VARIANTS_LISTED]

    async def _totals_and_facets(self, p: SearchParams) -> dict:
        key = p.cache_key()
        hit = _cache.get(key)
        now = time.monotonic()
        if hit and now - hit[0] < CACHE_TTL_SECONDS:
            return hit[1]
        out: dict = {
            "total": await self._count(build_conditions(p), p.group_variants), "facets": {},
        }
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
        n = func.count(_GROUP_KEY.distinct()) if p.group_variants else func.count()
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
        all_images = [i for i in (r.images or []) if isinstance(i, dict) and i.get("url")]
        # Pictures still waiting to be classified are never shown as the card cover.
        images = [i for i in all_images if i.get("type") != UNASSIGNED_TYPE]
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
            "pending_images": count_unassigned(all_images),
            "related_items_group": r.related_items_group,
            "variant_key": getattr(r, "variant_key", None),
            "variant_count": 1,
            "variants": [],
            "sub_category_id": None,
            "main_category_id": None,
            "main_category_name": None,
        }

    async def _attach_categories(self, cards: list[dict]) -> None:
        """Add the sub-category and main category of each card's catalog (one query)."""
        catalog_ids = {c["catalog_id"] for c in cards}
        if not catalog_ids:
            return
        rows = (
            await self._db.execute(
                select(Catalog.id, SubCategory.id, MainCategory.id, MainCategory.name)
                .join(SubCategory, SubCategory.id == Catalog.sub_category_id)
                .join(MainCategory, MainCategory.id == SubCategory.main_category_id)
                .where(Catalog.id.in_(catalog_ids))
            )
        ).all()
        by_catalog = {str(r[0]): r for r in rows}
        for card in cards:
            row = by_catalog.get(str(card["catalog_id"]))
            if row is not None:
                card["sub_category_id"] = str(row[1])
                card["main_category_id"] = str(row[2])
                card["main_category_name"] = row[3]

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

    async def regional_variants(self, item_id: str) -> dict:
        """Region/language variants of one product (same ``variant_key``)."""
        return await regional_variants(self._db, item_id)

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


COMPARE_FIELDS = (
    "region", "country", "language", "release_date", "barcode", "sku", "publisher",
    "cover_image_url", "pricecharting_url",
)


async def regional_variants(db: AsyncSession, item_id: str) -> dict:
    """Region/language variants of ``item_id`` (same ``variant_key``) with differences."""
    item = await db.get(CatalogItem, item_id)
    if item is None:
        raise NotFoundError(f"Catalog item '{item_id}' not found")
    if not item.variant_key:
        return {"variants": [], "differing_fields": []}
    rows = (
        await db.execute(
            select(CatalogItem).where(CatalogItem.variant_key == item.variant_key)
            .order_by(_REGION_ORDER, CatalogItem.region, CatalogItem.id).limit(200)
        )
    ).scalars().all()
    variants = [
        {"id": r.id, "is_current": r.id == item_id, "title": r.title,
         **{f: (str(getattr(r, f)) if f == "release_date" and getattr(r, f) else getattr(r, f))
            for f in COMPARE_FIELDS}}
        for r in rows
    ]
    differing = [f for f in COMPARE_FIELDS if len({v[f] for v in variants}) > 1]
    return {"variants": variants, "differing_fields": differing}


__all__ = ["CatalogSearchService", "SearchParams", "build_conditions", "invalidate_cache"]

_ = and_  # re-exported helper kept for callers composing extra conditions
