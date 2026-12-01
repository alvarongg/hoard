"""REST endpoints for image uploads and management.

Images are nested under collection items for upload/listing, and have
standalone endpoints for deletion.

Requirements: REQ-009
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response, UploadFile

from api.dependencies import get_image_service
from api.schemas.image import (
    ImageOrder,
    ImageUpdate,
    ImageUploadResponse,
    ItemImageResponse,
)
from api.services.image_service import ImageService

# ------------------------------------------------------------------
# Images nested under items: POST/GET /items/{item_id}/images
# ------------------------------------------------------------------

item_images_router = APIRouter(prefix="/items", tags=["images"])


@item_images_router.post(
    "/{item_id}/images",
    response_model=ImageUploadResponse,
    status_code=201,
)
async def upload_image(
    item_id: str,
    file: UploadFile,
    component_key: str | None = Query(None, max_length=50),
    service: ImageService = Depends(get_image_service),
) -> ImageUploadResponse:
    """Upload an image for a collection item, optionally tagged with a part."""
    return await service.upload(item_id, file, component_key)


@item_images_router.put(
    "/{item_id}/images/order",
    response_model=list[ItemImageResponse],
)
async def reorder_item_images(
    item_id: str,
    data: ImageOrder,
    service: ImageService = Depends(get_image_service),
) -> list[ItemImageResponse]:
    """Set the display order of an item's photos."""
    return await service.reorder(item_id, data.ids)


@item_images_router.get(
    "/{item_id}/images",
    response_model=list[ItemImageResponse],
)
async def list_item_images(
    item_id: str,
    service: ImageService = Depends(get_image_service),
) -> list[ItemImageResponse]:
    """List all images for a collection item."""
    return await service.list_by_item(item_id)


# ------------------------------------------------------------------
# Standalone image endpoints: DELETE /images/{image_id}
# ------------------------------------------------------------------

images_router = APIRouter(prefix="/images", tags=["images"])


@images_router.delete(
    "/{image_id}", status_code=204, response_class=Response,
)
async def delete_image(
    image_id: str,
    service: ImageService = Depends(get_image_service),
) -> None:
    """Delete an image by id."""
    await service.delete(image_id)


@images_router.patch("/{image_id}", response_model=ItemImageResponse)
async def update_image(
    image_id: str,
    data: ImageUpdate,
    service: ImageService = Depends(get_image_service),
) -> ItemImageResponse:
    """Tag a photo with a part, make it primary or edit its description."""
    return await service.update(image_id, data)
