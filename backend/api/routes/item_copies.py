"""Endpoints for duplicate detection and comparing copies of an item."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from api.dependencies import get_db
from api.services.item_copies_service import ItemCopiesService

router = APIRouter(tags=["item-copies"])


def get_item_copies_service(db: AsyncSession = Depends(get_db)) -> ItemCopiesService:
    """Provide an ItemCopiesService instance."""
    return ItemCopiesService(db)


@router.get("/collections/{collection_id}/duplicate-check")
async def duplicate_check(
    collection_id: str,
    catalog_item_id: str = Query(...),
    service: ItemCopiesService = Depends(get_item_copies_service),
) -> dict:
    """Existing copies of a catalog item, in this collection and in others."""
    return await service.duplicate_check(collection_id, catalog_item_id)


@router.get("/items/{item_id}/copies")
async def compare_copies(
    item_id: str,
    collection_id: str | None = Query(None),
    service: ItemCopiesService = Depends(get_item_copies_service),
) -> dict:
    """Compare the sibling copies of an item (overall and per part)."""
    return await service.compare(item_id, collection_id)
