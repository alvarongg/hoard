"""Resolve the cover of a catalog item to its offline (mirrored) copy.

Every card outside the catalog (wishlist, collection items, "my items",
shelf, gaps) used to show ``catalog_items.cover_image_url`` as-is, i.e. a
hotlink to the source (often ``raw.githubusercontent.com``).  That needs
internet and breaks on sources that are not images at all: libretro stores
many revisions as *git symlinks*, so the raw URL answers ``200 text/plain``
with the target file name (48 bytes) and ``<img>`` shows nothing.  The mirror
already follows those symlinks, so its local WebP is the right picture.

Resolution order per item: the first candidate (cover, then ``box_front``
images, then any other image) that is already mirrored -> local URL;
otherwise the remote cover as fallback and the unknown URLs are queued as
``pending`` so the background mirror fetches them.
"""

from __future__ import annotations

import logging
from collections.abc import Hashable, Iterable
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from sqlalchemy.orm.interfaces import LoaderOption

from api.models.catalog import Catalog, CatalogItem
from api.models.catalog_image import STATUS_DONE, STATUS_PENDING, CatalogImage
from api.models.category import SubCategory
from api.services.catalog_image_service import is_local_url, local_url_for, url_hash
from core.image_roles import UNASSIGNED_TYPE

logger = logging.getLogger(__name__)

BOX_FRONT = "box_front"
_CHUNK = 500
_MAX_URL = 2000


@dataclass(frozen=True)
class ResolvedCover:
    """Best displayable URL plus the remote original to retry on error."""

    url: str | None
    fallback_url: str | None


def cover_candidates(cover: str | None, images: Iterable | None) -> list[str]:
    """Candidate URLs in display order: cover, box_front images, other images."""
    entries = [
        i for i in (images or [])
        if isinstance(i, dict) and i.get("url") and i.get("type") != UNASSIGNED_TYPE
    ]
    box = [i["url"] for i in entries if i.get("type") == BOX_FRONT]
    rest = [i["url"] for i in entries if i.get("type") != BOX_FRONT]
    ordered = ([cover] if cover else []) + box + rest
    seen: set[str] = set()
    return [u for u in ordered if not (u in seen or seen.add(u))]


def _is_remote(url: str) -> bool:
    return url.lower().startswith(("http://", "https://"))


def pick_cover(candidates: list[str], states: dict[str, str]) -> ResolvedCover:
    """Choose the cover given ``url_hash -> status`` of the mirror (pure)."""
    for url in candidates:
        if is_local_url(url):
            return ResolvedCover(url, None)
        digest = url_hash(url)
        if states.get(digest) == STATUS_DONE:
            return ResolvedCover(local_url_for(digest), url)
    remote = next((u for u in candidates if _is_remote(u)), None)
    return ResolvedCover(remote, None)


class CoverResolver:
    """Batch resolver: one query for any number of items (no N+1)."""

    def __init__(self, db: AsyncSession, *, enqueue: bool = True) -> None:
        self._db = db
        self._enqueue = enqueue

    async def resolve(
        self, sources: dict[Hashable, tuple[str | None, Iterable | None]]
    ) -> dict[Hashable, ResolvedCover]:
        """Map ``key -> (cover_image_url, images)`` to the resolved cover."""
        candidates = {k: cover_candidates(c, imgs) for k, (c, imgs) in sources.items()}
        remote = {u for urls in candidates.values() for u in urls if _is_remote(u)}
        states = await self._states({url_hash(u) for u in remote})
        if self._enqueue:
            await self._queue_unknown(remote, states)
        return {k: pick_cover(urls, states) for k, urls in candidates.items()}

    async def resolve_items(self, catalog_items: Iterable) -> dict[str, ResolvedCover]:
        """Resolve ORM catalog items keyed by their id."""
        return await self.resolve(
            {str(ci.id): (ci.cover_image_url, ci.images) for ci in catalog_items if ci}
        )

    async def _states(self, hashes: set[str]) -> dict[str, str]:
        out: dict[str, str] = {}
        ordered = sorted(hashes)
        for i in range(0, len(ordered), _CHUNK):
            rows = await self._db.execute(
                select(CatalogImage.url_hash, CatalogImage.status).where(
                    CatalogImage.url_hash.in_(ordered[i : i + _CHUNK])
                )
            )
            out.update(dict(rows.all()))
        return out

    async def _queue_unknown(self, urls: set[str], states: dict[str, str]) -> None:
        """Register never-seen URLs as pending (best effort, never raises)."""
        new = {url_hash(u): u for u in urls if url_hash(u) not in states}
        if not new:
            return
        try:
            async with self._db.begin_nested():
                for digest, url in new.items():
                    self._db.add(
                        CatalogImage(
                            url_hash=digest, source_url=url[:_MAX_URL], status=STATUS_PENDING
                        )
                    )
            await self._db.commit()
        except IntegrityError:  # queued concurrently by another request
            logger.debug("cover already queued by a concurrent request")


async def decorate_covers(db: AsyncSession, objs: Iterable, attr: str = "catalog_item") -> None:
    """Attach ``resolved_cover`` (a :class:`ResolvedCover`) to ORM objects."""
    objs = list(objs)
    items = [getattr(o, attr, None) for o in objs]
    covers = await CoverResolver(db).resolve_items(i for i in items if i is not None)
    for obj, item in zip(objs, items, strict=True):
        obj.resolved_cover = covers.get(str(item.id)) if item is not None else None


async def apply_covers(
    db: AsyncSession, items: list[dict], sources: dict[Hashable, tuple[str | None, Iterable | None]]
) -> None:
    """Rewrite ``cover_url`` of serialized rows (keyed by ``id``) to the resolved cover."""
    covers = await CoverResolver(db).resolve(sources)
    for item in items:
        cover = covers.get(item["id"])
        item["cover_url"] = cover.url if cover else item.get("cover_url")
        item["cover_fallback_url"] = cover.fallback_url if cover else None


def origin_loader(relationship) -> LoaderOption:
    """``selectinload`` of ``relationship`` (-> CatalogItem) down to the main category.

    Four batched SELECTs whatever the number of rows (no N+1).
    """
    return (
        selectinload(relationship)
        .selectinload(CatalogItem.catalog)
        .selectinload(Catalog.sub_category)
        .selectinload(SubCategory.main_category)
    )
