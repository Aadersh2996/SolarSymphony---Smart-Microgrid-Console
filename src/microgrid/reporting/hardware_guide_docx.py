"""Generate the editable SolarSymphony ESP32 & Low-Voltage Hardware Integration Guide (.docx).

Strictly adheres to safety and honesty boundaries:
  - Marks ESP32 firmware & physical demonstrator clearly as TEMPLATE ONLY / NOT PHYSICALLY VALIDATED.
  - Provides NO unsafe mains wiring instructions and NO fabricated component prices or test data.
  - Requires supervisor review & signed safety checklist before energizing any low-voltage bench setup.
"""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")
import matplotlib.patches as mpatches
import matplotlib.pyplot as plt
from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Inches, Pt, RGBColor

NAVY = "0F2942"
TEAL = "0E7490"
AMBER = "B45309"
LIGHT_BG = "F1F5F9"
WARN_BG = "FEF3C7"
ALT_ROW = "F8FAFC"


def generate_hil_diagram(
    out_path: str | Path = "reports/figures/fig19_esp32_hil_and_isolation_diagram.png",
) -> Path:
    """Create a 300-DPI technical architecture & isolation boundary diagram."""
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)

    fig, ax = plt.subplots(figsize=(11.2, 5.8))
    ax.set_xlim(0, 12.6)
    ax.set_ylim(0, 6.6)
    ax.axis("off")

    def zone(
        x: float, y: float, w: float, h: float, title: str, color: str, ls: str = "--"
    ) -> None:
        r = mpatches.FancyBboxPatch(
            (x, y),
            w,
            h,
            boxstyle="round,pad=0.05,rounding_size=0.16",
            fill=True,
            facecolor=color + "0B",
            edgecolor=color,
            linewidth=1.5,
            linestyle=ls,
        )
        ax.add_patch(r)
        ax.text(
            x + w / 2,
            y + h - 0.16,
            title,
            fontsize=6.7,
            fontweight="bold",
            color=color,
            va="top",
            ha="center",
        )

    def box(x: float, y: float, w: float, h: float, title: str, sub: str, color: str) -> None:
        r = mpatches.FancyBboxPatch(
            (x, y),
            w,
            h,
            boxstyle="round,pad=0.04,rounding_size=0.12",
            fill=True,
            facecolor="white",
            edgecolor=color,
            linewidth=1.35,
        )
        ax.add_patch(r)
        ax.text(
            x + w / 2,
            y + h * 0.66,
            title,
            ha="center",
            va="center",
            fontsize=7.9,
            fontweight="bold",
            color="#0f172a",
        )
        ax.text(
            x + w / 2,
            y + h * 0.30,
            sub,
            ha="center",
            va="center",
            fontsize=6.6,
            color="#334155",
            linespacing=1.22,
        )

    def arrow(
        x1: float,
        y1: float,
        x2: float,
        y2: float,
        label: str = "",
        color: str = "#0f172a",
        ly: float = 0.12,
        va: str = "bottom",
    ) -> None:
        ax.annotate(
            "",
            xy=(x2, y2),
            xytext=(x1, y1),
            arrowprops={"arrowstyle": "-|>", "lw": 1.3, "color": color, "shrinkA": 2, "shrinkB": 2},
        )
        if label:
            ax.text(
                (x1 + x2) / 2,
                (y1 + y2) / 2 + ly,
                label,
                ha="center",
                va=va,
                fontsize=6.0,
                color=color,
                bbox={"facecolor": "white", "edgecolor": "none", "pad": 1.2, "alpha": 0.92},
            )

    # Zone A: Laptop Host (Implemented)
    zone(0.3, 1.0, 4.1, 4.65, "DOMAIN A — HOST LAPTOP (IMPLEMENTED)", "#0284c7", "-")
    box(
        0.65,
        3.85,
        3.4,
        1.15,
        "Plant Simulator & Scenarios",
        "Deterministic 1-min step · N=L−PV\n500 Wh · ±400 W · η=0.95/dir",
        "#0284c7",
    )
    box(
        0.65,
        2.45,
        3.4,
        1.1,
        "ESP32SerialAdapter (Python)",
        "Pydantic v2 Validation · extra='forbid'\n500 ms timeout → 0 W fallback",
        "#0e7490",
    )
    box(
        0.65,
        1.25,
        3.4,
        0.92,
        "Dashboard & Audit Logs",
        "FastAPI · React/WebGL · Runs DB\nSeparates Simulated vs Physical Data",
        "#334155",
    )

    # Zone B: ESP32 HIL (Template Only)
    zone(5.25, 1.0, 2.75, 4.65, "DOMAIN B — ESP32 (TEMPLATE ONLY)", "#d97706", "--")
    box(
        5.55,
        3.35,
        2.15,
        1.65,
        "ESP32 MCU",
        "ESP-IDF C (main.c)\ncJSON Parser (buf=512)\nReactive Ramp Logic\n(float32 parity ≤0.05 W)",
        "#d97706",
    )
    box(
        5.55,
        1.40,
        2.15,
        1.35,
        "Optional I2C Peripherals",
        "OLED Readout (PV W, V_bat)\nIsolated Bus Sensing\n(READ-ONLY in v1)",
        "#64748b",
    )

    # Zone C: Future Low-Voltage Isolated DC Demonstrator
    zone(8.85, 1.0, 3.45, 4.65, "DOMAIN C — LOW-VOLTAGE DC RIG (FUTURE)", "#059669", ":")
    box(
        9.18,
        4.05,
        2.8,
        0.95,
        "Small DC Solar Panel",
        "or Current-Limited Bench PSU\n(Isolated Extra-Low Voltage)",
        "#059669",
    )
    box(
        9.18,
        2.85,
        2.8,
        0.95,
        "Charge Controller + Fuse",
        "Inline DC Fuse + Disconnect\nPolarity Protection (Rated)",
        "#059669",
    )
    box(
        9.18,
        1.65,
        2.8,
        0.95,
        "Protected Battery + BMS",
        "OV / UV / OC / Thermal Cutoff\n+ Optional Low-V DC Load",
        "#059669",
    )

    # Arrows Domain A internal
    arrow(2.35, 3.85, 2.35, 3.55, "", "#0284c7")
    arrow(2.35, 2.45, 2.35, 2.17, "", "#334155")

    # USB UART bidirectional between A and B (horizontal arrows with clean white-backed labels)
    arrow(4.05, 3.30, 5.55, 3.85, "USB UART · 115200 8N1\nState JSON →", "#0f172a", 0.24, "bottom")
    arrow(5.55, 3.45, 4.05, 2.90, "← Cmd JSON\n(B_req, reason)", "#b45309", -0.22, "top")

    # Read-only / isolation barrier between B and C
    ax.plot([8.42, 8.42], [0.85, 5.75], color="#be123c", lw=1.8, ls="-.")
    ax.text(
        8.42,
        5.88,
        "SUPERVISOR-VERIFIED\nLOW-VOLTAGE BOUNDARY",
        ha="center",
        va="bottom",
        fontsize=6.3,
        fontweight="bold",
        color="#be123c",
    )
    arrow(9.18, 2.12, 7.70, 2.12, "V/I sense\n(isolated)", "#059669", 0.14, "bottom")
    arrow(10.58, 4.05, 10.58, 3.80, "", "#059669")
    arrow(10.58, 2.85, 10.58, 2.60, "", "#059669")

    # Safety red footer bar (no mains)
    safety = mpatches.FancyBboxPatch(
        (0.3, 0.2),
        12.0,
        0.52,
        boxstyle="round,pad=0.02,rounding_size=0.08",
        fill=True,
        facecolor="#FEE2E2",
        edgecolor="#BE123C",
        linewidth=1.3,
    )
    ax.add_patch(safety)
    ax.text(
        6.3,
        0.46,
        "MANDATORY SAFETY BOUNDARY: NO UTILITY AC MAINS OR BUILDING CIRCUITS  ·  NO AUTOMATED LOAD ACTUATION  ·  OFFLINE BY DEFAULT",
        ha="center",
        va="center",
        fontsize=6.4,
        fontweight="bold",
        color="#881337",
    )

    ax.set_title(
        "SolarSymphony — Optional ESP32 Hardware-in-the-Loop (HIL) & Low-Voltage Isolation Architecture",
        pad=22,
        fontsize=11.0,
        fontweight="bold",
        color="#0f2942",
    )
    fig.savefig(out, dpi=300, bbox_inches="tight", facecolor="white", pad_inches=0.12)
    plt.close(fig)
    return out


