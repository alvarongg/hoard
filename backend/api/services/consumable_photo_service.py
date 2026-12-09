"""Optional photo of a consumable, stored on local disk and served through the API."""

from __future__ import annotations

import uuid
from pathlib import Path

import aiofiles
from fastapi import UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.consumable import Consumable
from core.exceptions import FileValidationError, NotFoundError

PHOTOS_SUBDIR = "_private/consumables"
BYTES_PER_MB = 1024 * 1024
MAX_PHOTO_MB = 8
#: MIME -> (stored extension, leading bytes). The client MIME and name are not trusted.
_IMAGE_TYPES: dict[str, tuple[str, bytes]] = {
    "image/jpeg": (".jpg", b"\xff\xd8\xff"),
    "image/png": (".png", b"\x89PNG\r\n\x1a\n"),
    "image/webp": (".webp", b"RIFF"),
}


class ConsumablePhotoService:
    """Upload, resolve and delete the photo of a consumable."""

    def __init__(self, db: AsyncSession, upload_dir: str) -> None:
        self._db = db
        self._root = Path(upload_dir)

    async def set_photo(self, consumable_id: str, file: UploadFile) -> Consumable:
        """Validate and store the image, replacing any previous one.

        Raises:
            NotFoundError: Unknown or deleted consumable.
            FileValidationError: Unsupported type, spoofed content, empty or too large.
        """
        consumable = await self._get(consumable_id)
        mime = file.content_type or ""
        if mime not in _IMAGE_TYPES:
            raise FileValidationError(f"File type '{mime}' is not allowed")
        content = await file.read(MAX_PHOTO_MB * BYTES_PER_MB + 1)
        self._validate(mime, content)
        relative = f"{PHOTOS_SUBDIR}/{consumable_id}-{uuid.uuid4().hex}{_IMAGE_TYPES[mime][0]}"
        target = self._root / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        async with aiofiles.open(target, "wb") as handle:
            await handle.write(content)
        self._remove_file(consumable.photo_path)
        consumable.photo_path = relative
        await self._db.commit()
        await self._db.refresh(consumable)
        return consumable

    async def remove_photo(self, consumable_id: str) -> Consumable:
        consumable = await self._get(consumable_id)
        self._remove_file(consumable.photo_path)
        consumable.photo_path = None
        await self._db.commit()
        await self._db.refresh(consumable)
        return consumable

    async def photo_file(self, consumable_id: str) -> tuple[Path, str]:
        """Absolute path and MIME type of the photo.

        Raises:
            NotFoundError: No photo, or the file is missing or outside the upload dir.
        """
        consumable = await self._get(consumable_id)
        if not consumable.photo_path:
            raise NotFoundError("This consumable has no photo")
        path = (self._root / consumable.photo_path).resolve()
        if not path.is_relative_to(self._root.resolve()) or not path.is_file():
            raise NotFoundError("Photo file not found on disk")
        mime = next(m for m, (ext, _) in _IMAGE_TYPES.items() if ext == path.suffix)
        return path, mime

    async def _get(self, consumable_id: str) -> Consumable:
        found = await self._db.get(Consumable, consumable_id)
        if found is None or found.deleted_at is not None:
            raise NotFoundError(f"Consumable '{consumable_id}' not found")
        return found

    def _remove_file(self, relative: str | None) -> None:
        if relative:
            (self._root / relative).unlink(missing_ok=True)

    @staticmethod
    def _validate(mime: str, content: bytes) -> None:
        if not content:
            raise FileValidationError("The file is empty")
        if len(content) > MAX_PHOTO_MB * BYTES_PER_MB:
            raise FileValidationError(f"The photo exceeds {MAX_PHOTO_MB}MB")
        head = content[:16]
        if not head.startswith(_IMAGE_TYPES[mime][1]):
            raise FileValidationError("The file content does not match its declared type")
        if mime == "image/webp" and head[8:12] != b"WEBP":
            raise FileValidationError("The file content does not match its declared type")
