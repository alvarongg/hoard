"""Data gathering for the insurance report (PDF / printable HTML)."""

from __future__ import annotations

import io
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from decimal import Decimal
from pathlib import Path

from PIL import Image, UnidentifiedImageError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.catalog import CatalogItem
from api.models.collection import Collection, CollectionItem
from api.models.image import ItemImage
from api.models.price_history import CatalogPriceHistory
from api.services.currency_adapter import CurrencyConverter
from core.exceptions import NotFoundError

THUMB_SIZE = (160, 160)
SERIAL_KEYS = ("serial_number", "serial", "numero_serie")
ZERO = Decimal("0")


@dataclass
class InsuranceRow:
    title: str
    collection: str
    serial: str
    condition: str
    value: Decimal | None
    thumbnail: bytes | None = None


@dataclass
class InsuranceData:
    currency: str
    generated_on: date
    rows: list[InsuranceRow] = field(default_factory=list)
    unconverted: int = 0

    @property
    def total(self) -> Decimal:
        return sum((r.value for r in self.rows if r.value is not None), ZERO)


class InsuranceReportService:
    """Collects items, values and thumbnails for the insurance report."""

    def __init__(
        self, db: AsyncSession, upload_dir: str, converter: CurrencyConverter | None = None
    ) -> None:
        self._db = db
        self._upload_dir = Path(upload_dir)
        self._conv = converter or CurrencyConverter(db)

    async def collect(
        self, collection_id: str | None = None, item_ids: list[str] | None = None
    ) -> InsuranceData:
        """Build the report data for a collection and/or a selection of items.

        Raises:
            NotFoundError: If the collection does not exist or nothing matches.
        """
        if collection_id and await self._db.get(Collection, collection_id) is None:
            raise NotFoundError(f"Collection '{collection_id}' not found")
        rows = await self._load(collection_id, item_ids)
        if not rows:
            raise NotFoundError("No items match the requested selection")
        data = InsuranceData(currency=self._conv.target, generated_on=datetime.now(UTC).date())
        prices = await self._latest_prices([ci.id for _, ci, _ in rows])
        thumbs = await self._primary_images([item.id for item, _, _ in rows])
        for item, catalog_item, coll_name in rows:
            value = await self._value(item, prices.get(catalog_item.id))
            data.unconverted += int(value is None and self._has_value(item, prices, catalog_item))
            data.rows.append(InsuranceRow(
                title=item.title_override or catalog_item.title,
                collection=coll_name,
                serial=_serial(item, catalog_item),
                condition=item.condition,
                value=value,
                thumbnail=self._thumbnail(thumbs.get(item.id)),
            ))
        return data

    async def _load(self, collection_id: str | None, item_ids: list[str] | None):  # noqa: ANN202
        stmt = (
            select(CollectionItem, CatalogItem, Collection.name)
            .join(CatalogItem, CollectionItem.catalog_item_id == CatalogItem.id)
            .join(Collection, CollectionItem.collection_id == Collection.id)
            .order_by(Collection.name, CatalogItem.title)
        )
        if collection_id:
            stmt = stmt.where(CollectionItem.collection_id == collection_id)
        if item_ids:
            stmt = stmt.where(CollectionItem.id.in_(item_ids))
        return (await self._db.execute(stmt)).all()

    async def _latest_prices(self, catalog_ids: list[str]) -> dict[str, CatalogPriceHistory]:
        result = await self._db.execute(
            select(CatalogPriceHistory)
            .where(CatalogPriceHistory.catalog_item_id.in_(catalog_ids))
            .order_by(CatalogPriceHistory.price_date.desc())
        )
        latest: dict[str, CatalogPriceHistory] = {}
        for row in result.scalars():
            latest.setdefault(row.catalog_item_id, row)
        return latest

    async def _primary_images(self, item_ids: list[str]) -> dict[str, ItemImage]:
        result = await self._db.execute(
            select(ItemImage)
            .where(ItemImage.collection_item_id.in_(item_ids))
            .order_by(ItemImage.is_primary.asc(), ItemImage.sort_order.desc())
        )
        # Ascending is_primary then descending sort_order: later rows win, so the
        # primary image (or the lowest sort_order) ends up last for each item.
        return {img.collection_item_id: img for img in result.scalars()}

    @staticmethod
    def _has_value(item: CollectionItem, prices: dict, catalog_item: CatalogItem) -> bool:  # noqa: ANN001
        return (
            item.insurance_value is not None
            or item.current_market_value is not None
            or catalog_item.id in prices
        )

    async def _value(
        self, item: CollectionItem, price: CatalogPriceHistory | None
    ) -> Decimal | None:
        """Insured value, else market value, else the latest catalog price."""
        if item.insurance_value is not None:
            amount, currency = Decimal(str(item.insurance_value)), item.current_value_currency
        elif item.current_market_value is not None:
            amount, currency = Decimal(str(item.current_market_value)), item.current_value_currency
        elif price is not None:
            amount, currency = Decimal(str(price.price)), price.currency
        else:
            return None
        return await self._conv.convert(amount, currency, datetime.now(UTC).date())

    def _thumbnail(self, image: ItemImage | None) -> bytes | None:
        if image is None:
            return None
        root = self._upload_dir.resolve()
        path = (root / image.file_path).resolve()
        if root not in path.parents or not path.is_file():
            return None
        try:
            with Image.open(path) as img:
                img = img.convert("RGB")
                img.thumbnail(THUMB_SIZE)
                buf = io.BytesIO()
                img.save(buf, format="JPEG", quality=80)
                return buf.getvalue()
        except (UnidentifiedImageError, OSError):
            return None


def _serial(item: CollectionItem, catalog_item: CatalogItem) -> str:
    custom = item.custom_fields or {}
    for key in SERIAL_KEYS:
        if custom.get(key):
            return str(custom[key])
    return item.certification_number or catalog_item.sku or ""
