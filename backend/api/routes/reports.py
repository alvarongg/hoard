"""REST endpoints for ROI / P&L and insurance reports.

The report currency (``currency=USD|ARS``) is read by the service dependencies.
"""

from __future__ import annotations

import asyncio
import re
from typing import Literal

from fastapi import APIRouter, Depends, Query, Response

from api.dependencies import get_insurance_report_service, get_roi_service
from api.schemas.reports import RoiReport
from api.services.insurance_report_service import InsuranceReportService
from api.services.roi_csv import roi_report_csv
from api.services.roi_service import RoiService
from core.exceptions import ValidationError
from utils.insurance_render import render_html, render_pdf

router = APIRouter(prefix="/reports", tags=["reports"])
UUID_PATTERN = re.compile(r"^[0-9a-fA-F-]{32,36}$")


@router.get("/roi", response_model=RoiReport)
async def roi_report(
    collection_id: str | None = Query(None),
    category_id: str | None = Query(None),
    service: RoiService = Depends(get_roi_service),
) -> RoiReport:
    """ROI and P&L (realized vs unrealized) per item, collection, category and total."""
    return await service.report(collection_id, category_id)


@router.get("/roi.csv")
async def roi_report_csv_download(
    collection_id: str | None = Query(None),
    category_id: str | None = Query(None),
    service: RoiService = Depends(get_roi_service),
) -> Response:
    """Download the ROI report as CSV."""
    report = await service.report(collection_id, category_id)
    return Response(
        content=roi_report_csv(report),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="roi-report.csv"'},
    )


@router.get("/insurance")
async def insurance_report(
    format: Literal["pdf", "html"] = Query("pdf"),
    collection_id: str | None = Query(None),
    item_ids: list[str] | None = Query(None),
    service: InsuranceReportService = Depends(get_insurance_report_service),
) -> Response:
    """Insurance inventory for a collection or a selection of items (PDF or printable HTML)."""
    if not collection_id and not item_ids:
        raise ValidationError("collection_id or item_ids is required")
    if any(not UUID_PATTERN.match(i) for i in item_ids or []):
        raise ValidationError("item_ids must be UUIDs")
    data = await service.collect(collection_id, item_ids)
    if format == "html":
        return Response(content=render_html(data), media_type="text/html; charset=utf-8")
    pdf = await asyncio.to_thread(render_pdf, data)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="insurance-report.pdf"'},
    )
