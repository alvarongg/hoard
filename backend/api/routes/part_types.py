"""Part types library (admin writes, any user reads)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response

from api.auth import require_admin
from api.dependencies import get_part_type_service
from api.schemas.part_type import PartTypeCreate, PartTypeResponse, PartTypeUpdate
from api.services.part_type_service import PartTypeService

router = APIRouter(prefix="/part-types", tags=["part-types"])
_ADMIN = [Depends(require_admin)]


@router.get("", response_model=list[PartTypeResponse])
async def list_part_types(
    q: str | None = Query(None),
    service: PartTypeService = Depends(get_part_type_service),
):
    return await service.list(q)


@router.post("", response_model=PartTypeResponse, status_code=201, dependencies=_ADMIN)
async def create_part_type(
    data: PartTypeCreate, service: PartTypeService = Depends(get_part_type_service)
):
    return await service.create(data)


@router.put("/{part_type_id}", response_model=PartTypeResponse, dependencies=_ADMIN)
async def update_part_type(
    part_type_id: str,
    data: PartTypeUpdate,
    service: PartTypeService = Depends(get_part_type_service),
):
    return await service.update(part_type_id, data)


@router.delete(
    "/{part_type_id}", status_code=204, response_class=Response, dependencies=_ADMIN
)
async def delete_part_type(
    part_type_id: str, service: PartTypeService = Depends(get_part_type_service)
) -> None:
    await service.delete(part_type_id)
