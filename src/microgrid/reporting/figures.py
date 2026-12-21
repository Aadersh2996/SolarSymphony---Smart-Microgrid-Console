"""Publication-quality 300-DPI figure generation strictly from saved artefacts and logs.

Zero fabricated values. Every plot embeds its provenance note (historical replay,
synthetic scenario, simulated output) and saves to `reports/figures/`.
"""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.patches as mpatches
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

plt.rcParams.update(
    {
        "font.family": "DejaVu Sans",
        "font.size": 9,
        "axes.titlesize": 10.5,
        "axes.titleweight": "bold",
        "axes.labelsize": 9,
        "legend.fontsize": 8,
        "xtick.labelsize": 8,
        "ytick.labelsize": 8,
        "axes.grid": True,
        "grid.alpha": 0.25,
        "grid.linestyle": "--",
        "figure.dpi": 160,
        "savefig.dpi": 300,
        "savefig.bbox": "tight",
    }
)

PALETTE = {
    "no_battery": "#64748b",
    "reactive_ramp": "#0284c7",
    "fixed_reserve": "#d97706",
    "forecast_aware": "#7c3aed",
    "adaptive_reserve": "#059669",
    "pv": "#d97706",
    "load": "#0284c7",
    "band": "#06b6d4",
    "fault": "#e11d48",
}


def _save(fig: plt.Figure, out_dir: Path, name: str) -> str:
    p = out_dir / name
    fig.savefig(p)
    plt.close(fig)
    return str(p).replace("\\", "/")


def fig01_system_architecture(out_dir: Path) -> str:
    """Clean schematic block diagram of SolarSymphony integrated architecture."""
    fig, ax = plt.subplots(figsize=(9.6, 4.4))
    ax.set_xlim(0, 10)
    ax.set_ylim(0, 5)
    ax.axis("off")

    def box(x: float, y: float, w: float, h: float, title: str, sub: str, color: str) -> None:
        rect = mpatches.FancyBboxPatch(
            (x, y),
            w,
            h,
            boxstyle="round,pad=0.06,rounding_size=0.14",
            linewidth=1.4,
            edgecolor=color,
            facecolor=color + "18",
        )
        ax.add_patch(rect)
        ax.text(
            x + w / 2,
            y + h * 0.62,
            title,
            ha="center",
            va="center",
            fontsize=8.8,
            fontweight="bold",
            color="#0f172a",
        )
        ax.text(
            x + w / 2, y + h * 0.28, sub, ha="center", va="center", fontsize=6.9, color="#334155"
        )

    def arrow(x1: float, y1: float, x2: float, y2: float, lbl: str = "") -> None:
        ax.annotate(
            "",
            xy=(x2, y2),
            xytext=(x1, y1),
            arrowprops=dict(arrowstyle="->", lw=1.3, color="#334155"),
        )
        if lbl:
            ax.text(
                (x1 + x2) / 2, (y1 + y2) / 2 + 0.14, lbl, ha="center", fontsize=6.5, color="#475569"
            )

    box(
        0.25,
        3.05,
        1.85,
        1.15,
        "Data / Replay / Scenario",
        "NIST NZERTF 1-min UTC\nor Seeded Synthetic",
        "#0284c7",
    )
    box(
        2.55,
        3.05,
        1.75,
        1.15,
        "Fault & Quality Gate",
        "Schema, Freshness, Stuck,\nMAD Spike, Hysteresis",
        "#e11d48",
    )
    box(
        4.75,
        3.55,
        1.9,
        1.0,
        "Forecast Agent",
        "t+1..t+15 (1/5/15m)\n90% Split-Conformal",
        "#d97706",
    )
    box(
        4.75, 2.30, 1.9, 0.95, "Battery Agent", "Feasible Bounds &\nError-Block Reserves", "#059669"
    )
    box(4.75, 1.05, 1.9, 0.95, "Load / DR Agent", "Deficit & Flexible\nTasks (pump_01)", "#7c3aed")
    box(
        7.15,
        2.35,
        1.35,
        1.3,
        "Coordinator",
        "Typed Contracts\nFallback Policy\nDecision Reason",
        "#0f172a",
    )
    box(
        7.15,
        0.60,
        2.55,
        1.15,
        "Independent Plant Simulator",
        "N=L-PV, G=N-B, B>0 Disch.\n500 Wh, ±400 W, η=0.95/dir",
        "#0891b2",
    )
    box(
        0.25,
        0.70,
        3.85,
        1.25,
        "Local API + WebGL Console + Reproducible Logs",
        "FastAPI (127.0.0.1:8000) · React/Three.js · 2D Fallback\nSQLite + Manifests + Optional ESP32 Serial (Offline)",
        "#334155",
    )

    arrow(2.1, 3.62, 2.55, 3.62, "obs")
    arrow(4.3, 3.85, 4.75, 4.0, "valid")
    arrow(4.3, 3.45, 4.75, 2.8, "")
    arrow(4.3, 3.25, 4.75, 1.55, "")
    arrow(6.65, 4.0, 7.15, 3.35)
    arrow(6.65, 2.75, 7.15, 2.95)
    arrow(6.65, 1.55, 7.15, 2.65)
    arrow(7.82, 2.35, 7.82, 1.75, "B_req")
    ax.annotate(
        "",
        xy=(1.18, 3.05),
        xytext=(7.15, 1.18),
        arrowprops=dict(
            arrowstyle="->", lw=1.0, ls="--", color="#64748b", connectionstyle="arc3,rad=-0.18"
        ),
    )
    ax.text(3.9, 2.25, "Next state E_{t+1}, G_t, flags", fontsize=6.5, color="#475569", ha="center")
    arrow(7.15, 0.95, 4.1, 1.15, "logs/SSE")

    ax.set_title(
        "SolarSymphony — Integrated Six-Element Microgrid Software Architecture",
        pad=12,
        fontsize=11,
    )
    fig.text(
        0.5,
        0.01,
        "Source: System design specification (simulated plant; optional ESP32 HIL disconnected/untested by default).",
        ha="center",
        fontsize=7,
        color="#64748b",
    )
    return _save(fig, out_dir, "fig01_system_architecture.png")


