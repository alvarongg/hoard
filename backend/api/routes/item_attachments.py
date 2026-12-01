"""REST endpoints for item document attachments (authenticated download)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Form, Query, Response, UploadFile
from fastapi.responses import FileResponse

from api.dependencies import get_item_attachment_service
from api.schemas.item_attachment import AttachmentKind, ItemAttachmentResponse
from api.services.item_attachment_service import ItemAttachmentService

item_attachments_router = APIRouter(prefix="/items", tags=["attachments"])
attachments_router = APIRouter(prefix="/attachments", tags=["attachments"])

#: Inline previews run in a sandbox so a hostile document cannot script the app origin.
_INLINE_HEADERS = {
    "Content-Security-Policy": "sandbox",
    "X-Content-Type-Options": "nosniff",
}


@item_attachments_router.post(
    "/{item_id}/attachments", response_model=ItemAttachmentResponse, status_code=201
)
async def upload_attachment(
    item_id: str,
    file: UploadFile,
    kind: AttachmentKind = Form("other"),
    title: str | None = Form(None, max_length=200),
    service: ItemAttachmentService = Depends(get_item_attachment_service),
) -> ItemAttachmentResponse:
    """Attach a PDF or image document to an item."""
    return await service.upload(item_id, file, kind, title)


@item_attachments_router.get("/{item_id}/attachments", response_model=list[ItemAttachmentResponse])
async def list_attachments(
    item_id: str,
    service: ItemAttachmentService = Depends(get_item_attachment_service),
) -> list[ItemAttachmentResponse]:
    """List the documents attached to an item."""
    return await service.list_by_item(item_id)


@attachments_router.get("/{attachment_id}/download")
async def download_attachment(
    attachment_id: str,
    inline: bool = Query(False, description="Show in the browser (preview) instead of saving"),
    service: ItemAttachmentService = Depends(get_item_attachment_service),
) -> FileResponse:
    """Download (or preview with ``inline=true``) an attachment; requires a session."""
    attachment = await service.get(attachment_id)
    return FileResponse(
        service.file_path(attachment),
        media_type=attachment.mime_type,
        filename=attachment.file_name,
        content_disposition_type="inline" if inline else "attachment",
        headers=_INLINE_HEADERS,
    )


@attachments_router.delete("/{attachment_id}", status_code=204, response_class=Response)
async def delete_attachment(
    attachment_id: str,
    service: ItemAttachmentService = Depends(get_item_attachment_service),
) -> None:
    """Delete an attachment and its file."""
    await service.delete(attachment_id)
