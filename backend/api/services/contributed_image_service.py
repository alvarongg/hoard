"""Images a user brings from the web (browser extension) to a catalog item.

The extension downloads the picture in the user's browser and uploads the bytes;
this service never fetches a URL (no SSRF surface). The image is validated with
Pillow (real format, size, dimensions), stored as WebP plus a thumbnail and
appended to ``catalog_items.images`` as an ``unassigned`` entry that the user
classifies later in the app.
"""

from __future__ import annotations

import asyncio
import hashlib
import io
from datetime import UTC, datetime
from pathlib import Path

from PIL import Image, UnidentifiedImageError
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from api.models.catalog import CatalogItem
from api.models.collection import Collection
from api.models.wishlist import WishlistItem, WishlistItemCollection
from api.services.catalog_image_service import (
    CatalogImageService,
    local_url_for,
    process_image,
    relative_path,
)
from api.services.catalog_search_service import invalidate_cache
from core.exceptions import DuplicateError, FileValidationError, NotFoundError
from core.image_roles import UNASSIGNED_TYPE, count_unassigned

#: ``source`` of entries contributed through the extension.
EXTENSION_SOURCE = "extension"
#: Real formats accepted (detected by Pillow, never from the client MIME/extension).
ALLOWED_FORMATS = frozenset({"JPEG", "PNG", "WEBP", "GIF", "BMP"})
MIN_SIDE_PX = 48
MAX_SIDE_PX = 16_000
THUMB_SIDE_PX = 240
THUMB_QUALITY = 75
MAX_URL_CHARS = 1000


def thumb_relative_path(digest: str) -> str:
    """Path of the thumbnail relative to ``UPLOAD_DIR``."""
    return f"catalog/{digest[:2]}/{digest}_t.webp"


def validate_image(data: bytes, max_bytes: int) -> tuple[int, int]:
    """Check size, real format and dimensions; return ``(width, height)``.

    Raises:
        FileValidationError: Empty, too large, not an image, wrong format or size.
    """
    if not data:
        raise FileValidationError("Empty file")
    if len(data) > max_bytes:
        raise FileValidationError(f"Image exceeds the {max_bytes // (1024 * 1024)} MB limit")
    try:
        with Image.open(io.BytesIO(data)) as img:
            fmt, (width, height) = img.format, img.size
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise FileValidationError(f"Not a valid image: {exc}") from exc
    if fmt not in ALLOWED_FORMATS:
        raise FileValidationError(f"Unsupported image format '{fmt}'")
    if min(width, height) < MIN_SIDE_PX:
        raise FileValidationError(f"Image is too small (minimum {MIN_SIDE_PX}px)")
    if max(width, height) > MAX_SIDE_PX:
        raise FileValidationError(f"Image is too large (maximum {MAX_SIDE_PX}px)")
    return width, height


def make_thumbnail(webp: bytes) -> bytes:
    """Small WebP preview of an already processed image."""
    with Image.open(io.BytesIO(webp)) as img:
        img.thumbnail((THUMB_SIDE_PX, THUMB_SIDE_PX), Image.Resampling.LANCZOS)
        out = io.BytesIO()
        img.save(out, format="WEBP", quality=THUMB_QUALITY, method=4)
        return out.getvalue()


