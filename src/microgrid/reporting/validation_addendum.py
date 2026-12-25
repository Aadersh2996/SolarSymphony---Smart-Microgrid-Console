"""Generate editable Word (.docx) Conference Validation Addendum from real artifacts."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls
from docx.shared import Inches, Pt, RGBColor

NAVY = "0F2942"
ALT_ROW = "F8FAFC"


def _set_cell_bg(cell: Any, hex_color: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_pr.append(parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_color}"/>'))


def _set_table_borders(table: Any, color: str = "CBD5E1") -> None:
    tbl_pr = table._tbl.tblPr
    tbl_pr.append(
        parse_xml(
            f"<w:tblBorders {nsdecls('w')}>"
            f'<w:top w:val="single" w:sz="6" w:color="{NAVY}"/>'
            f'<w:bottom w:val="single" w:sz="8" w:color="{NAVY}"/>'
            f'<w:insideH w:val="single" w:sz="4" w:color="{color}"/>'
            f'<w:left w:val="none"/><w:right w:val="none"/><w:insideV w:val="none"/>'
            f"</w:tblBorders>"
        )
    )


def _add_table(doc: Document, headers: list[str], rows: list[list[str]], caption: str) -> None:
    cp = doc.add_paragraph()
    cp.paragraph_format.space_before = Pt(8)
    cp.paragraph_format.space_after = Pt(3)
    cp.paragraph_format.keep_with_next = True
    r = cp.add_run(caption)
    r.bold = True
    r.font.size = Pt(9.0)
    r.font.color.rgb = RGBColor(0x0F, 0x29, 0x42)

    tbl = doc.add_table(rows=1 + len(rows), cols=len(headers))
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    _set_table_borders(tbl)

    hdr = tbl.rows[0]
    hdr._tr.get_or_add_trPr().append(OxmlElement("w:tblHeader"))
    for j, h in enumerate(headers):
        cell = hdr.cells[j]
        _set_cell_bg(cell, NAVY)
        p = cell.paragraphs[0]
        p.paragraph_format.space_before = Pt(3)
        p.paragraph_format.space_after = Pt(3)
        run = p.add_run(str(h))
        run.bold = True
        run.font.size = Pt(8.0)
        run.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

    for i, rvals in enumerate(rows):
        row = tbl.rows[i + 1]
        row._tr.get_or_add_trPr().append(OxmlElement("w:cantSplit"))
        bg = ALT_ROW if i % 2 == 1 else "FFFFFF"
        for j, val in enumerate(rvals):
            cell = row.cells[j]
            _set_cell_bg(cell, bg)
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(2)
            p.paragraph_format.space_after = Pt(2)
            run = p.add_run(str(val))
            run.font.size = Pt(8.0)


def generate_validation_addendum_docx(
    *,
    summary_path: str | Path = "experiments/validation/validation_summary.json",
    figures_dir: str | Path = "reports/validation/figures",
    output_path: str | Path = "reports/final/SolarSymphony_Conference_Validation_Addendum.docx",
) -> Path:
    """Build an editable DOCX conference validation addendum solely from live validation outputs."""
    sum_p = Path(summary_path)
    if not sum_p.exists():
        raise FileNotFoundError(
            f"Validation summary missing: {sum_p}. Run `python -m microgrid.cli validate` first."
        )
    data = json.loads(sum_p.read_text(encoding="utf-8"))
    proto = data.get("protocol", {})
    m1 = data.get("milestone1_audit", {})
    fig_dir = Path(figures_dir)
    out_p = Path(output_path)
    out_p.parent.mkdir(parents=True, exist_ok=True)

    doc = Document()
    title = doc.add_paragraph()
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    tr = title.add_run("SolarSymphony — Conference Validation Addendum")
    tr.bold = True
    tr.font.size = Pt(18)
    tr.font.color.rgb = RGBColor(0x0F, 0x29, 0x42)

    sub = doc.add_paragraph()
    sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    sr = sub.add_run(
        "Causal Re-Evaluation, Regime-Conditioned Scenario-Risk Control, "
        "Matched-Budget Ablations & Honest Go/Revise Evidence"
    )
    sr.italic = True
    sr.font.size = Pt(10.5)

    meta = doc.add_paragraph()
    meta.alignment = WD_ALIGN_PARAGRAPH.CENTER
    mr = meta.add_run(
        f"Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}  |  "
        f"Validation run: {data.get('created_utc', 'n/a')[:19]}Z  |  "
        f"Git: {data.get('git_revision', 'n/a')}"
    )
    mr.font.size = Pt(8.5)
    mr.font.color.rgb = RGBColor(0x47, 0x55, 0x69)

    doc.add_heading("1. Scientific Scope & Data Provenance", level=1)
    doc.add_paragraph(
        "This addendum documents the post-review causal re-evaluation of SolarSymphony using "
        "strictly forward-filled (causal) preprocessing, exact UTC issue-timestamp joined "
        "calibration error blocks, and causal regime-conditioned residual libraries "
        "(night_calm, day_steady, ramp_volatile). All locked-test comparisons share identical "
        "minute-level traces, directional battery efficiencies (eta_charge = eta_discharge = 0.95, "
        "round-trip = 0.9025), and hard throughput budgets. " + str(proto.get("caveat", ""))
    )

    doc.add_heading("2. Milestone 1 Audit Summary", level=1)
    hc = m1.get("hand_check", {})
    rg = m1.get("reserve_gate_stress_check", {})
    audit_rows = [
        ["Dataset SHA-256", str(m1.get("dataset_sha256", "n/a"))[:24] + "..."],
        ["Registry SHA-256", str(m1.get("registry_sha256", "n/a"))[:24] + "..."],
        ["Error Blocks SHA-256", str(m1.get("error_blocks_sha256", "n/a"))[:24] + "..."],
        ["Unconditional Block Shape", str(m1.get("error_blocks_shape", []))],
        ["Regime Block Shapes", json.dumps(m1.get("regime_blocks_shapes", {}))],
        [
            "Physics Hand-Check (200 W, 60 s, eta=0.95)",
            f"dE={hc.get('actual_delta_e_wh')} Wh (expected {hc.get('expected_delta_e_wh')}), "
            f"G={hc.get('grid_w')} W, pass={hc.get('passed')}",
        ],
        [
            "Near-Limit Reserve Gate Check",
            f"ON={rg.get('gate_on_b_w')} W vs OFF={rg.get('gate_off_b_w')} W, "
            f"intervened={rg.get('gate_intervened')}",
        ],
    ]
    _add_table(doc, ["Audit Item", "Verified Value"], audit_rows, "Table A1. Provenance & Physics")

    doc.add_heading("3. Automated Go / Revise Decision Scorecard", level=1)
    dm_rows = [
        [d["criterion"], d["status"], d["evidence"]] for d in data.get("decision_matrix", [])
    ]
    _add_table(
        doc,
        ["Criterion", "Status", "Measured Evidence"],
        dm_rows,
        "Table A2. Honest Go / Revise Evaluation Matrix",
    )

    doc.add_heading(
        f"4. Matched-Budget Locked-Test Leaderboard ({proto.get('eval_days', 0)} Days, "
        f"{proto.get('primary_ramp_limit_w_per_min', 50)} W/min, "
        f"{proto.get('matched_throughput_budget_wh_per_day', 150)} Wh/d)",
        level=1,
    )
    lb_rows = []
    for ctrl, v in data.get("summary_by_controller", {}).items():
        lb_rows.append(
            [
                ctrl,
                f"{v['mean_cum_ramp_exc_w']:.2f} ± {v['std_cum_ramp_exc_w']:.2f}",
                f"{v['mean_worst_ramp_w']:.2f}",
                f"{v['mean_throughput_wh']:.2f}",
                f"{v['mean_terminal_abs_err_wh']:.2f}",
                str(v["total_changed_vs_reactive"]),
                str(v["total_budget_exhausted_steps"]),
                f"{v['p95_latency_ms']:.2f}",
            ]
        )
    _add_table(
        doc,
        [
            "Controller",
            "Exc ± SD (W)",
            "Worst (W)",
            "TP (Wh)",
            "|ΔE| (Wh)",
            "Shifts",
            "Bdg Hits",
            "P95 ms",
        ],
        lb_rows,
        "Table A3. Paired Locked-Test Controller Performance",
    )

    budget_rows = []
    for r in data.get("budget_tradeoff_curve", []):
        budget_rows.append(
            [
                str(r["budget_wh"]),
                r["controller"],
                f"{r['mean_cum_ramp_exc_w']:.2f}",
                f"{r['mean_worst_ramp_w']:.2f}",
                f"{r['mean_throughput_wh']:.2f}",
            ]
        )
    if budget_rows:
        doc.add_heading("5. Matched-Budget Trade-Off Sweep (incl. Tight 50 Wh/d)", level=1)
        _add_table(
            doc,
            ["Budget (Wh/d)", "Controller", "Mean Exc (W/d)", "Worst Ramp (W)", "Mean TP (Wh/d)"],
            budget_rows,
            "Table A4. Budget Frontier Across 50 / 100 / 200 / Unlimited Wh/day",
        )

    cis = data.get("day_block_bootstrap_cis", {})
    if cis:
        ci_rows = [
            [
                k,
                f"{v['mean_delta_b_minus_a']:.2f}",
                f"[{v['ci95_low']:.2f}, {v['ci95_high']:.2f}]",
                str(v["n_days"]),
            ]
            for k, v in cis.items()
        ]
        doc.add_heading("6. Paired Day-Block Bootstrap Confidence Intervals", level=1)
        _add_table(
            doc,
            ["Pair (A vs B)", "Mean Δ (B − A, W)", "95% CI (W)", "Days"],
            ci_rows,
            "Table A5. 2,000-Resample Paired Day-Block Bootstrap (Negative = B Better)",
        )

    doc.add_heading("7. Validation Figures", level=1)
    for fn in data.get("figures", []):
        fp = fig_dir / fn
        if fp.exists():
            p_img = doc.add_paragraph()
            p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p_img.add_run().add_picture(str(fp), width=Inches(6.2))
            cap = doc.add_paragraph()
            cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
            cr = cap.add_run(f"Figure: {fn}")
            cr.italic = True
            cr.font.size = Pt(8.5)
            cr.font.color.rgb = RGBColor(0x47, 0x55, 0x69)

    doc.save(str(out_p))
    print(f"[docx] Saved conference validation addendum to {out_p}", flush=True)
    return out_p