def _set_cell_bg(cell: Any, hex_color: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_pr.append(parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_color}"/>'))


def _set_table_borders(table: Any, color: str = "CBD5E1") -> None:
    table._tbl.tblPr.append(
        parse_xml(
            f"<w:tblBorders {nsdecls('w')}>"
            f'<w:top w:val="single" w:sz="6" w:color="{NAVY}"/>'
            f'<w:bottom w:val="single" w:sz="8" w:color="{NAVY}"/>'
            f'<w:insideH w:val="single" w:sz="4" w:color="{color}"/>'
            '<w:left w:val="none"/><w:right w:val="none"/><w:insideV w:val="none"/>'
            "</w:tblBorders>"
        )
    )


def _add_table(
    doc: Document,
    headers: list[str],
    rows: list[list[str]],
    *,
    caption: str | None = None,
    col_widths_in: list[float] | None = None,
    font_size_pt: float = 8.4,
) -> None:
    if caption:
        cp = doc.add_paragraph()
        cp.paragraph_format.space_before = Pt(8)
        cp.paragraph_format.space_after = Pt(3)
        cp.paragraph_format.keep_with_next = True
        rc = cp.add_run(caption)
        rc.bold = True
        rc.font.size = Pt(9.0)
        rc.font.color.rgb = RGBColor(0x0F, 0x29, 0x42)

    tbl = doc.add_table(rows=1 + len(rows), cols=len(headers))
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl.autofit = False
    _set_table_borders(tbl)

    hdr = tbl.rows[0]
    hdr._tr.get_or_add_trPr().append(OxmlElement("w:tblHeader"))
    hdr._tr.get_or_add_trPr().append(OxmlElement("w:cantSplit"))
    for j, h in enumerate(headers):
        c = hdr.cells[j]
        _set_cell_bg(c, NAVY)
        if col_widths_in and j < len(col_widths_in):
            c.width = Inches(col_widths_in[j])
        p = c.paragraphs[0]
        p.paragraph_format.space_before = Pt(3)
        p.paragraph_format.space_after = Pt(3)
        r = p.add_run(h)
        r.bold = True
        r.font.size = Pt(font_size_pt)
        r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

    for i, rdata in enumerate(rows):
        row = tbl.rows[i + 1]
        row._tr.get_or_add_trPr().append(OxmlElement("w:cantSplit"))
        bg = ALT_ROW if i % 2 == 1 else "FFFFFF"
        for j, val in enumerate(rdata):
            c = row.cells[j]
            _set_cell_bg(c, bg)
            if col_widths_in and j < len(col_widths_in):
                c.width = Inches(col_widths_in[j])
            p = c.paragraphs[0]
            p.paragraph_format.space_before = Pt(2)
            p.paragraph_format.space_after = Pt(2)
            r = p.add_run(str(val))
            r.font.size = Pt(font_size_pt)
            r.font.color.rgb = RGBColor(0x1E, 0x29, 0x3B)

    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(3)


def _add_callout(
    doc: Document, title: str, body: str, border_hex: str = TEAL, bg_hex: str = LIGHT_BG
) -> None:
    tbl = doc.add_table(rows=1, cols=1)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    cell = tbl.cell(0, 0)
    _set_cell_bg(cell, bg_hex)
    cell._tc.get_or_add_tcPr().append(
        parse_xml(
            f"<w:tcBorders {nsdecls('w')}>"
            f'<w:left w:val="single" w:sz="22" w:color="{border_hex}"/>'
            '<w:top w:val="none"/><w:right w:val="none"/><w:bottom w:val="none"/>'
            "</w:tcBorders>"
        )
    )
    p = cell.paragraphs[0]
    p.paragraph_format.space_before = Pt(4)
    p.paragraph_format.space_after = Pt(4)
    rt = p.add_run(f"{title}: ")
    rt.bold = True
    rt.font.size = Pt(9.0)
    rt.font.color.rgb = RGBColor(0x0F, 0x29, 0x42)
    rb = p.add_run(body)
    rb.font.size = Pt(8.8)
    rb.font.color.rgb = RGBColor(0x1E, 0x29, 0x3B)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def _add_code(doc: Document, text: str) -> None:
    tbl = doc.add_table(rows=1, cols=1)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    cell = tbl.cell(0, 0)
    _set_cell_bg(cell, "F1F5F9")
    cell._tc.get_or_add_tcPr().append(
        parse_xml(
            f"<w:tcBorders {nsdecls('w')}>"
            '<w:top w:val="single" w:sz="4" w:color="CBD5E1"/>'
            '<w:bottom w:val="single" w:sz="4" w:color="CBD5E1"/>'
            '<w:left w:val="single" w:sz="12" w:color="0F2942"/>'
            '<w:right w:val="single" w:sz="4" w:color="CBD5E1"/>'
            "</w:tcBorders>"
        )
    )
    p = cell.paragraphs[0]
    p.paragraph_format.space_before = Pt(3)
    p.paragraph_format.space_after = Pt(3)
    r = p.add_run(text)
    r.font.name = "Consolas"
    r.font.size = Pt(8.0)
    r.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def generate_hardware_guide_docx(
    output_path: str | Path = "reports/final/SolarSymphony_Hardware_Integration_Guide.docx",
) -> Path:
    diag_path = generate_hil_diagram()
    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)

    doc = Document()
    for sec in doc.sections:
        sec.top_margin = Inches(0.8)
        sec.bottom_margin = Inches(0.75)
        sec.left_margin = Inches(0.85)
        sec.right_margin = Inches(0.85)
        sec.different_first_page_header_footer = True

        hdr = sec.header.paragraphs[0]
        hdr.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        hr = hdr.add_run("SolarSymphony  |  ESP32 & Low-Voltage Hardware Integration Specification")
        hr.font.size = Pt(8)
        hr.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)

        ftr = sec.footer.paragraphs[0]
        ftr.alignment = WD_ALIGN_PARAGRAPH.CENTER
        fr = ftr.add_run("Hardware Integration Guide (Template / Pre-Bench Review)  ·  Page ")
        fr.font.size = Pt(8)
        fr.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)
        pg = OxmlElement("w:fldSimple")
        pg.set(qn("w:instr"), "PAGE")
        ftr._p.append(pg)

    normal = doc.styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(9.8)
    normal.font.color.rgb = RGBColor(0x1E, 0x29, 0x3B)
    normal.paragraph_format.space_after = Pt(4.5)
    normal.paragraph_format.line_spacing = 1.15

    for lvl, (sz, col) in {
        "Heading 1": (14.5, RGBColor(0x0F, 0x29, 0x42)),
        "Heading 2": (11.5, RGBColor(0x0E, 0x74, 0x90)),
    }.items():
        st = doc.styles[lvl]
        st.font.name = "Calibri"
        st.font.size = Pt(sz)
        st.font.bold = True
        st.font.color.rgb = col
        st.paragraph_format.keep_with_next = True
        st.paragraph_format.space_before = Pt(11 if lvl == "Heading 1" else 7)
        st.paragraph_format.space_after = Pt(3.5)

    # ================= TITLE PAGE =================
    pt = doc.add_paragraph()
    pt.alignment = WD_ALIGN_PARAGRAPH.CENTER
    pt.paragraph_format.space_before = Pt(46)
    rt = pt.add_run("HARDWARE INTEGRATION & SAFETY SPECIFICATION\n")
    rt.bold = True
    rt.font.size = Pt(11)
    rt.font.color.rgb = RGBColor(0x0E, 0x74, 0x90)

    p2 = doc.add_paragraph()
    p2.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p2.paragraph_format.space_before = Pt(14)
    r2 = p2.add_run(
        "SolarSymphony — Optional ESP32\nHardware-in-the-Loop (HIL) & Low-Voltage Demonstrator"
    )
    r2.bold = True
    r2.font.size = Pt(21)
    r2.font.color.rgb = RGBColor(0x0F, 0x29, 0x42)

    p3 = doc.add_paragraph()
    p3.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p3.paragraph_format.space_before = Pt(12)
    r3 = p3.add_run(
        "Companion Engineering Document to:\nRenewable Energy Forecasting & Smart Grid Balancing"
    )
    r3.font.size = Pt(11.5)
    r3.font.color.rgb = RGBColor(0x33, 0x41, 0x55)

    p4 = doc.add_paragraph()
    p4.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p4.paragraph_format.space_before = Pt(20)
    p4.paragraph_format.space_after = Pt(20)
    r4 = p4.add_run("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━")
    r4.font.color.rgb = RGBColor(0xD9, 0x77, 0x06)

    _add_table(
        doc,
        ["Document Control Field", "Value"],
        [
            ["Document Version", "v1.0 (Pre-Hardware Review Draft)"],
            ["Generated (UTC)", datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")],
            [
                "Python Serial Adapter",
                "Implemented & protocol unit-tested (src/microgrid/transport/serial_adapter.py)",
            ],
            [
                "ESP32 Firmware",
                "Template only — NOT compiled or flashed (firmware/esp32/main/main.c)",
            ],
            ["Physical Demonstrator", "NOT BUILT / NOT PHYSICALLY VALIDATED"],
            [
                "Electrical Boundary",
                "Isolated extra-low-voltage DC ONLY — ZERO utility AC mains connection",
            ],
            [
                "Lab Supervisor / Reviewer",
                "[Editable Name & Designation — Required Before Energizing]",
            ],
            ["Student / Team Member(s)", "[Editable Name(s) & Roll Number(s)]"],
        ],
        col_widths_in=[2.3, 4.4],
        font_size_pt=9.2,
    )

    _add_callout(
        doc,
        "IMPORTANT SAFETY NOTICE",
        "This specification defines software contracts, architectural boundaries, indicative component categories, "
        "and a verification checklist. It is NOT a certified mains electrical schematic or wiring instruction. "
        "Do not energize batteries, connect solar panels, or actuate physical loads without qualified supervisor "
        "approval of component ratings, fuse sizing, conductor gauges, and BMS protection.",
        border_hex="BE123C",
        bg_hex="FEE2E2",
    )
    doc.add_page_break()

    # ================= SECTION 1 =================
    doc.add_heading("1. Purpose, Scope & Current Status", level=1)
    doc.add_paragraph(
        "SolarSymphony separates core forecasting, simulation, optimization, and dashboard validation on a laptop "
        "from optional microcontroller experiments on an ESP32. Hardware integration is strictly secondary and "
        "optional: the entire software simulation product runs offline without any connected microcontroller."
    )
    _add_table(
        doc,
        ["Layer / Artifact", "Repository Path", "Current Status", "Verification Done"],
        [
            [
                "Host Serial Adapter",
                "src/microgrid/transport/serial_adapter.py",
                "Implemented",
                "pytest protocol validation (stale/malformed/OOR/extra-field)",
            ],
            [
                "Pydantic Wire Schema",
                "src/microgrid/contracts.py",
                "Implemented",
                "Strict extra='forbid', finite & bound checks",
            ],
            [
                "API Status Endpoint",
                "GET /health (src/microgrid/api/app.py)",
                "Implemented",
                "Reports connected=false & not_physically_validated",
            ],
            [
                "ESP-IDF C Firmware",
                "firmware/esp32/main/main.c",
                "Template Only",
                "Not compiled via idf.py; no ESP32 attached",
            ],
            [
                "Low-Voltage Bench Rig",
                "External hardware (not in repo)",
                "Not Built",
                "Pending supervisor safety review & hardware procurement",
            ],
        ],
        caption="Table 1: Actual Status of Hardware Integration Artifacts",
        col_widths_in=[1.5, 2.3, 1.1, 1.8],
    )

    # ================= SECTION 2 =================
    doc.add_heading("2. Operating Modes & Architecture", level=1)
    doc.add_paragraph(
        "Three hardware-related modes are strictly distinguished from pure historical replay and synthetic scenarios "
        "so simulator outputs are never misrepresented as physical measurements:"
    )
    _add_table(
        doc,
        [
            "Mode",
            "Plant State Source",
            "Decision Engine",
            "Physical Actuation",
            "Digital-Twin Claim Allowed?",
        ],
        [
            [
                "hil",
                "Python simulator",
                "ESP32 over USB serial",
                "None (simulated plant)",
                "No — Simulator with HIL",
            ],
            [
                "physical (read-only)",
                "Low-V DC sensors (future)",
                "Dashboard display only",
                "None (read-only)",
                "No — Telemetry viewer",
            ],
            [
                "Closed-loop DC (future)",
                "Low-V DC sensors",
                "Protected local controller",
                "Low-V DC load switch",
                "Only after empirical validation",
            ],
        ],
        caption="Table 2: Distinction Between HIL, Read-Only Physical Telemetry, and Future Closed-Loop Mode",
        col_widths_in=[1.25, 1.4, 1.35, 1.25, 1.45],
    )

    ip = doc.add_paragraph()
    ip.alignment = WD_ALIGN_PARAGRAPH.CENTER
    ip.paragraph_format.keep_with_next = True
    ip.add_run().add_picture(str(diag_path), width=Inches(6.65))
    cp = doc.add_paragraph()
    cp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    rc = cp.add_run(
        "Figure 1: Three-domain SolarSymphony optional ESP32 HIL and low-voltage isolated DC demonstrator architecture. "
        "Domain A is implemented and verified; Domain B is a firmware template; Domain C is proposed future bench hardware."
    )
    rc.italic = True
    rc.font.size = Pt(8.3)
    rc.font.color.rgb = RGBColor(0x47, 0x55, 0x69)

    # ================= SECTION 3 =================
    doc.add_heading("3. Binding Mathematical Sign Convention & Parity", level=1)
    doc.add_paragraph(
        "Both Python (float64) and ESP32 C firmware (float32) implement the exact same binding convention so "
        "HIL comparisons remain unambiguous:"
    )
    _add_code(
        doc,
        "N_t = load_w_t - pv_w_t                 // Net demand (W)\n"
        "B_t > 0  => Battery DISCHARGING into bus   |   B_t < 0 => CHARGING from bus\n"
        "G_t = N_t - B_t                         // Grid exchange (>0 import, <0 export, SIMULATED)\n"
        "E_min = capacity_wh * 0.15 (75 Wh)      |   E_max = capacity_wh * 0.85 (425 Wh)\n"
        "eta_charge = 0.95, eta_discharge = 0.95 // Directional (round-trip = 0.9025, NOT 0.95)\n"
        "dt_h = 1 / 60 h                         // 1-minute discrete step\n"
        "max_dis = min(400 W, max(0, E_t - E_min) * eta_discharge / dt_h)\n"
        "max_ch  = min(400 W, max(0, E_max - E_t) / (eta_charge * dt_h))",
    )
    doc.add_paragraph(
        "Expected Python-vs-ESP32 numerical parity target on identical trace inputs: |B_esp32 − B_python| <= 0.05 W "
        "(accommodating IEEE-754 float32 vs float64 rounding and %.3f JSON serialization)."
    )

    # ================= SECTION 4 =================
    doc.add_heading("4. USB-Serial Wire Protocol & Failure Handling", level=1)
    doc.add_paragraph(
        "Transport: USB-UART virtual COM port, 115200 baud, 8N1, newline-delimited JSON (one object per line terminated "
        "by '\\n'). The ESP32 template uses a 512-byte receive buffer (buf[512]) and ESP-IDF's cJSON library. "
        "The host adapter enforces a 500 ms default timeout (configurable via SOLARSYMPHONY_ESP32_TIMEOUT_MS)."
    )
    _add_code(
        doc,
        "// Host -> ESP32 (src/microgrid/transport/serial_adapter.py)\n"
        '{"v":1,"run_id":"hil_01","step":42,"time_utc":"2026-12-21T10:00:00+00:00",'
        '"pv_w":100.0,"load_w":300.0,"battery_wh":250.0,"previous_grid_w":150.0,"ramp_limit_w":100.0,"units":"W,Wh"}\n\n'
        "// ESP32 -> Host (validated by Pydantic SerialControlResponse, extra='forbid')\n"
        '{"v":1,"run_id":"hil_01","step":42,"battery_w":50.000,"reason":"ramp_limit","status":"ok"}',
    )
    _add_table(
        doc,
        [
            "Fault / Rejection Case",
            "Host Adapter Fallback",
            "Returned Status & Reason",
            "Verified in pytest?",
        ],
        [
            [
                "Port unset / disconnected",
                "requested_b_w = 0.0 W",
                "timeout · serial_disconnected_fallback",
                "Yes",
            ],
            [
                "Serial read timeout (>500 ms)",
                "requested_b_w = 0.0 W",
                "timeout · serial_timeout_fallback",
                "Logic ready",
            ],
            [
                "Malformed JSON line",
                "requested_b_w = 0.0 W",
                "error · serial_malformed_json_fallback",
                "Yes",
            ],
            [
                "Unknown extra field / schema",
                "requested_b_w = 0.0 W",
                "error · serial_schema_rejected_fallback",
                "Yes",
            ],
            [
                "Wrong schema version (v != 1)",
                "requested_b_w = 0.0 W",
                "error · serial_version_mismatch_<v>",
                "Logic ready",
            ],
            [
                "Mismatched run_id",
                "requested_b_w = 0.0 W",
                "error · serial_run_id_mismatch",
                "Logic ready",
            ],
            [
                "Stale / wrong step ID",
                "requested_b_w = 0.0 W",
                "error · serial_stale_step_<step>",
                "Yes",
            ],
            [
                "Non-finite or |B| > 400 W",
                "requested_b_w = 0.0 W",
                "error · serial_out_of_range_battery_w",
                "Yes",
            ],
        ],
        caption="Table 4: Fail-Safe Serial Rejection & Fallback Matrix",
        col_widths_in=[1.85, 1.4, 2.35, 1.1],
    )
    _add_callout(
        doc,
        "Pre-Bench Protocol Hardening Note",
        "In firmware/esp32/main/main.c, tighten two items before running formal HIL acceptance tests: "
        "(1) verify line length truncation if a future host message exceeds 511 bytes, and "
        "(2) return an explicit error status if jrun is absent or non-string instead of defaulting to 'unknown'.",
        border_hex=AMBER,
        bg_hex=WARN_BG,
    )

    # ================= SECTION 5 =================
    doc.add_heading("5. Indicative Hardware Categories (Supervisor Sizing Required)", level=1)
    doc.add_paragraph(
        "No unverified prices or mandatory vendor SKUs are assumed. The table below lists functional hardware "
        "categories for an isolated extra-low-voltage demonstrator; exact electrical ratings must be chosen by "
        "your lab supervisor to match battery chemistry, panel Voc/Isc, and protection margins."
    )
    _add_table(
        doc,
        [
            "Subsystem Category",
            "Role",
            "Key Selection Criteria (Supervisor Review)",
            "Mandatory Protection",
        ],
        [
            [
                "ESP32 Dev Board",
                "HIL controller & optional telemetry hub",
                "USB-UART bridge, 3.3 V logic, sufficient flash/RAM for ESP-IDF",
                "USB power/current limit; level safety",
            ],
            [
                "Low-V Solar Panel / Bench PSU",
                "DC generation source",
                "Extra-low-voltage DC; bench PSU useful for repeatable indoor tests",
                "Reverse-polarity & current limit",
            ],
            [
                "Charge Controller",
                "Safe PV-to-battery energy transfer",
                "Matched strictly to panel Voc/Isc & battery chemistry",
                "Input/output fusing",
            ],
            [
                "Protected Battery Pack",
                "Low-voltage DC storage",
                "Integrated BMS matching chosen chemistry & capacity",
                "OV, UV, OC & thermal cutoff",
            ],
            [
                "DC V/I Sensors (Read-Only)",
                "Measure panel & battery power (W)",
                "Bus voltage & shunt current rated >= 1.5x max operating value",
                "Common-mode rating & isolation",
            ],
            [
                "Fuses & Physical Disconnect",
                "Hardware safety envelope",
                "DC-rated inline fuses sized to conductor & BMS limits",
                "Mandatory manual kill switch",
            ],
            [
                "Low-V DC Loads (Optional)",
                "Demonstrator load bank",
                "Extra-low-voltage DC only (never AC mains appliances)",
                "Current-limited driver / MOSFET",
            ],
            [
                "I2C OLED Display (Optional)",
                "Local panel W & battery V readout",
                "3.3 V compatible; label SOC as estimated unless coulomb-counted",
                "Pull-up / ESD care",
            ],
        ],
        caption="Table 5: Indicative Functional Component Categories (No Mains Components Permitted)",
        col_widths_in=[1.55, 1.45, 2.25, 1.45],
        font_size_pt=8.0,
    )

    # ================= SECTION 6 =================
    doc.add_heading("6. Step-by-Step Build, Flash & HIL Verification Plan", level=1)
    doc.add_paragraph(
        "Execute these phases strictly in order — do NOT jump straight to connecting sensors or loads:"
    )
    steps = [
        (
            "Stage 1 — Python-Only Serial Dry Check: ",
            "Run `pytest tests/integration/test_api_and_e2e.py` to confirm protocol validation passes with no board attached.",
        ),
        (
            "Stage 2 — Install pyserial & Build Firmware: ",
            "Install `pyserial` into `.venv`, open ESP-IDF shell inside `firmware/esp32/`, run `idf.py set-target esp32`, `idf.py build`, and `idf.py -p COMx flash monitor` (ESP32 powered via USB only, NO battery or PV attached).",
        ),
        (
            "Stage 3 — Bare-Board USB Loopback Parity Test: ",
            "Close `idf.py monitor`. Replay a 50-step fixed trace (normal, discharge clipping, charge clipping, unavoidable ramp, negative input rejection) through both `decide_reactive_ramp()` and `ESP32SerialAdapter`. Verify `|B_esp32 - B_python| <= 0.05 W`, matching `reason`, and zero crashes.",
        ),
        (
            "Stage 4 — Fault Injection Over Serial: ",
            "Send malformed JSON, wrong `v`, mismatched `run_id`, stale `step`, `battery_w=900`, and physically unplug USB to confirm every failure triggers `0.0 W` fallback and logs the expected event.",
        ),
        (
            "Stage 5 — Configure `.env` & Verify Dashboard: ",
            "Set `SOLARSYMPHONY_ESP32_PORT=COMx` in local `.env` (gitignored), restart FastAPI, check `GET /health` reports `pyserial_installed: true`, and confirm the **System / Hardware** view separates physical telemetry from simulated plant data.",
        ),
        (
            "Stage 6 — Optional Read-Only Low-V Sensor Bench Test: ",
            "Only after supervisor signs Section 7 below, attach fused extra-low-voltage PV/charge-controller/BMS-battery assembly and log read-only voltage/current against a calibrated handheld multimeter.",
        ),
    ]
    for lead, body in steps:
        p = doc.add_paragraph()
        p.paragraph_format.left_indent = Inches(0.2)
        rl = p.add_run(lead)
        rl.bold = True
        p.add_run(body)

    _add_code(
        doc,
        "# Windows PowerShell commands (when ESP32 & ESP-IDF are installed)\n"
        ".\\.venv\\Scripts\\python.exe -m pip install pyserial\n"
        "cd firmware\\esp32\n"
        "idf.py set-target esp32\n"
        "idf.py build\n"
        "idf.py -p COM3 flash monitor\n\n"
        "# Optional local .env configuration (DO NOT commit .env)\n"
        "SOLARSYMPHONY_ESP32_PORT=COM3\n"
        "SOLARSYMPHONY_ESP32_BAUD=115200\n"
        "SOLARSYMPHONY_ESP32_TIMEOUT_MS=500",
    )

    # ================= SECTION 7 =================
    doc.add_heading("7. Pre-Energization Safety Checklist & Editable Sign-Off", level=1)
    _add_table(
        doc,
        ["#", "Mandatory Safety Verification Item", "Checked (Y/N)", "Notes / Reading"],
        [
            ["1", "Zero connection to AC utility mains or building electrical panels", "[ ]", ""],
            ["2", "Battery pack includes verified integrated BMS (OV/UV/OC/thermal)", "[ ]", ""],
            ["3", "Inline DC fuse(s) & manual physical disconnect switch installed", "[ ]", ""],
            ["4", "Charge controller ratings verified against panel Voc/Isc & battery", "[ ]", ""],
            ["5", "Voltage/current sensors rated >= 1.5x max bus voltage & current", "[ ]", ""],
            ["6", "Polarity verified with multimeter before energizing any rail", "[ ]", ""],
            ["7", "Bare-board USB HIL parity test passed (|dB| <= 0.05 W)", "[ ]", ""],
            ["8", "Timeout / unplug fallback to 0.0 W verified", "[ ]", ""],
            ["9", "Automated load actuation disabled during initial bench test", "[ ]", ""],
        ],
        caption="Table 7: Pre-Energization Safety Checklist (Complete Before Powering Domain C)",
        col_widths_in=[0.4, 3.65, 1.0, 1.65],
    )
    _add_table(
        doc,
        ["Role", "Name (Editable)", "Signature", "Date"],
        [
            ["Student / Hardware Lead", "[Editable Field]", "[Sign after review]", "[YYYY-MM-DD]"],
            [
                "Faculty / Lab Supervisor",
                "[Editable Field]",
                "[Sign before energizing]",
                "[YYYY-MM-DD]",
            ],
        ],
        caption="Editable Approval Block — No Signatures Pre-Filled",
        col_widths_in=[1.65, 1.9, 1.9, 1.25],
    )

    doc.add_heading("8. Key Companion Files & Verified References", level=1)
    refs = [
        "• Host Serial Adapter: src/microgrid/transport/serial_adapter.py",
        "• Firmware Template: firmware/esp32/main/main.c & firmware/esp32/README.md",
        "• Strict Contracts: src/microgrid/contracts.py & docs/API.md",
        "• Companion Markdown Spec: docs/HARDWARE_INTEGRATION.md",
        "• Safety Boundaries: docs/SAFETY.md",
        "• Main Academic Report: reports/final/SolarSymphony_Academic_Report.docx",
        "• Espressif Systems, ESP-IDF Programming Guide (UART / cJSON / FreeRTOS). https://docs.espressif.com/",
        '• W. Kritzinger et al., "Digital Twin in manufacturing: A categorical literature review and classification," IFAC-PapersOnLine, vol. 51, no. 11, pp. 1016–1022, 2018. doi: 10.1016/j.ifacol.2018.08.474.',
    ]
    for item in refs:
        p = doc.add_paragraph(item)
        p.paragraph_format.space_after = Pt(2.5)
        for r in p.runs:
            r.font.size = Pt(8.8)

    doc.save(str(out))
    print(f"[hw-docx] Saved {out} and diagram {diag_path}", flush=True)
    return out


if __name__ == "__main__":
    generate_hardware_guide_docx()