def _write(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_bytes(data)
    tmp.replace(path)


_OPEN = (WishlistItem.is_active.is_(True), WishlistItem.is_acquired.is_(False))


class ContributedImageService:
    """Attach user-contributed pictures to the catalog item of a wishlist entry."""

    def __init__(self, db: AsyncSession, upload_dir: str, max_bytes: int) -> None:
        self._db = db
        self._upload_dir = upload_dir
        self._max_bytes = max_bytes

    async def _target_item(self, wishlist_item_id: str) -> CatalogItem:
        row = (
            await self._db.execute(
                select(WishlistItem)
                .options(selectinload(WishlistItem.catalog_item))
                .where(WishlistItem.id == wishlist_item_id)
            )
        ).scalar_one_or_none()
        if row is None or row.catalog_item is None:
            raise NotFoundError(f"Wishlist item '{wishlist_item_id}' not found")
        return row.catalog_item

    async def collections(self) -> list[dict]:
        """Collections with at least one open wishlist entry."""
        rows = await self._db.execute(
            select(Collection.id, Collection.name)
            .where(
                Collection.id.in_(
                    select(WishlistItem.collection_id).where(*_OPEN)
                ) | Collection.id.in_(
                    select(WishlistItemCollection.collection_id)
                    .join(WishlistItem, WishlistItem.id == WishlistItemCollection.wishlist_item_id)
                    .where(*_OPEN)
                )
            )
            .order_by(Collection.name)
        )
        return [{"id": r[0], "name": r[1]} for r in rows.all()]

    async def targets(self, q: str | None, collection_id: str | None, limit: int) -> list[dict]:
        """Open wishlist items (searchable by title, filterable by collection)."""
        stmt = (
            select(WishlistItem)
            .options(selectinload(WishlistItem.catalog_item))
            .join(CatalogItem, WishlistItem.catalog_item_id == CatalogItem.id)
            .where(*_OPEN)
            .order_by(CatalogItem.title)
            .limit(limit)
        )
        if q:
            stmt = stmt.where(CatalogItem.title.ilike(f"%{q}%"))
        if collection_id:
            linked = select(WishlistItemCollection.wishlist_item_id).where(
                WishlistItemCollection.collection_id == collection_id
            )
            stmt = stmt.where(
                or_(WishlistItem.collection_id == collection_id, WishlistItem.id.in_(linked))
            )
        rows = (await self._db.execute(stmt)).scalars().all()
        return [
            {
                "id": w.id,
                "title": w.catalog_item.title,
                "pending_images": count_unassigned(w.catalog_item.images),
            }
            for w in rows
        ]

    async def add(
        self,
        wishlist_item_id: str,
        data: bytes,
        *,
        origin_url: str | None,
        page_url: str | None,
        user_id: str | None,
    ) -> dict:
        """Validate, store and append one picture as ``unassigned``.

        Returns the new image entry (with a ``local_url``).

        Raises:
            NotFoundError: Unknown wishlist item.
            FileValidationError: Invalid image.
            DuplicateError: The same picture is already attached to the item.
        """
        item = await self._target_item(wishlist_item_id)
        validate_image(data, self._max_bytes)
        raw_sha = hashlib.sha256(data).hexdigest()
        webp, width, height = await asyncio.to_thread(process_image, data)
        digest = hashlib.sha256(webp).hexdigest()
        url = local_url_for(digest)
        images = [i for i in (item.images or []) if isinstance(i, dict)]
        if any(i.get("url") == url or i.get("sha256") == raw_sha for i in images):
            raise DuplicateError("This image is already attached to the item")
        thumb = await asyncio.to_thread(make_thumbnail, webp)
        root = Path(self._upload_dir)
        await asyncio.to_thread(_write, root / relative_path(digest), webp)
        await asyncio.to_thread(_write, root / thumb_relative_path(digest), thumb)
        await CatalogImageService(self._db, self._upload_dir).register_local(
            digest, url, len(webp), width, height
        )
        entry = {
            "url": url,
            "type": UNASSIGNED_TYPE,
            "source": EXTENSION_SOURCE,
            "manual": True,
            "page_url": (page_url or "")[:MAX_URL_CHARS] or None,
            "origin_url": (origin_url or "")[:MAX_URL_CHARS] or None,
            "sha256": raw_sha,
            "thumb_url": local_url_for(digest).replace(".webp", "_t.webp"),
            "width": width,
            "height": height,
            "added_at": datetime.now(UTC).replace(tzinfo=None).isoformat(timespec="seconds"),
            "contributed_by": user_id,
        }
        entry = {k: v for k, v in entry.items() if v is not None}
        item.images = [*images, entry]
        await self._db.commit()
        invalidate_cache()
        return {**entry, "local_url": url}
