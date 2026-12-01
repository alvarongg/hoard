"""REST endpoints for custom field definitions per sub-category."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response

from api.auth import require_admin
from api.dependencies import get_field_schema_service
from api.schemas.field_schema import FieldSchemaCreate, FieldSchemaResponse, FieldSchemaUpdate
from api.services.field_schema_service import FieldSchemaService

router = APIRouter(prefix="/field-schemas", tags=["field-schemas"])
_ADMIN = [Depends(require_admin)]


@router.get("", response_model=list[FieldSchemaResponse])
async def list_field_schemas(
    sub_category_id: str = Query(...),
    service: FieldSchemaService = Depends(get_field_schema_service),
) -> list[FieldSchemaResponse]:
    """Custom fields defined for a sub-category."""
    return await service.list(sub_category_id)  # type: ignore[return-value]


@router.post("", response_model=FieldSchemaResponse, status_code=201, dependencies=_ADMIN)
async def create_field_schema(
    data: FieldSchemaCreate,
    service: FieldSchemaService = Depends(get_field_schema_service),
) -> FieldSchemaResponse:
    """Define a custom field (admin)."""
    return await service.create(data)  # type: ignore[return-value]


@router.put("/{field_id}", response_model=FieldSchemaResponse, dependencies=_ADMIN)
async def update_field_schema(
    field_id: str,
    data: FieldSchemaUpdate,
    service: FieldSchemaService = Depends(get_field_schema_service),
) -> FieldSchemaResponse:
    """Edit a custom field (admin)."""
    return await service.update(field_id, data)  # type: ignore[return-value]


@router.delete("/{field_id}", status_code=204, response_class=Response, dependencies=_ADMIN)
async def delete_field_schema(
    field_id: str,
    service: FieldSchemaService = Depends(get_field_schema_service),
) -> Response:
    """Delete a custom field definition (admin)."""
    await service.delete(field_id)
    return Response(status_code=204)
