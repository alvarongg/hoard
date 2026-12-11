"""Distinct values already stored in free-text fields (feeds the form combo boxes)."""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute

from api.models.accessory import AccessoryStock
from api.models.catalog import CatalogItem
from api.models.collection import Collection
from api.models.maintenance import MaintenanceSchedule
from api.schemas.lookup import ExistingValue

MAX_VALUES = 50

#: Allow-list of queryable fields (public name -> mapped column). Nothing else is exposed.
LOOKUP_FIELDS: dict[str, InstrumentedAttribute] = {
    "maintenance_type": MaintenanceSchedule.maintenance_type,
    "accessory_category": AccessoryStock.category,
    "collection_theme": Collection.theme,
    "manufacturer": CatalogItem.manufacturer,
    "publisher": CatalogItem.publisher,
    "developer": CatalogItem.developer,
    "variation": CatalogItem.variation,
    "brand": CatalogItem.brand,
}


def _escape_like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class LookupValuesService:
    """Reads ``SELECT DISTINCT value, COUNT(*)`` for one allow-listed column."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def values(self, field: str, prefix: str = "", limit: int = MAX_VALUES) -> list[ExistingValue]:
        """Return values starting with ``prefix`` ordered by usage (soft-deleted rows excluded)."""
        column = LOOKUP_FIELDS[field]
        query = (
            select(column, func.count().label("uses"))
            .where(column.is_not(None), func.trim(column) != "")
            .group_by(column)
            .order_by(func.count().desc(), column)
            .limit(min(max(limit, 1), MAX_VALUES))
        )
        clean = prefix.strip()
        if clean:
            query = query.where(column.ilike(f"{_escape_like(clean)}%", escape="\\"))
        rows = (await self._db.execute(query)).all()
        return [ExistingValue(value=value, count=uses) for value, uses in rows]
