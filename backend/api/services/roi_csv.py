"""CSV rendering of the ROI / P&L report (local, no external deps)."""

from __future__ import annotations

import csv
import io

from api.schemas.reports import RoiReport

HEADER = (
    "collection", "category", "item", "status", "currency", "cost", "proceeds",
    "current_value", "realized_pnl", "unrealized_pnl", "roi_percentage", "incomplete",
)
FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def _safe(value: str) -> str:
    """Neutralise spreadsheet formula injection in free-text cells."""
    return f"'{value}" if value.startswith(FORMULA_PREFIXES) else value


def _cell(value: object) -> str:
    return "" if value is None else str(value)


def roi_report_csv(report: RoiReport) -> str:
    """Return one CSV row per item followed by a TOTAL row."""
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(HEADER)
    for i in report.items:
        writer.writerow([
            _safe(i.collection_name), _safe(i.sub_category_name or ""), _safe(i.title),
            i.status, report.currency, i.cost, i.proceeds, _cell(i.current_value),
            _cell(i.realized_pnl), _cell(i.unrealized_pnl), _cell(i.roi_percentage),
            "yes" if i.incomplete else "no",
        ])
    t = report.total
    writer.writerow([
        "TOTAL", "", "", "", report.currency, t.cost, t.proceeds, t.current_value,
        t.realized_pnl, t.unrealized_pnl, _cell(t.roi_percentage), "",
    ])
    return out.getvalue()
