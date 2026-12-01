"""Pydantic v2 schemas for item document attachments."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from api.schemas._types import StrUUID

ATTACHMENT_KINDS = ("invoice", "manual", "certificate", "other")
AttachmentKind = Literal["invoice", "manual", "certificate", "other"]
#: MIME type -> stored extension. The extension never comes from the client.
ALLOWED_ATTACHMENT_TYPES: dict[str, str] = {
    "application/pdf": ".pdf",
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}


class ItemAttachmentResponse(BaseModel):
    """Metadata of an attachment (the file itself is served by the download route)."""

    id: StrUUID
    collection_item_id: StrUUID
    kind: str = Field(..., description="invoice | manual | certificate | other")
    file_name: str
    file_size: int
    mime_type: str
    title: str | None = None
    uploaded_at: datetime

    model_config = ConfigDict(from_attributes=True)