def fig02_data_audit_monthly(out_dir: Path) -> str | None:
    p = Path("data/processed/audit_report.json")
    if not p.exists():
        return None
    audit = json.loads(p.read_text(encoding="utf-8"))
    monthly = audit.get("monthly_summary", [])
    if not monthly:
        return None

    months = [m["month"] for m in monthly]
    pv_m = [m["mean_pv_raw_w"] or 0.0 for m in monthly]
    ld_m = [m["mean_load_raw_w"] or 0.0 for m in monthly]
    comp = [m["valid_both_pct"] for m in monthly]

    x = np.arange(len(months))
    fig, (ax1, ax2) = plt.subplots(
        2, 1, figsize=(8.8, 5.2), sharex=True, gridspec_kw={"height_ratios": [2, 1]}
    )
    w = 0.36
    ax1.bar(x - w / 2, pv_m, w, label="Mean PV Generation (W, unscaled)", color=PALETTE["pv"])
    ax1.bar(
        x + w / 2, ld_m, w, label="Mean Whole-Building Load (W, unscaled)", color=PALETTE["load"]
    )
    ax1.set_ylabel("Mean Power (W)")
    ax1.set_title("NIST NZERTF Year 2 — Monthly Mean Power & Data Completeness (2015–2016)")
    ax1.legend(loc="upper right")

    ax2.bar(x, comp, 0.55, color="#059669", alpha=0.85, label="Both PV & Load Observed (%)")
    ax2.set_ylim(75, 102)
    ax2.set_ylabel("Completeness (%)")
    ax2.set_xticks(x)
    ax2.set_xticklabels(months, rotation=35, ha="right")
    ax2.axhline(95, color="#64748b", ls=":", lw=1)
    fig.text(
        0.5,
        -0.02,
        "Source: Historical NIST NZERTF Year 2 (Gaithersburg, MD, USA; 525,597 1-min rows). Uniform ×0.04 scale applied later for simulation rig.",
        ha="center",
        fontsize=7,
        color="#64748b",
    )
    return _save(fig, out_dir, "fig02_data_audit_monthly.png")


