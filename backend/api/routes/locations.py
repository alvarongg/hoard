"""Locations tree, QR labels, landing resolution and inventory audits."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi import Path as PathParam

from api.dependencies import get_inventory_audit_service, get_label_service, get_location_service
from api.schemas.location import (
    AuditApply,
    AuditApplyResult,
    AuditCreate,
    AuditListItem,
    AuditMark,
    AuditResponse,
    AuditScan,
    Label,
    LabelRequest,
    LocationCreate,
    LocationDetail,
    LocationItem,
    LocationNode,
    LocationResponse,
    LocationUpdate,
    MoveItemsRequest,
    MoveItemsResponse,
    ResolvedTarget,
)
from api.services.inventory_audit_service import InventoryAuditService
from api.services.label_service import LabelService
from api.services.location_service import LocationService
from api.services.qr_service import qr_png, qr_svg
from core.config import Settings, get_settings
from core.exceptions import ValidationError

_AUDIT_SERVICE = Depends(get_inventory_audit_service)

router = APIRouter(prefix="/locations", tags=["locations"])
qr_router = APIRouter(prefix="/qr", tags=["qr"])
audits_router = APIRouter(prefix="/audits", tags=["audits"])
resolve_router = APIRouter(prefix="/resolve", tags=["qr"])

_KIND = PathParam(..., pattern="^(location|item)$")


def public_base_url(request: Request, settings: Settings) -> str:
    """Base URL encoded in labels: PUBLIC_BASE_URL, else the request's own origin."""
    return (settings.PUBLIC_BASE_URL or str(request.base_url)).rstrip("/")


@router.get("", response_model=list[LocationNode])
async def location_tree(service: LocationService = Depends(get_location_service)):
    """Full tree with item counts."""
    return await service.list_tree()


@router.post("", response_model=LocationResponse, status_code=201)
async def create_location(
    data: LocationCreate, service: LocationService = Depends(get_location_service)
):
    return await service.create(data)


@router.post("/move-items", response_model=MoveItemsResponse)
async def move_items(
    data: MoveItemsRequest, service: LocationService = Depends(get_location_service)
) -> MoveItemsResponse:
    """Assign many items to a location in one call."""
    return MoveItemsResponse(moved=await service.move_items(data.item_ids, data.location_id))


@router.get("/unassigned/items", response_model=list[LocationItem])
async def unassigned_items(
    q: str | None = Query(None, max_length=200),
    service: LocationService = Depends(get_location_service),
):
    """Items without a location, to assign them."""
    return await service.unassigned_items(q)


@router.get("/assignable/items", response_model=list[LocationItem])
async def assignable_items(
    q: str | None = Query(None, max_length=200),
    collection_id: str | None = Query(None),
    exclude_location_id: str | None = Query(None),
    limit: int = Query(200, ge=1, le=500),
    service: LocationService = Depends(get_location_service),
):
    """Collection items to put in a location, with the one they have now."""
    return await service.assignable_items(q, collection_id, exclude_location_id, limit)


@router.get("/{location_id}", response_model=LocationDetail)
async def get_location(
    location_id: str, service: LocationService = Depends(get_location_service)
):
    return await service.detail(location_id)


@router.put("/{location_id}", response_model=LocationResponse)
async def update_location(
    location_id: str,
    data: LocationUpdate,
    service: LocationService = Depends(get_location_service),
):
    return await service.update(location_id, data)


@router.delete("/{location_id}", status_code=204, response_class=Response)
async def delete_location(
    location_id: str, service: LocationService = Depends(get_location_service)
) -> None:
    await service.delete(location_id)


@router.get("/{location_id}/items", response_model=list[LocationItem])
async def location_items(
    location_id: str,
    include_descendants: bool = Query(True),
    service: LocationService = Depends(get_location_service),
):
    """What is here."""
    return await service.items_in(location_id, include_descendants)


# --- QR / labels -----------------------------------------------------------


@qr_router.post("/labels", response_model=list[Label])
async def build_labels(
    data: LabelRequest,
    request: Request,
    settings: Settings = Depends(get_settings),
    service: LabelService = Depends(get_label_service),
):
    """Label data (title, URL, inline SVG QR) for the printable sheet."""
    return await service.build_labels(data.labels, public_base_url(request, settings))


@qr_router.get("/{kind}/{entity_id}.{fmt}")
async def qr_image(
    request: Request,
    entity_id: str,
    fmt: str,
    kind: str = _KIND,
    settings: Settings = Depends(get_settings),
    service: LabelService = Depends(get_label_service),
) -> Response:
    """Download the QR of an item/location as PNG or SVG."""
    if fmt not in ("png", "svg"):
        raise ValidationError("Format must be png or svg")
    url = await service.single_url(kind, entity_id, public_base_url(request, settings))
    headers = {"Content-Disposition": f'attachment; filename="qr-{kind}-{entity_id}.{fmt}"'}
    if fmt == "svg":
        return Response(qr_svg(url), media_type="image/svg+xml", headers=headers)
    return Response(qr_png(url), media_type="image/png", headers=headers)


@resolve_router.get("/{kind}/{entity_id}", response_model=ResolvedTarget)
async def resolve_target(
    entity_id: str, kind: str = _KIND, service: LabelService = Depends(get_label_service)
):
    """Landing helper for /l/<id> and /i/<id>: returns the route to open."""
    return await service.resolve(kind, entity_id)


# --- audits ----------------------------------------------------------------


@audits_router.get("", response_model=list[AuditListItem])
async def list_audits(
    location_id: str | None = Query(None),
    service: InventoryAuditService = _AUDIT_SERVICE,
):
    return await service.list(location_id)


@audits_router.post("", response_model=AuditResponse, status_code=201)
async def create_audit(data: AuditCreate, service: InventoryAuditService = _AUDIT_SERVICE):
    return await service.create(data)


@audits_router.get("/{audit_id}", response_model=AuditResponse)
async def get_audit(audit_id: str, service: InventoryAuditService = _AUDIT_SERVICE):
    return await service.get(audit_id)


@audits_router.post("/{audit_id}/mark", response_model=AuditResponse)
async def mark_item(
    audit_id: str, data: AuditMark, service: InventoryAuditService = _AUDIT_SERVICE
):
    return await service.mark(audit_id, data.item_id, data.status)


@audits_router.post("/{audit_id}/scan", response_model=AuditResponse)
async def scan_code(
    audit_id: str, data: AuditScan, service: InventoryAuditService = _AUDIT_SERVICE
):
    """Mark the item behind a scanned/typed code (label URL or item id) as found."""
    return await service.scan(audit_id, data.code)


@audits_router.post("/{audit_id}/close", response_model=AuditResponse)
async def close_audit(audit_id: str, service: InventoryAuditService = _AUDIT_SERVICE):
    """Close the audit: items never seen become 'missing'."""
    return await service.close(audit_id)


@audits_router.post("/{audit_id}/apply", response_model=AuditApplyResult)
async def apply_audit(
    audit_id: str,
    data: AuditApply | None = None,
    service: InventoryAuditService = _AUDIT_SERVICE,
):
    """Apply corrections: surplus items move here; optionally unassign missing ones."""
    return await service.apply(audit_id, bool(data and data.unassign_missing))


@audits_router.delete("/{audit_id}", status_code=204, response_class=Response)
async def delete_audit(audit_id: str, service: InventoryAuditService = _AUDIT_SERVICE) -> None:
    await service.delete(audit_id)
