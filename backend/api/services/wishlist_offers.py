"""Best current offer of each wishlist item, taken from its price watches (list view)."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.price_watch import PriceWatch
from api.models.wishlist import WishlistItem

OUT_OF_STOCK = "out_of_stock"


def _rank(watch: PriceWatch, item_currency: str | None) -> tuple[int, int, float]:
    """Sort key: in stock first, then the item's own currency, then the lowest price."""
    return (
        int(watch.last_stock_status == OUT_OF_STOCK),
        int(watch.last_currency != item_currency),
        float(watch.last_price),
    )


def offer_of(watch: PriceWatch) -> dict[str, Any]:
    return {
        "watch_id": watch.id,
        "price": watch.last_price,
        "currency": watch.last_currency,
        "stock_status": watch.last_stock_status,
        "stock_quantity": watch.last_stock_quantity,
        "domain": watch.domain,
        "last_read_at": watch.last_checked_at,
    }


async def decorate_best_offers(db: AsyncSession, items: list[WishlistItem]) -> None:
    """Attach ``best_offer`` (dict or None) and ``last_read_at`` to each item."""
    for item in items:
        item.best_offer = None  # type: ignore[attr-defined]
        item.last_read_at = None  # type: ignore[attr-defined]
    ids = [i.id for i in items]
    if not ids:
        return
    rows = await db.execute(
        select(PriceWatch).where(
            PriceWatch.wishlist_item_id.in_(ids),
            PriceWatch.enabled.is_(True),
        )
    )
    by_item: dict[str, list[PriceWatch]] = {}
    for watch in rows.scalars():
        by_item.setdefault(str(watch.wishlist_item_id), []).append(watch)
    for item in items:
        watches = by_item.get(str(item.id), [])
        reads = [w.last_checked_at for w in watches if w.last_checked_at]
        item.last_read_at = max(reads) if reads else None  # type: ignore[attr-defined]
        priced = [w for w in watches if w.last_price is not None and w.last_status == "ok"]
        if priced:
            best = min(priced, key=lambda w: _rank(w, item.currency))
            item.best_offer = offer_of(best)  # type: ignore[attr-defined]