def fig_forecast_target(target: str, out_dir: Path, out_name: str, title: str) -> str | None:
    npz_p = Path(f"models/test_preds_{target}.npz")
    if not npz_p.exists():
        return None
    d = np.load(npz_p, allow_pickle=False)
    n = min(1440, len(d["y_true"]))  # 1 full day slice
    t_h = np.arange(n) / 60.0
    h_idx = 4  # h = 5 min
    yt = d["y_true"][:n, h_idx]
    yp = d["y_pred"][:n, h_idx]
    yl = d["y_lower"][:n, h_idx]
    yu = d["y_upper"][:n, h_idx]
    mname = str(d["model_name"])
    ts0 = str(d["timestamps_iso"][0])[:16]

    fig, ax = plt.subplots(figsize=(9.0, 3.6))
    ax.fill_between(
        t_h, yl, yu, color=PALETTE["band"], alpha=0.25, label="90% Split-Conformal Interval"
    )
    ax.plot(t_h, yt, color="#0f172a", lw=1.1, label="Observed (locked_test)")
    ax.plot(
        t_h,
        yp,
        color=PALETTE["pv"] if target == "pv_w" else PALETTE["load"],
        lw=1.1,
        ls="--",
        label=f"Predicted ({mname}, h=+5 min)",
    )
    ax.set_xlabel(f"Hours since {ts0} UTC")
    ax.set_ylabel("Scaled Power (W)")
    ax.set_title(title)
    ax.legend(loc="upper right")
    fig.text(
        0.5,
        -0.03,
        "Source: Historical NIST NZERTF Year 2 locked_test split (×0.04 scaled). Nominal coverage = 90%; interval calibrated on separate calibration split.",
        ha="center",
        fontsize=7,
        color="#64748b",
    )
    return _save(fig, out_dir, out_name)


def fig_gru_training_curves(out_dir: Path) -> str | None:
    found = []
    for target in ("pv_w", "load_w", "net_demand_w"):
        lp = Path(f"experiments/logs/gru_{target}_training.jsonl")
        if lp.exists():
            rows = [
                json.loads(line)
                for line in lp.read_text(encoding="utf-8").splitlines()
                if line.strip()
            ]
            if rows:
                found.append((target, rows))
    if not found:
        return None
    fig, axes = plt.subplots(1, len(found), figsize=(3.6 * len(found), 3.1), sharey=False)
    if len(found) == 1:
        axes = [axes]
    for ax, (target, rows) in zip(axes, found, strict=False):
        eps = [r["epoch"] for r in rows]
        tr = [r["train_rmse_w"] for r in rows]
        va = [r["val_rmse_w"] for r in rows]
        ax.plot(eps, tr, marker="o", ms=3.5, label="Train RMSE", color="#0284c7")
        ax.plot(eps, va, marker="s", ms=3.5, label="Val RMSE", color="#d97706")
        ax.set_title(f"GRU ({target})")
        ax.set_xlabel("Epoch")
        ax.set_ylabel("RMSE (W)")
        ax.legend()
    fig.suptitle(
        "PyTorch Compact GRU Training & Validation Loss Curves (RTX 5060 CUDA)",
        fontweight="bold",
        y=1.03,
    )
    fig.text(
        0.5,
        -0.05,
        "Source: Actual experiments/logs/gru_*_training.jsonl logs on NVIDIA GeForce RTX 5060 Laptop GPU.",
        ha="center",
        fontsize=7,
        color="#64748b",
    )
    return _save(fig, out_dir, "fig05_gru_training_curves.png")


