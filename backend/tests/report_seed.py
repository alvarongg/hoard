"""Seed helpers shared by the ROI and insurance report tests."""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from uuid import uuid4

from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import Catalog, CatalogItem
from api.models.category import MainCategory, SubCategory
from api.models.collection import Collection, CollectionItem
from api.models.fx import FxRate
from api.models.transaction import ItemTransaction


async def make_collection_with_catalog(db: AsyncSession, name: str = "Coll") -> tuple[str, str]:
    """Create a collection plus a catalog; returns (collection_id, catalog_id)."""
    mc = MainCategory(id=str(uuid4()), name=f"MC-{uuid4().hex[:6]}", slug=f"mc-{uuid4().hex[:8]}")
    db.add(mc)
    await db.commit()
    sub = SubCategory(
        id=str(uuid4()), main_category_id=mc.id, name="Consoles", slug=f"sc-{uuid4().hex[:8]}"
    )
    db.add(sub)
    await db.commit()
    cat = Catalog(id=str(uuid4()), sub_category_id=sub.id, name="Cat")
    coll = Collection(id=str(uuid4()), name=name, collection_type="mixed")
    db.add_all([cat, coll])
    await db.commit()
    return coll.id, cat.id


async def add_item(
    db: AsyncSession, coll_id: str, catalog_id: str, title: str = "Item", **kw: object
) -> CollectionItem:
    ci = CatalogItem(id=str(uuid4()), catalog_id=catalog_id, title=title)
    db.add(ci)
    await db.commit()
    item = CollectionItem(
        id=str(uuid4()), collection_id=coll_id, catalog_item_id=ci.id, **{"condition": "good", **kw}
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return item


async def add_tx(
    db: AsyncSession, item_id: str, kind: str, amount: str, **kw: object
) -> None:
    kw.setdefault("transaction_date", date(2025, 1, 10))
    db.add(
        ItemTransaction(
            id=str(uuid4()), collection_item_id=item_id, transaction_type=kind,
            amount=Decimal(amount), **kw,
        )
    )
    await db.commit()


async def add_fx(db: AsyncSession, sell: str = "1000", day: date = date(2025, 1, 1)) -> None:
    db.add(FxRate(rate_date=day, rate_type="blue", buy=Decimal(sell), sell=Decimal(sell)))
    await db.commit()
