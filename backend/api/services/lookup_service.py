"""Local-only lookup: scanned barcode or OCR text -> proposed catalog items."""

from __future__ import annotations

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import Catalog, CatalogItem
from api.models.collection import CollectionItem
from api.schemas.lookup import LookupMatch, LookupResponse
from core.barcode import barcode_candidates

MAX_MATCHES = 10
MIN_TITLE_QUERY_LENGTH = 3


class LookupService:
    """Resolves codes and titles against the local database (no network)."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def by_code(self, raw_code: str) -> LookupResponse:
        """Match ``raw_code`` against ``barcode`` and the legacy ean/upc/isbn columns."""
        candidates = barcode_candidates(raw_code)
        if not candidates:
            return LookupResponse(code=None, valid=False)
        condition = or_(
            CatalogItem.barcode.in_(candidates),
            CatalogItem.ean.in_(candidates),
            CatalogItem.upc.in_(candidates),
            CatalogItem.isbn.in_(candidates),
        )
        matches = await self._matches(condition)
        owned = await self._owned_item_ids(candidates)
        return LookupResponse(
            code=candidates[0], valid=True, matches=matches, owned_item_ids=owned
        )

    async def by_title(self, query: str) -> list[LookupMatch]:
        """Case-insensitive title search used by the OCR flow."""
        text = " ".join(query.split())
        if len(text) < MIN_TITLE_QUERY_LENGTH:
            return []
        words = [w for w in text.split(" ") if len(w) >= MIN_TITLE_QUERY_LENGTH]
        if not words:
            return []
        condition = or_(*[func.lower(CatalogItem.title).contains(w.lower()) for w in words])
        return await self._matches(condition)

    async def _matches(self, condition: object) -> list[LookupMatch]:
        rows = (
            await self._db.execute(
                select(CatalogItem, Catalog.name)
                .join(Catalog, Catalog.id == CatalogItem.catalog_id)
                .where(condition)
                .order_by(CatalogItem.title)
                .limit(MAX_MATCHES)
            )
        ).all()
        owned = await self._owned_counts([str(item.id) for item, _ in rows])
        return [
            LookupMatch(
                catalog_item_id=str(item.id),
                catalog_id=str(item.catalog_id),
                catalog_name=name,
                title=item.title,
                cover_image_url=item.cover_image_url,
                barcode=item.barcode,
                owned_count=owned.get(str(item.id), 0),
            )
            for item, name in rows
        ]

    async def _owned_counts(self, catalog_item_ids: list[str]) -> dict[str, int]:
        if not catalog_item_ids:
            return {}
        rows = await self._db.execute(
            select(CollectionItem.catalog_item_id, func.count())
            .where(CollectionItem.catalog_item_id.in_(catalog_item_ids))
            .group_by(CollectionItem.catalog_item_id)
        )
        return {str(item_id): count for item_id, count in rows.all()}

    async def _owned_item_ids(self, candidates: list[str]) -> list[str]:
        rows = await self._db.execute(
            select(CollectionItem.id).where(CollectionItem.barcode.in_(candidates))
        )
        return [str(item_id) for item_id in rows.scalars()]