def fig_control_trace_panels(run_id: str, out_dir: Path) -> list[str]:
    csv_p = Path(f"reports/runs/{run_id}/steps.csv")
    if not csv_p.exists():
        return []
    df = pd.read_csv(csv_p)
    saved: list[str] = []
    t_h = df["step"].to_numpy() / 60.0

    # Battery energy & reserve band
    fig, ax = plt.subplots(figsize=(9.0, 3.3))
    ax.plot(t_h, df["battery_wh_after"], color="#059669", lw=1.4, label="Stored Energy E_t (Wh)")
    ax.plot(
        t_h,
        75.0 + df["discharge_reserve_wh"],
        color="#d97706",
        ls="--",
        lw=1.0,
        label="E_min + Discharge Reserve",
    )
    ax.plot(
        t_h,
        425.0 - df["charge_headroom_wh"],
        color="#0284c7",
        ls="--",
        lw=1.0,
        label="E_max - Charge Headroom",
    )
    ax.axhline(75.0, color="#e11d48", ls=":", lw=1.0, label="Hard Limits (15% / 85%)")
    ax.axhline(425.0, color="#e11d48", ls=":", lw=1.0)
    ax.set_xlabel("Hours (1-min simulation steps)")
    ax.set_ylabel("Battery Energy (Wh)")
    ax.set_title(f"Battery Energy & Adaptive Reserve Band — Run {run_id}")
    ax.legend(loc="upper right", ncol=2)
    fig.text(
        0.5,
        -0.03,
        "Source: Simulated plant output (500 Wh capacity, 0.95 directional efficiencies).",
        ha="center",
        fontsize=7,
        color="#64748b",
    )
    saved.append(_save(fig, out_dir, "fig06_battery_energy_reserves.png"))

    # Requested vs Applied battery power
    fig, ax = plt.subplots(figsize=(9.0, 3.2))
    ax.step(
        t_h,
        df["requested_b_w"],
        where="post",
        color="#d97706",
        ls="--",
        lw=1.0,
        label="Requested B_t (W)",
    )
    ax.step(
        t_h,
        df["applied_b_w"],
        where="post",
        color="#059669",
        lw=1.2,
        alpha=0.9,
        label="Applied Feasible B_t (W)",
    )
    ax.axhline(0, color="#475569", lw=0.7)
    ax.set_xlabel("Hours (1-min steps)")
    ax.set_ylabel("Battery Power B_t (W)\n(+ Discharge, − Charge)")
    ax.set_title(f"Requested vs Plant-Enforced Applied Battery Power — Run {run_id}")
    ax.legend(loc="upper right")
    fig.text(
        0.5,
        -0.03,
        "Binding sign convention: B_t > 0 discharging into bus; B_t < 0 charging from bus.",
        ha="center",
        fontsize=7,
        color="#64748b",
    )
    saved.append(_save(fig, out_dir, "fig07_requested_vs_applied_battery.png"))
    return saved


def fig_controller_event_overlay(out_dir: Path) -> str | None:
    ctrls = ["no_battery", "reactive_ramp", "fixed_reserve", "forecast_aware", "adaptive_reserve"]
    found = []
    for c in ctrls:
        p = Path(f"reports/runs/scen_cloud_ramp_{c}/steps.csv")
        if p.exists():
            found.append((c, pd.read_csv(p)))
    if len(found) < 2:
        return None
    fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(9.0, 5.2), sharex=True)
    ref = found[0][1]
    t = ref["step"].to_numpy()
    # Focus around the cloud event window [210..330]
    m = (t >= 200) & (t <= 330)
    ax1.plot(t[m], ref["pv_w"].to_numpy()[m], color=PALETTE["pv"], lw=1.4, label="Solar PV (W)")
    ax1.plot(
        t[m],
        ref["load_w"].to_numpy()[m],
        color="#0f172a",
        lw=1.2,
        ls="--",
        label="Building Load (W)",
    )
    ax1.set_ylabel("Power (W)")
    ax1.set_title(
        "Cloud-Cover PV Ramp & Recovery — Identical Trace Controller Comparison (Synthetic)"
    )
    ax1.legend(loc="upper right")

    for c, df in found:
        ax2.plot(
            t[m], df["grid_w"].to_numpy()[m], color=PALETTE.get(c, "#334155"), lw=1.25, label=c
        )
    ax2.axhline(0, color="#64748b", lw=0.7)
    ax2.set_xlabel("Simulation Step (minutes)")
    ax2.set_ylabel("Grid Exchange G_t (W)\n(+ Import, − Export)")
    ax2.legend(loc="upper right", ncol=3)
    fig.text(
        0.5,
        -0.02,
        "Source: Synthetic scenario `cloud_ramp` (seed=100), identical initial SOC=0.50 across all controllers. Simulated output.",
        ha="center",
        fontsize=7,
        color="#64748b",
    )
    return _save(fig, out_dir, "fig08_controller_cloud_comparison.png")


