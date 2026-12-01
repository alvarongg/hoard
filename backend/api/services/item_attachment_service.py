"""Document attachments (PDF/image) of a collection item, stored on local disk.

Files live under ``UPLOAD_DIR/_private/attachments`` which is never served
statically: they are only reachable through the authenticated download route.
"""

from __future__ import annotations

import shutil
import uuid
from pathlib import Path

import aiofiles
from fastapi import UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.collection import CollectionItem
from api.models.item_attachment import ItemAttachment
from api.schemas.item_attachment import ALLOWED_ATTACHMENT_TYPES, ATTACHMENT_KINDS
from core.exceptions import FileValidationError, NotFoundError

PRIVATE_DIR = "_private"
ATTACHMENTS_SUBDIR = f"{PRIVATE_DIR}/attachments"
MAX_FILE_NAME_LENGTH = 255
MAX_TITLE_LENGTH = 200
BYTES_PER_MB = 1024 * 1024
#: Leading bytes that identify each allowed type (the client MIME is not trusted).
_SIGNATURES: dict[str, tuple[bytes, ...]] = {
    "application/pdf": (b"%PDF-",),
    "image/jpeg": (b"\xff\xd8\xff",),
    "image/png": (b"\x89PNG\r\n\x1a\n",),
    "image/webp": (b"RIFF",),
}


def _matches_signature(mime: str, head: bytes) -> bool:
    if not head.startswith(_SIGNATURES[mime]):
        return False
    return mime != "image/webp" or head[8:12] == b"WEBP"


def remove_item_attachment_files(upload_dir: str, item_id: str) -> None:
    """Delete every stored attachment file of an item (used when the item is deleted)."""
    shutil.rmtree(Path(upload_dir) / ATTACHMENTS_SUBDIR / item_id, ignore_errors=True)


class ItemAttachmentService:
    """Upload, list, download-path lookup and deletion of item attachments."""

    def __init__(self, db: AsyncSession, upload_dir: str, max_mb: int) -> None:
        self._db = db
        self._root = Path(upload_dir)
        self._max_bytes = max_mb * BYTES_PER_MB

    async def upload(
        self,
        item_id: str,
        file: UploadFile,
        kind: str = "other",
        title: str | None = None,
    ) -> ItemAttachment:
        """Validate and store a document.

        Raises:
            NotFoundError: If the item does not exist.
            FileValidationError: Unsupported type, spoofed content, empty or too large.
        """
        if await self._db.get(CollectionItem, item_id) is None:
            raise NotFoundError(f"Collection item '{item_id}' not found")
        if kind not in ATTACHMENT_KINDS:
            raise FileValidationError(f"Invalid attachment kind '{kind}'")
        mime = file.content_type or ""
        if mime not in ALLOWED_ATTACHMENT_TYPES:
            allowed = ", ".join(sorted(ALLOWED_ATTACHMENT_TYPES))
            raise FileValidationError(f"File type '{mime}' is not allowed. Allowed: {allowed}")
        content = await file.read(self._max_bytes + 1)
        self._validate_content(mime, content)

        relative = f"{ATTACHMENTS_SUBDIR}/{item_id}/{uuid.uuid4()}{ALLOWED_ATTACHMENT_TYPES[mime]}"
        target = self._root / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        async with aiofiles.open(target, "wb") as handle:
            await handle.write(content)

        name = Path(file.filename or "document").name[:MAX_FILE_NAME_LENGTH] or "document"
        attachment = ItemAttachment(
            collection_item_id=item_id,
            kind=kind,
            file_path=relative,
            file_name=name,
            file_size=len(content),
            mime_type=mime,
            title=(title or "").strip()[:MAX_TITLE_LENGTH] or None,
        )
        self._db.add(attachment)
        await self._db.commit()
        await self._db.refresh(attachment)
        return attachment

    async def list_by_item(self, item_id: str) -> list[ItemAttachment]:
        """Attachments of an item, newest first."""
        result = await self._db.execute(
            select(ItemAttachment)
            .where(ItemAttachment.collection_item_id == item_id)
            .order_by(ItemAttachment.uploaded_at.desc())
        )
        return list(result.scalars().all())

    async def get(self, attachment_id: str) -> ItemAttachment:
        """Return one attachment.

        Raises:
            NotFoundError: If it does not exist.
        """
        attachment = await self._db.get(ItemAttachment, attachment_id)
        if attachment is None:
            raise NotFoundError(f"Attachment '{attachment_id}' not found")
        return attachment

    def file_path(self, attachment: ItemAttachment) -> Path:
        """Absolute path of the stored file.

        Raises:
            NotFoundError: If the file is missing or resolves outside the upload dir.
        """
        path = (self._root / attachment.file_path).resolve()
        if not path.is_relative_to(self._root.resolve()) or not path.is_file():
            raise NotFoundError("Attachment file not found on disk")
        return path

    async def delete(self, attachment_id: str) -> None:
        """Delete the record and its file.

        Raises:
            NotFoundError: If the attachment does not exist.
        """
        attachment = await self.get(attachment_id)
        (self._root / attachment.file_path).unlink(missing_ok=True)
        await self._db.delete(attachment)
        await self._db.commit()

    def _validate_content(self, mime: str, content: bytes) -> None:
        if not content:
            raise FileValidationError("The file is empty")
        if len(content) > self._max_bytes:
            raise FileValidationError(
                f"File size exceeds the maximum allowed ({self._max_bytes // BYTES_PER_MB}MB)"
            )
        if not _matches_signature(mime, content[:16]):
            raise FileValidationError("The file content does not match its declared type")
