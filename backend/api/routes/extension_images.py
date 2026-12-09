"""Browser-extension endpoints to bring pictures from the web to a catalog item."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Form, Query, UploadFile, status

from api.auth import get_current_user
from api.dependencies import get_contributed_image_service
from api.models.user import User
from api.services.contributed_image_service import ContributedImageService

router = APIRouter(prefix="/extension", tags=["extension"])

MAX_TARGETS = 40


@router.get("/image-targets")
async def image_targets(
    q: str | None = Query(None, max_length=200),
    collection_id: str | None = None,
    svc: ContributedImageService = Depends(get_contributed_image_service),
) -> list[dict]:
    """Wishlist items that can receive a picture (searchable, filter by collection)."""
    return await svc.targets(q, collection_id, MAX_TARGETS)


@router.get("/image-collections")
async def image_collections(
    svc: ContributedImageService = Depends(get_contributed_image_service),
) -> list[dict]:
    """Collections that have open wishlist items (for the target filter)."""
    return await svc.collections()


@router.post("/wishlist/{wishlist_item_id}/images", status_code=status.HTTP_201_CREATED)
async def upload_image(
    wishlist_item_id: str,
    file: UploadFile,
    origin_url: str | None = Form(None, max_length=2000),
    page_url: str | None = Form(None, max_length=2000),
    user: User = Depends(get_current_user),
    svc: ContributedImageService = Depends(get_contributed_image_service),
) -> dict:
    """Attach a picture captured in the browser to the wishlist item's catalog item.

    The bytes come from the extension (the backend never fetches ``origin_url``);
    the image is stored as ``unassigned`` until the user picks its part.
    """
    data = await file.read()
    return await svc.add(
        wishlist_item_id, data, origin_url=origin_url, page_url=page_url, user_id=user.id
    )