def fig_daily_paired_comparison(out_dir: Path) -> str | None:
    p = Path("experiments/manifests/daily_controller_comparison.csv")
    if not p.exists():
        return None
    df = pd.read_csv(p)
    if df.empty:
        return None
    order = ["no_battery", "reactive_ramp", "fixed_reserve", "forecast_aware", "adaptive_reserve"]
    order = [c for c in order if c in set(df["controller"])]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(9.6, 3.8))
    data_ramp = [
        df.loc[df["controller"] == c, "cumulative_ramp_exceedance_w"].to_numpy() for c in order
    ]
    bp1 = ax1.boxplot(data_ramp, labels=order, patch_artist=True)
    for patch, c in zip(bp1["boxes"], order, strict=False):
        patch.set_facecolor(PALETTE.get(c, "#94a3b8") + "66")
    ax1.set_title("Daily Cumulative Ramp Exceedance (W)")
    ax1.set_ylabel("W (lower is better)")
    ax1.tick_params(axis="x", rotation=25)

    for c in order:
        sub = df.loc[df["controller"] == c]
        ax2.scatter(
            sub["battery_throughput_wh"],
            sub["cumulative_ramp_exceedance_w"],
            s=28,
            alpha=0.8,
            color=PALETTE.get(c, "#334155"),
            label=c,
        )
    ax2.set_title("Ramp Exceedance vs Battery Throughput")
    ax2.set_xlabel("Daily Battery Throughput (Wh)")
    ax2.set_ylabel("Daily Cum. Ramp Exceedance (W)")
    ax2.legend(fontsize=7)

    fig.suptitle(
        f"Locked-Test Paired Daily Evaluation (n={df['day'].nunique()} days, NIST NZERTF Year 2)",
        fontweight="bold",
        y=1.02,
    )
    fig.text(
        0.5,
        -0.04,
        "Source: Historical replay on identical locked_test days (initial SOC=50%, 100 W/min ramp assumption). Simulated plant.",
        ha="center",
        fontsize=7,
        color="#64748b",
    )
    return _save(fig, out_dir, "fig09_daily_paired_and_tradeoff.png")


def fig_fault_timeline(out_dir: Path) -> str | None:
    p = Path("reports/runs/fault_fault_bias_stuck_stale_chkON/steps.csv")
    if not p.exists():
        return None
    df = pd.read_csv(p)
    t = df["step"].to_numpy()
    injected = (df["injected_fault_type"] != "none").astype(int).to_numpy()
    detected = (df["fault_flags"].fillna("") != "").astype(int).to_numpy()
    degraded = df["degraded_mode"].astype(int).to_numpy()

    fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(9.0, 4.0), sharex=True)
    ax1.plot(t, df["pv_w"], color=PALETTE["pv"], lw=1.1, label="True PV (W)")
    ax1.plot(t, df["load_w"], color=PALETTE["load"], lw=1.0, label="True Load (W)")
    ax1.set_ylabel("Power (W)")
    ax1.set_title("Fault Injection, Deterministic Detection & Hysteresis Recovery (Synthetic)")
    ax1.legend(loc="upper right")

    ax2.step(
        t,
        injected * 2.2,
        where="post",
        color="#0f172a",
        lw=1.2,
        label="Injected Fault (Truth, hidden)",
    )
    ax2.step(t, detected * 1.1, where="post", color="#e11d48", lw=1.2, label="Detected Flag")
    ax2.fill_between(
        t, 0, degraded * 0.9, step="post", color="#f59e0b", alpha=0.35, label="Degraded Mode Active"
    )
    ax2.set_yticks([0, 1.1, 2.2])
    ax2.set_yticklabels(["Normal", "Flag", "Truth"])
    ax2.set_xlabel("Simulation Step (minutes)")
    ax2.legend(loc="upper right", ncol=3)
    fig.text(
        0.5,
        -0.02,
        "Source: Synthetic scenario `fault_bias_stuck_stale` (battery bias, stuck PV, stale timestamp, PV spike). Truth labels withheld from detector.",
        ha="center",
        fontsize=7,
        color="#64748b",
    )
    return _save(fig, out_dir, "fig10_fault_detection_recovery.png")


