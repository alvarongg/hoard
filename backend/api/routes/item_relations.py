"""REST endpoints for relations between owned copies."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Response

from api.dependencies import get_item_relation_service
from api.schemas.item_relation import ItemRelationCreate, ItemRelationResponse
from api.services.item_relation_service import ItemRelationService

relations_router = APIRouter(tags=["item-relations"])


@relations_router.get("/items/{item_id}/relations", response_model=list[ItemRelationResponse])
async def list_relations(
    item_id: str,
    service: ItemRelationService = Depends(get_item_relation_service),
) -> list[dict]:
    """Items linked to this one (game, manual, box, DLC, console...), both directions."""
    return await service.list_for_item(item_id)


@relations_router.post(
    "/items/{item_id}/relations", response_model=ItemRelationResponse, status_code=201
)
async def create_relation(
    item_id: str,
    data: ItemRelationCreate,
    service: ItemRelationService = Depends(get_item_relation_service),
) -> dict:
    """Link another owned item to this one."""
    return await service.create(item_id, data)


@relations_router.delete("/item-relations/{relation_id}", status_code=204, response_class=Response)
async def delete_relation(
    relation_id: str,
    service: ItemRelationService = Depends(get_item_relation_service),
) -> None:
    """Remove a relation (the items are untouched)."""
    await service.delete(relation_id)
