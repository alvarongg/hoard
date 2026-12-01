"""Dashboard alerts for warranties that expire soon."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import CatalogItem
from api.models.collection import CollectionItem

#: How many days ahead an expiring warranty raises an alert.
WARRANTY_ALERT_DAYS = 30


async def warranty_alerts(db: AsyncSession, today: date | None = None) -> list[dict[str, Any]]:
    """Alerts for items whose warranty ends within ``WARRANTY_ALERT_DAYS`` (today included)."""
    today = today or date.today()
    limit = today + timedelta(days=WARRANTY_ALERT_DAYS)
    rows = await db.execute(
        select(CollectionItem, CatalogItem.title)
        .join(CatalogItem, CatalogItem.id == CollectionItem.catalog_item_id)
        .where(
            CollectionItem.warranty_expires_on >= today,
            CollectionItem.warranty_expires_on <= limit,
        )
        .order_by(CollectionItem.warranty_expires_on)
    )
    return [
        {
            "key": f"warranty:{item.id}:{item.warranty_expires_on.isoformat()}",
            "kind": "warranty_expiring",
            "title": item.title_override or title,
            "item_id": item.id,
            "collection_id": item.collection_id,
            "expires_on": item.warranty_expires_on.isoformat(),
            "days_left": (item.warranty_expires_on - today).days,
            "at": datetime.combine(item.warranty_expires_on, datetime.min.time(), tzinfo=UTC)
            .replace(tzinfo=None),
        }
        for item, title in rows.all()
    ]