def fig_dr_schedule(out_dir: Path) -> str | None:
    p = Path("experiments/manifests/experiment_suite_summary.json")
    if not p.exists():
        return None
    s = json.loads(p.read_text(encoding="utf-8"))
    dr = s.get("demand_response_comparison", {})
    if not dr:
        return None
    labels = []
    imm_u = []
    pred_u = []
    imm_shift = []
    pred_shift = []
    for k, v in dr.items():
        labels.append(k.replace("flexible_pump_", ""))
        imm_u.append(v["immediate"]["unserved_total_wh"])
        pred_u.append(v["predictive"]["unserved_total_wh"])
        imm_shift.append(v["immediate"]["shifted_energy_wh"])
        pred_shift.append(v["predictive"]["shifted_energy_wh"])

    x = np.arange(len(labels))
    w = 0.35
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(8.4, 3.2))
    ax1.bar(x - w / 2, imm_u, w, label="Immediate Start", color="#64748b")
    ax1.bar(x + w / 2, pred_u, w, label="Predictive Scheduler", color="#059669")
    ax1.set_xticks(x)
    ax1.set_xticklabels(labels)
    ax1.set_ylabel("Unserved Energy (Wh)")
    ax1.set_title("Unserved Energy (Lower is Better)")
    ax1.legend()

    ax2.bar(x - w / 2, imm_shift, w, label="Immediate Start", color="#64748b")
    ax2.bar(x + w / 2, pred_shift, w, label="Predictive Scheduler", color="#d97706")
    ax2.set_xticks(x)
    ax2.set_xticklabels(labels)
    ax2.set_ylabel("Shifted Energy (Wh)")
    ax2.set_title("Deferred Flexible Task Energy")
    ax2.legend()
    fig.suptitle(
        "Flexible Water-Pumping Task Scheduling (Illustrative, Synthetic)",
        fontweight="bold",
        y=1.02,
    )
    fig.text(
        0.5,
        -0.05,
        "Source: Simulated illustrative pump_01 (30 W, 60 Wh). Includes no-benefit tight-window control scenario.",
        ha="center",
        fontsize=7,
        color="#64748b",
    )
    return _save(fig, out_dir, "fig11_demand_response_comparison.png")


def generate_all_figures(output_dir: str | Path = "reports/figures") -> list[str]:
    out = Path(output_dir)
    out.mkdir(parents=True, exist_ok=True)
    figs: list[str] = [fig01_system_architecture(out)]
    for res in (
        fig02_data_audit_monthly(out),
        fig_forecast_target(
            "pv_w",
            out,
            "fig03_forecast_pv_90ci.png",
            "Solar PV Forecast vs Actual with 90% Interval (Locked Test, h=+5 min)",
        ),
        fig_forecast_target(
            "load_w",
            out,
            "fig04_forecast_load_90ci.png",
            "Building Load Forecast vs Actual with 90% Interval (Locked Test, h=+5 min)",
        ),
        fig_gru_training_curves(out),
        fig_controller_event_overlay(out),
        fig_daily_paired_comparison(out),
        fig_fault_timeline(out),
        fig_dr_schedule(out),
    ):
        if res:
            figs.append(res)
    # Use Day 0 adaptive_reserve run for detailed battery & req-vs-applied plots
    for rid in ("cmp_day00_adaptive_reserve", "replay_sample_001"):
        if (Path("reports/runs") / rid / "steps.csv").exists():
            figs.extend(fig_control_trace_panels(rid, out))
            break
    print(f"[figures] Generated {len(figs)} publication figures in {out}", flush=True)
    return figs
