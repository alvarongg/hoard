"""Local rendering of the insurance report: PDF (reportlab) and printable HTML."""

from __future__ import annotations

import base64
import io
from html import escape
from xml.sax.saxutils import escape as xml_escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from api.services.insurance_report_service import InsuranceData

TITLE = "Insurance inventory report"
COLUMNS = ("Photo", "Item", "Serial", "Condition", "Estimated value")
THUMB_MM = 18


def _money(value, currency: str) -> str:  # noqa: ANN001
    return "-" if value is None else f"{value:,.2f} {currency}"


def render_pdf(data: InsuranceData) -> bytes:
    """Render the report as a PDF document."""
    styles = getSampleStyleSheet()
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, title=TITLE, author="H.O.A.R.D.",
                            leftMargin=15 * mm, rightMargin=15 * mm)
    cell = styles["BodyText"]
    table_rows: list[list[object]] = [list(COLUMNS)]
    for row in data.rows:
        thumb = (
            Image(io.BytesIO(row.thumbnail), width=THUMB_MM * mm, height=THUMB_MM * mm,
                  kind="proportional")
            if row.thumbnail else ""
        )
        table_rows.append([
            thumb,
            Paragraph(f"<b>{xml_escape(row.title)}</b><br/>{xml_escape(row.collection)}", cell),
            Paragraph(xml_escape(row.serial), cell),
            Paragraph(xml_escape(row.condition), cell),
            _money(row.value, data.currency),
        ])
    table_rows.append(["", "", "", "TOTAL", _money(data.total, data.currency)])
    table = Table(table_rows, repeatRows=1,
                  colWidths=[22 * mm, 66 * mm, 32 * mm, 24 * mm, 34 * mm])
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1f2937")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.25, colors.grey),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
        ("ALIGN", (-1, 0), (-1, -1), "RIGHT"),
    ]))
    meta = f"Date: {data.generated_on.isoformat()} | Currency: {data.currency} | " \
           f"Items: {len(data.rows)}"
    doc.build([Paragraph(TITLE, styles["Title"]), Paragraph(meta, styles["Normal"]),
               Spacer(1, 6 * mm), table])
    return buf.getvalue()


def render_html(data: InsuranceData) -> str:
    """Render a self-contained printable HTML page (no external assets)."""
    body = []
    for row in data.rows:
        img = (
            f'<img alt="" src="data:image/jpeg;base64,'
            f'{base64.b64encode(row.thumbnail).decode()}" width="72">'
            if row.thumbnail else ""
        )
        body.append(
            f"<tr><td>{img}</td><td><strong>{escape(row.title)}</strong><br>"
            f"{escape(row.collection)}</td><td>{escape(row.serial)}</td>"
            f"<td>{escape(row.condition)}</td>"
            f'<td class="num">{escape(_money(row.value, data.currency))}</td></tr>'
        )
    head = "".join(f"<th scope='col'>{c}</th>" for c in COLUMNS)
    return (
        "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
        f"<title>{TITLE}</title><style>"
        "body{font-family:sans-serif;margin:24px}table{border-collapse:collapse;width:100%}"
        "th,td{border:1px solid #999;padding:6px;text-align:left;vertical-align:middle}"
        "th{background:#1f2937;color:#fff}.num{text-align:right}"
        "@media print{body{margin:0}tr{page-break-inside:avoid}}"
        f"</style></head><body><main><h1>{TITLE}</h1>"
        f"<p>Date: {data.generated_on.isoformat()} | Currency: {escape(data.currency)} | "
        f"Items: {len(data.rows)}</p><table><thead><tr>{head}</tr></thead>"
        f"<tbody>{''.join(body)}</tbody><tfoot><tr><th scope='row' colspan='4'>TOTAL</th>"
        f"<td class='num'>{escape(_money(data.total, data.currency))}</td></tr></tfoot>"
        "</table></main></body></html>"
    )
