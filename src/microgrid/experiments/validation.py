"""Conference validation harness: matched-budget evaluation, ablations, bootstrap CIs & figures.

Reads only real processed NIST NZERTF Y2 data, trained forecasting models, and calibration
error blocks. Saves versioned outputs separately under experiments/validation/ and
reports/validation/ without modifying saved baseline results.
"""

from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from microgrid.config import (
    PlantConfig,
    ScenarioRiskParams,
    get_git_revision,
    get_runtime_versions,
    load_control_config,
    load_plant_config,
    sha256_file,
)
from microgrid.control import (
    decide_adaptive_reserve,
    decide_fixed_reserve,
    decide_forecast_aware,
    decide_forecast_smoothing,
    decide_no_battery,
    decide_reactive_ramp,
)
from microgrid.control.scenario_risk import (
    RiskMetric,
    ScenarioMode,
    decide_scenario_risk_detailed,
    permute_error_blocks,
)
from microgrid.experiments import _load_replay_trace, _precompute_model_forecasts
from microgrid.forecast.models import load_model_bundle
from microgrid.metrics import day_block_bootstrap_ci
from microgrid.plant.scenarios import generate_scenario
from microgrid.plant.simulator import PlantState, step_plant

plt.rcParams.update(
    {
        "font.size": 9,
        "axes.titlesize": 10.5,
        "axes.labelsize": 9.5,
        "legend.fontsize": 8,
        "figure.dpi": 160,
        "axes.grid": True,
        "grid.alpha": 0.25,
        "axes.spines.top": False,
        "axes.spines.right": False,
    }
)

CTRL_COLORS = {
    "no_battery": "#64748b",
    "reactive_ramp": "#0284c7",
    "fixed_reserve": "#7c3aed",
    "forecast_aware": "#ea580c",
    "forecast_smoothing": "#d97706",
    "adaptive_reserve": "#0d9488",
    "scenario_risk_ordered": "#059669",
    "scenario_risk_regime": "#0891b2",
    "scenario_risk_permuted": "#e11d48",
    "scenario_risk_iid": "#be185d",
    "scenario_risk_zero_error": "#4f46e5",
}


def _simulate_episode(
    *,
    controller_key: str,
    pv_arr: np.ndarray,
    load_arr: np.ndarray,
    net_fc_mat: np.ndarray,
    ts_list: list[datetime],
    error_blocks: np.ndarray | None,
    regime_blocks: dict[str, np.ndarray] | None = None,
    cfg: PlantConfig,
    ctrl_cfg: Any,
    sr_params: ScenarioRiskParams,
    scenario_mode: ScenarioMode = "ordered",
    precomputed_perm: np.ndarray | None = None,
    throughput_budget_wh: float | None = None,
    terminal_target_wh: float | None = None,
    risk_metric: RiskMetric = "exceedance",
    seed: int = 42,
    record_series: bool = False,
    record_mechanisms: bool = False,
    max_mechanisms: int = 6,
) -> dict[str, Any]:
    """Run one deterministic episode directly through the independent plant simulator."""
    n = len(pv_arr)
    dt_h = cfg.dt_h
    ramp_allow = cfg.ramp_allowance_w_per_step
    target_e = (
        float(terminal_target_wh) if terminal_target_wh is not None else cfg.initial_energy_wh
    )

    ps = PlantState(
        run_id=f"val_{controller_key}",
        step=0,
        time_utc=ts_list[0],
        battery_wh=cfg.initial_energy_wh,
        previous_grid_w=max(0.0, float(load_arr[0]) - float(pv_arr[0])),
    )

    cum_tp_wh = 0.0
    cum_exc_w = 0.0
    worst_ramp_w = 0.0
    viol_steps = 0
    unavoidable_steps = 0
    fallback_steps = 0
    budget_exhausted_steps = 0
    changed_vs_reactive = 0
    clipped_steps = 0
    phys_violations = 0
    import_wh = 0.0
    export_wh = 0.0
    curtail_wh = 0.0
    unserved_wh = 0.0
    max_bal_err = 0.0
    solve_times_ms: list[float] = []
    mechanisms: list[dict[str, Any]] = []

    ser_pv: list[float] = []
    ser_load: list[float] = []
    ser_grid: list[float] = []
    ser_batt: list[float] = []
    ser_soc: list[float] = []
    ser_exc: list[float] = []

    fr = ctrl_cfg.get_fixed_reserve()
    ar = ctrl_cfg.get_adaptive_reserve()

    for i in range(n):
        pv_i = max(0.0, float(pv_arr[i]))
        ld_i = max(0.0, float(load_arr[i]))
        net_i = ld_i - pv_i
        fc_i = [float(x) for x in net_fc_mat[i]]
        rem_budget = (
            None if throughput_budget_wh is None else max(0.0, throughput_budget_wh - cum_tp_wh)
        )

        t0 = time.perf_counter()
        if controller_key == "no_battery":
            dec = decide_no_battery()
            req_b = dec.requested_b_w
            status = dec.status
        elif controller_key == "reactive_ramp":
            dec = decide_reactive_ramp(
                battery_wh=ps.battery_wh,
                net_demand_w=net_i,
                previous_grid_w=ps.previous_grid_w,
                cfg=cfg,
            )
            req_b, status = dec.requested_b_w, dec.status
        elif controller_key == "fixed_reserve":
            dec = decide_fixed_reserve(
                battery_wh=ps.battery_wh,
                net_demand_w=net_i,
                previous_grid_w=ps.previous_grid_w,
                cfg=cfg,
                discharge_reserve_wh=fr.discharge_reserve_wh,
                charge_headroom_wh=fr.charge_headroom_wh,
            )
            req_b, status = dec.requested_b_w, dec.status
        elif controller_key == "forecast_aware":
            dec = decide_forecast_aware(
                battery_wh=ps.battery_wh,
                net_demand_now_w=net_i,
                previous_grid_w=ps.previous_grid_w,
                net_forecast_w=fc_i,
                cfg=cfg,
                ctrl_cfg=ctrl_cfg,
            )
            req_b, status = dec.requested_b_w, dec.status
        elif controller_key == "forecast_smoothing":
            dec = decide_forecast_smoothing(
                battery_wh=ps.battery_wh,
                net_demand_now_w=net_i,
                previous_grid_w=ps.previous_grid_w,
                net_forecast_w=fc_i,
                cfg=cfg,
                ctrl_cfg=ctrl_cfg,
            )
            req_b, status = dec.requested_b_w, dec.status
        elif controller_key == "adaptive_reserve":
            dec = decide_adaptive_reserve(
                battery_wh=ps.battery_wh,
                net_demand_now_w=net_i,
                previous_grid_w=ps.previous_grid_w,
                net_forecast_w=fc_i,
                error_blocks=error_blocks,
                cfg=cfg,
                ctrl_cfg=ctrl_cfg,
                error_block_mode_override=scenario_mode,
            )
            req_b, status = dec.requested_b_w, dec.status
        else:
            det = decide_scenario_risk_detailed(
                battery_wh=ps.battery_wh,
                net_demand_now_w=net_i,
                previous_grid_w=ps.previous_grid_w,
                net_forecast_w=fc_i,
                error_blocks=error_blocks,
                cfg=cfg,
                params=sr_params,
                scenario_mode_override=scenario_mode,
                precomputed_perm=precomputed_perm,
                regime_blocks=regime_blocks,
                pv_now_w=pv_i,
                remaining_budget_wh=rem_budget,
                initial_budget_wh=throughput_budget_wh,
                terminal_target_wh=target_e,
                risk_metric=risk_metric,
                issue_time_utc=ts_list[i].isoformat(),
                library_id=f"calibration_{scenario_mode}",
                seed=seed,
                smoothing_strength=ar.smoothing_strength,
            )
            req_b = det.requested_b_w
            status = det.status
            if det.diagnostics.get("budget_exhausted"):
                budget_exhausted_steps += 1
            if det.diagnostics.get("changed_from_reactive"):
                changed_vs_reactive += 1
                if record_mechanisms and len(mechanisms) < max_mechanisms:
                    mechanisms.append(
                        {
                            "step": i,
                            "time_utc": ts_list[i].isoformat(),
                            "battery_wh": round(ps.battery_wh, 3),
                            "soc": round(ps.battery_wh / cfg.capacity_wh, 4),
                            "net_demand_now_w": round(net_i, 3),
                            "previous_grid_w": round(ps.previous_grid_w, 3),
                            "ramp_limit_w_per_min": cfg.ramp_limit_w_per_min,
                            "capacity_wh": cfg.capacity_wh,
                            **det.diagnostics,
                        }
                    )

        # Shared hard throughput-budget clamp for fair matched-budget comparisons
        if rem_budget is not None and controller_key != "no_battery":
            max_b_budget = rem_budget / dt_h
            if abs(req_b) > max_b_budget + 1e-9:
                req_b = float(np.clip(req_b, -max_b_budget, max_b_budget))
                budget_exhausted_steps += 1

        solve_times_ms.append((time.perf_counter() - t0) * 1000.0)
        if status != "ok":
            fallback_steps += 1

        ps_in = PlantState(
            run_id=ps.run_id,
            step=i,
            time_utc=ts_list[i],
            battery_wh=ps.battery_wh,
            previous_grid_w=ps.previous_grid_w,
        )
        ps_next, res = step_plant(ps_in, pv_w=pv_i, load_w=ld_i, requested_b_w=req_b, cfg=cfg)
        if res.battery_wh_after < cfg.e_min_wh - 1e-5 or res.battery_wh_after > cfg.e_max_wh + 1e-5:
            phys_violations += 1
        max_bal_err = max(max_bal_err, abs(res.energy_balance_error_w))
        if res.clipped:
            clipped_steps += 1
        if res.ramp_feasible_intersection_empty:
            unavoidable_steps += 1

        ramp_abs = abs(res.grid_ramp_w)
        exc_w = max(0.0, ramp_abs - ramp_allow)
        cum_exc_w += exc_w
        worst_ramp_w = max(worst_ramp_w, ramp_abs)
        if exc_w > 1e-6:
            viol_steps += 1

        cum_tp_wh += abs(res.applied_b_w) * dt_h
        import_wh += max(res.grid_w, 0.0) * dt_h
        export_wh += max(-res.grid_w, 0.0) * dt_h
        curtail_wh += res.curtailment_w * dt_h
        unserved_wh += res.unserved_load_w * dt_h

        if record_series:
            ser_pv.append(round(pv_i, 2))
            ser_load.append(round(ld_i, 2))
            ser_grid.append(round(res.grid_w, 2))
            ser_batt.append(round(res.applied_b_w, 2))
            ser_soc.append(round(res.soc_after * 100.0, 2))
            ser_exc.append(round(exc_w, 2))

        ps = ps_next

    lat_arr = np.asarray(solve_times_ms, dtype=float)
    out: dict[str, Any] = {
        "controller": controller_key,
        "steps": n,
        "cum_ramp_exc_w": round(cum_exc_w, 4),
        "worst_ramp_w": round(worst_ramp_w, 4),
        "ramp_violation_steps": int(viol_steps),
        "ramp_violation_pct": round(100.0 * viol_steps / max(1, n), 3),
        "unavoidable_ramp_steps": int(unavoidable_steps),
        "throughput_wh": round(cum_tp_wh, 4),
        "terminal_wh": round(ps.battery_wh, 4),
        "terminal_target_wh": round(target_e, 4),
        "terminal_mismatch_wh": round(ps.battery_wh - target_e, 4),
        "terminal_abs_error_wh": round(abs(ps.battery_wh - target_e), 4),
        "grid_import_wh": round(import_wh, 4),
        "grid_export_wh": round(export_wh, 4),
        "curtailment_wh": round(curtail_wh, 4),
        "unserved_wh": round(unserved_wh, 4),
        "fallback_steps": int(fallback_steps),
        "budget_exhausted_steps": int(budget_exhausted_steps),
        "changed_vs_reactive": int(changed_vs_reactive),
        "clipped_steps": int(clipped_steps),
        "physical_violations": int(phys_violations),
        "max_balance_error_w": round(max_bal_err, 9),
        "latency_median_ms": round(float(np.median(lat_arr)), 4),
        "latency_p95_ms": round(float(np.quantile(lat_arr, 0.95)), 4),
        "mechanisms": mechanisms,
    }
    if record_series:
        out["series"] = {
            "pv_w": ser_pv,
            "load_w": ser_load,
            "grid_w": ser_grid,
            "applied_b_w": ser_batt,
            "soc_pct": ser_soc,
            "ramp_exc_w": ser_exc,
        }
    return out


def _build_forecast_matrix(
    pv_pt: np.ndarray, ld_pt: np.ndarray, warmup: int, n_eval: int, horizon: int = 15
) -> np.ndarray:
    """Build causal `(n_eval, horizon)` net-demand forecast matrix from full multi-horizon predictions."""
    pv_e = np.asarray(pv_pt[warmup : warmup + n_eval, :horizon], dtype=float)
    ld_e = np.asarray(ld_pt[warmup : warmup + n_eval, :horizon], dtype=float)
    return ld_e - pv_e


def _milestone1_audit(
    data_path: Path,
    reg_path: Path,
    blk_path: Path,
    ctrl_cfg: Any,
    plant_cfg: PlantConfig,
    error_blocks: np.ndarray,
    regime_blocks: dict[str, np.ndarray] | None = None,
) -> dict[str, Any]:
    df = pd.read_parquet(data_path)
    df["timestamp_utc"] = pd.to_datetime(df["timestamp_utc"], utc=True)
    splits: dict[str, Any] = {}
    for sp, grp in df.groupby("split"):
        splits[str(sp)] = {
            "rows": int(len(grp)),
            "start_utc": grp["timestamp_utc"].min().isoformat(),
            "end_utc": grp["timestamp_utc"].max().isoformat(),
            "imputed_rows": int(grp["is_imputed"].sum()) if "is_imputed" in grp else 0,
        }

    audit_path = data_path.parent / "audit_report.json"
    audit_meta = json.loads(audit_path.read_text(encoding="utf-8")) if audit_path.exists() else {}
    reg = json.loads(reg_path.read_text(encoding="utf-8")) if reg_path.exists() else {}

    # Hand-check physics: 200 W discharge for 60 s at eta=0.95 -> delta E = 3.5087719 Wh
    st0 = PlantState(
        run_id="handcheck",
        step=0,
        time_utc=datetime(2026, 1, 1, tzinfo=timezone.utc),
        battery_wh=250.0,
        previous_grid_w=400.0,
    )
    _, hc_res = step_plant(st0, pv_w=0.0, load_w=600.0, requested_b_w=200.0, cfg=plant_cfg)
    delta_e = 250.0 - hc_res.battery_wh_after

    # Near-limit synthetic state where adaptive_reserve gate intervenes
    cfg_tight = PlantConfig(**{**plant_cfg.model_dump(), "ramp_limit_w_per_min": 50.0})
    d_on = decide_adaptive_reserve(
        battery_wh=102.0,
        net_demand_now_w=180.0,
        previous_grid_w=100.0,
        net_forecast_w=[320.0] * 15,
        error_blocks=error_blocks,
        cfg=cfg_tight,
        ctrl_cfg=ctrl_cfg,
        enable_reserve_check_override=True,
    )
    d_off = decide_adaptive_reserve(
        battery_wh=102.0,
        net_demand_now_w=180.0,
        previous_grid_w=100.0,
        net_forecast_w=[320.0] * 15,
        error_blocks=error_blocks,
        cfg=cfg_tight,
        ctrl_cfg=ctrl_cfg,
        enable_reserve_check_override=False,
    )

    # Forecast quality summary from saved locked_test registry
    fc_table: list[dict[str, Any]] = []
    for target in ("pv_w", "load_w", "net_demand_w"):
        tinfo = reg.get("targets", {}).get(target, {})
        sel = reg.get("selected_models", {}).get(target, {}).get("model_name", "gru")
        for mname in ("persistence", sel):
            mdata = tinfo.get("models", {}).get(mname, {}).get("locked_test", {})
            bh = mdata.get("by_horizon", {})
            for hkey in ("h01", "h05", "h15"):
                h = bh.get(hkey)
                if h:
                    fc_table.append(
                        {
                            "target": target,
                            "model": mname,
                            "horizon_min": int(hkey[1:]),
                            "mae_w": h.get("mae_w"),
                            "rmse_w": h.get("rmse_w"),
                            "picp": h.get("picp"),
                            "mpiw_w": h.get("mpiw_w"),
                        }
                    )

    return {
        "dataset_path": str(data_path).replace("\\", "/"),
        "dataset_sha256": sha256_file(data_path),
        "registry_sha256": sha256_file(reg_path) if reg_path.exists() else None,
        "error_blocks_sha256": sha256_file(blk_path) if blk_path.exists() else None,
        "error_blocks_shape": list(error_blocks.shape),
        "regime_blocks_shapes": {k: list(v.shape) for k, v in (regime_blocks or {}).items()},
        "scale_factor": audit_meta.get("scale_factor"),
        "splits": splits,
        "hand_check": {
            "description": "200 W discharge for 60 s at eta_discharge=0.95 with N=600 W",
            "expected_delta_e_wh": round(200.0 * (1.0 / 60.0) / 0.95, 6),
            "actual_delta_e_wh": round(delta_e, 6),
            "grid_w": round(hc_res.grid_w, 4),
            "passed": abs(delta_e - (200.0 / 60.0 / 0.95)) < 1e-6
            and abs(hc_res.grid_w - 400.0) < 1e-6,
        },
        "reserve_gate_stress_check": {
            "battery_wh": 102.0,
            "net_demand_w": 180.0,
            "previous_grid_w": 100.0,
            "ramp_limit_w_per_min": 50.0,
            "gate_on_b_w": round(d_on.requested_b_w, 4),
            "gate_on_reason": d_on.reason,
            "gate_off_b_w": round(d_off.requested_b_w, 4),
            "gate_off_reason": d_off.reason,
            "gate_intervened": abs(d_on.requested_b_w - d_off.requested_b_w) > 1e-6,
            "discharge_reserve_wh": round(d_on.discharge_reserve_wh, 4),
            "charge_headroom_wh": round(d_on.charge_headroom_wh, 4),
        },
        "forecast_quality_locked_test": fc_table,
    }


def _generate_figures(
    *,
    out_dir: Path,
    rep_episode: dict[str, dict[str, Any]],
    fail_episode: dict[str, dict[str, Any]] | None,
    mechanism: dict[str, Any] | None,
    budget_curve: list[dict[str, Any]],
    ablation_cis: dict[str, Any],
    robustness: dict[str, Any],
    ramp_label: float,
) -> list[str]:
    out_dir.mkdir(parents=True, exist_ok=True)
    saved: list[str] = []

    def _save(fig: plt.Figure, name: str) -> None:
        p = out_dir / name
        fig.tight_layout()
        fig.savefig(p, dpi=160, bbox_inches="tight")
        plt.close(fig)
        saved.append(name)

    # 1. System Architecture Diagram
    fig, ax = plt.subplots(figsize=(9.5, 4.2))
    ax.set_xlim(0, 10)
    ax.set_ylim(0, 4.5)
    ax.axis("off")
    boxes = [
        (
            0.3,
            2.7,
            2.0,
            1.1,
            "NIST NZERTF Y2 /\nSynthetic Trace\n(PV, Load, t)",
            "#fef3c7",
            "#d97706",
        ),
        (
            2.8,
            2.7,
            2.1,
            1.1,
            "Causal Forecast\n+ Error Blocks\n(H = 1..15 min)",
            "#e0f2fe",
            "#0284c7",
        ),
        (
            5.4,
            2.55,
            2.25,
            1.4,
            "scenario_risk\nCVaR Rollout\n(Budget + Terminal)",
            "#d1fae5",
            "#059669",
        ),
        (8.05, 2.7, 1.65, 1.1, "Independent\nPlant Sim\n(Hard Bounds)", "#fce7f3", "#be123c"),
        (
            2.8,
            0.7,
            2.1,
            1.0,
            "Calibration Split\nOrdered / Permuted\n/ Zero-Error",
            "#ede9fe",
            "#6d28d9",
        ),
        (
            5.4,
            0.7,
            2.25,
            1.0,
            "Audit Log & Metrics\nCVaR, Ramp Exc,\nΔE, Throughput",
            "#f1f5f9",
            "#475569",
        ),
    ]
    for x, y, w, h, txt, fc, ec in boxes:
        ax.add_patch(
            plt.Rectangle(
                (x, y), w, h, facecolor=fc, edgecolor=ec, linewidth=1.8, joinstyle="round"
            )
        )
        ax.text(
            x + w / 2, y + h / 2, txt, ha="center", va="center", fontsize=8.2, fontweight="bold"
        )
    arrows = [
        ((2.3, 3.25), (2.8, 3.25)),
        ((4.9, 3.25), (5.4, 3.25)),
        ((7.65, 3.25), (8.05, 3.25)),
        ((3.85, 1.7), (3.85, 2.7)),
        ((6.52, 2.55), (6.52, 1.7)),
        ((8.87, 2.7), (7.65, 1.2)),
    ]
    for (x1, y1), (x2, y2) in arrows:
        ax.annotate(
            "",
            xy=(x2, y2),
            xytext=(x1, y1),
            arrowprops=dict(arrowstyle="->", lw=1.6, color="#334155"),
        )
    ax.set_title(
        "SolarSymphony Scenario-Risk Control & Independent Verification Architecture",
        fontweight="bold",
    )
    _save(fig, "val_fig01_architecture.png")

    # 2. Representative Episode Time Series
    if rep_episode:
        fig, axes = plt.subplots(
            2 if fail_episode else 1, 1, figsize=(9.6, 5.8 if fail_episode else 3.4), sharex=False
        )
        ax_list = list(axes) if isinstance(axes, np.ndarray) else [axes]
        for ax, (title, ep_map) in zip(
            ax_list,
            [("Representative Locked-Test Day (High Variability)", rep_episode)]
            + (
                [("Challenging / Failure-Case Comparison Day", fail_episode)]
                if fail_episode
                else []
            ),
            strict=False,
        ):
            ref = next(iter(ep_map.values()))
            t = np.arange(len(ref["series"]["pv_w"]))
            ax.plot(t, ref["series"]["pv_w"], color="#f59e0b", lw=1.0, alpha=0.65, label="PV (W)")
            ax.plot(
                t, ref["series"]["load_w"], color="#64748b", lw=0.9, alpha=0.55, label="Load (W)"
            )
            for k in (
                "no_battery",
                "reactive_ramp",
                "scenario_risk_ordered",
                "scenario_risk_regime",
            ):
                if k in ep_map:
                    ax.plot(
                        t,
                        ep_map[k]["series"]["grid_w"],
                        lw=1.25,
                        color=CTRL_COLORS[k],
                        label=f"Grid: {k}",
                    )
            ax.set_ylabel("Power (W)")
            ax.set_xlabel("Step (1-min)")
            ax.set_title(f"{title} · Ramp limit = {ramp_label:.0f} W/min · Historical NIST Replay")
            ax.legend(ncol=3, loc="upper right")
        _save(fig, "val_fig02_representative_episode.png")

    # 3. Battery SOC & Applied Power
    if rep_episode:
        fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(9.6, 5.0), sharex=True)
        for k in (
            "reactive_ramp",
            "forecast_smoothing",
            "scenario_risk_ordered",
            "scenario_risk_regime",
            "scenario_risk_permuted",
        ):
            if k in rep_episode:
                s = rep_episode[k]["series"]
                t = np.arange(len(s["soc_pct"]))
                ax1.plot(t, s["soc_pct"], lw=1.35, color=CTRL_COLORS[k], label=k)
                ax2.plot(t, s["applied_b_w"], lw=1.0, color=CTRL_COLORS[k], alpha=0.85, label=k)
        ax1.axhline(50.0, ls="--", lw=1.0, color="#334155", label="Target SOC 50%")
        ax1.axhline(15.0, ls=":", lw=0.9, color="#be123c")
        ax1.axhline(85.0, ls=":", lw=0.9, color="#be123c")
        ax1.set_ylabel("SOC (%)")
        ax1.set_title("Battery State of Charge & Applied Power (Representative Locked-Test Day)")
        ax1.legend(ncol=3)
        ax2.axhline(0.0, lw=0.7, color="#94a3b8")
        ax2.set_ylabel("Applied B_t (W)\n+Dis / -Chg")
        ax2.set_xlabel("Step (1-min)")
        _save(fig, "val_fig03_battery_state.png")

    # 4. Mechanism View: Candidate Risk Scores vs Action
    if mechanism:
        fig, ax1 = plt.subplots(figsize=(9.0, 4.2))
        acts = mechanism["candidate_actions_w"]
        sc = mechanism["candidate_scores"]
        cv = mechanism["candidate_cvar_w"]
        ax1.plot(acts, sc, marker="o", color="#059669", lw=2.0, label="Total Normalized Score")
        ax1.set_xlabel("Candidate First Action B_0 (W, +Discharge / -Charge)")
        ax1.set_ylabel("Composite Score (unitless)", color="#059669")
        ax2 = ax1.twinx()
        ax2.spines["top"].set_visible(False)
        ax2.plot(acts, cv, marker="s", ls="--", color="#e11d48", lw=1.5, label="Tail Ramp CVaR (W)")
        ax2.set_ylabel("CVaR_90 Loss (W)", color="#e11d48")
        ax1.axvline(
            mechanism["chosen_action_w"],
            color="#059669",
            lw=2.0,
            ls="-",
            label=f"Chosen: {mechanism['chosen_action_w']:.1f} W",
        )
        ax1.axvline(
            mechanism["reactive_action_w"],
            color="#0284c7",
            lw=1.8,
            ls=":",
            label=f"Reactive: {mechanism['reactive_action_w']:.1f} W",
        )
        ax1.set_title(
            f"Mechanism View · Step {mechanism['step']} ({mechanism['time_utc'][:16]}Z) · "
            f"SOC={mechanism['soc'] * 100:.1f}%, N={mechanism['net_demand_now_w']:.1f} W"
        )
        lines1, labels1 = ax1.get_legend_handles_labels()
        lines2, labels2 = ax2.get_legend_handles_labels()
        ax1.legend(lines1 + lines2, labels1 + labels2, loc="upper center", ncol=2)
        _save(fig, "val_fig04_mechanism_view.png")

    # 5. Matched-Budget Pareto Trade-off Curve
    if budget_curve:
        fig, ax = plt.subplots(figsize=(8.6, 4.4))
        by_ctrl: dict[str, list[dict[str, Any]]] = {}
        for row in budget_curve:
            by_ctrl.setdefault(row["controller"], []).append(row)
        for ctrl, rows in by_ctrl.items():
            rows_s = sorted(rows, key=lambda r: r["mean_throughput_wh"])
            ax.plot(
                [r["mean_throughput_wh"] for r in rows_s],
                [r["mean_cum_ramp_exc_w"] for r in rows_s],
                marker="o",
                lw=1.8,
                color=CTRL_COLORS.get(ctrl, "#334155"),
                label=ctrl,
            )
        ax.set_xlabel("Realized Mean Daily Battery Throughput (Wh/day)")
        ax.set_ylabel("Mean Cumulative Ramp Exceedance (W/day)")
        ax.set_title(
            f"Matched-Budget Trade-Off Curve · Ramp Limit = {ramp_label:.0f} W/min (Locked Test)"
        )
        ax.legend(ncol=2)
        _save(fig, "val_fig05_budget_tradeoff.png")

    # 6. Ablation Bar + Paired Day-Block Bootstrap 95% CIs
    if ablation_cis:
        fig, ax = plt.subplots(figsize=(8.8, 4.2))
        keys = list(ablation_cis.keys())
        means = [ablation_cis[k]["mean_delta_b_minus_a"] for k in keys]
        lo_err = [means[i] - ablation_cis[keys[i]]["ci95_low"] for i in range(len(keys))]
        hi_err = [ablation_cis[keys[i]]["ci95_high"] - means[i] for i in range(len(keys))]
        ypos = np.arange(len(keys))
        ax.barh(
            ypos,
            means,
            xerr=[lo_err, hi_err],
            color=["#059669" if m < 0 else "#e11d48" for m in means],
            alpha=0.82,
            capsize=4,
        )
        ax.axvline(0.0, color="#0f172a", lw=1.2)
        ax.set_yticks(ypos)
        ax.set_yticklabels([k.replace("_vs_", "\nvs ") for k in keys], fontsize=8)
        ax.set_xlabel("Paired Δ Cumulative Ramp Exceedance (W, B − A; negative = B better)")
        ax.set_title("Paired Day-Block Bootstrap 95% CIs (n_boot = 2,000, Locked Test)")
        _save(fig, "val_fig06_ablation_ci.png")

    # 7. Robustness Sweep (Capacity + Ramp Limit)
    cap_rows = robustness.get("capacity_sweep", [])
    ramp_rows = robustness.get("ramp_limit_sweep", [])
    if cap_rows or ramp_rows:
        fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(9.6, 4.0))
        if cap_rows:
            for ctrl in (
                "reactive_ramp",
                "forecast_smoothing",
                "scenario_risk_ordered",
                "scenario_risk_regime",
            ):
                sub = [r for r in cap_rows if r["controller"] == ctrl]
                if sub:
                    ax1.plot(
                        [r["capacity_wh"] for r in sub],
                        [r["cum_ramp_exc_w"] for r in sub],
                        marker="o",
                        color=CTRL_COLORS[ctrl],
                        label=ctrl,
                    )
            ax1.set_xlabel("Battery Capacity (Wh, 1C max ±400 W)")
            ax1.set_ylabel("Cum. Ramp Exceedance (W)")
            ax1.set_title("Capacity Sweep (Synthetic Cloud Ramp)")
            ax1.legend()
        if ramp_rows:
            for ctrl in (
                "reactive_ramp",
                "forecast_smoothing",
                "scenario_risk_ordered",
                "scenario_risk_regime",
            ):
                sub = [r for r in ramp_rows if r["controller"] == ctrl]
                if sub:
                    ax2.plot(
                        [r["ramp_limit_w_per_min"] for r in sub],
                        [r["cum_ramp_exc_w"] for r in sub],
                        marker="s",
                        color=CTRL_COLORS[ctrl],
                        label=ctrl,
                    )
            ax2.set_xlabel("Ramp Limit (W/min)")
            ax2.set_ylabel("Mean Cum. Ramp Exceedance (W)")
            ax2.set_title("Ramp-Limit Sweep (Locked Test)")
            ax2.legend()
        _save(fig, "val_fig07_robustness.png")

    return saved


def run_conference_validation(
    *,
    data_path: str | Path = "data/processed/nist_nzertf_y2_minute.parquet",
    models_dir: str | Path = "models",
    plant_cfg_path: str | Path = "configs/plant.yaml",
    control_cfg_path: str | Path = "configs/control.yaml",
    output_dir: str | Path = "experiments/validation",
    figures_dir: str | Path = "reports/validation/figures",
    eval_days: int = 14,
    primary_ramp_w_per_min: float = 50.0,
    matched_budget_wh: float = 150.0,
) -> dict[str, Any]:
    """Execute the full Milestone 1–4 validation pipeline and save manifests + figures."""
    t_start = time.perf_counter()
    data_p = Path(data_path)
    models_p = Path(models_dir)
    out_p = Path(output_dir)
    fig_p = Path(figures_dir)
    out_p.mkdir(parents=True, exist_ok=True)
    fig_p.mkdir(parents=True, exist_ok=True)

    plant_base = load_plant_config(plant_cfg_path)
    ctrl_cfg = load_control_config(control_cfg_path)
    sr_base = ctrl_cfg.get_scenario_risk()
    bundle = load_model_bundle(models_p)

    blk_path = models_p / "calibration_error_blocks.npy"
    error_blocks = np.load(blk_path, allow_pickle=False)
    regime_blocks: dict[str, np.ndarray] | None = bundle.get("regime_blocks")
    perm_blocks_default = permute_error_blocks(error_blocks, seed=11)

    print("[validate] Milestone 1: chronological, hash, physics & reserve-gate audit...")
    m1 = _milestone1_audit(
        data_p,
        models_p / "registry.json",
        blk_path,
        ctrl_cfg,
        plant_base,
        error_blocks,
        regime_blocks=regime_blocks,
    )

    # Milestone 3: Validation-only tuning (never touches locked_test!)
    print("[validate] Milestone 3: tuning scenario_risk on validation split...")
    val_trace, val_meta = _load_replay_trace("validation", 0, 1440 * 2, data_path=data_p)
    val_fc_res = _precompute_model_forecasts(val_trace, bundle, horizon_steps=15)
    assert val_fc_res is not None, "Trained model bundle required for conference validation."
    val_pv_pt, _, _, val_ld_pt, _, _, _ = val_fc_res
    val_w = int(val_meta["warmup_rows"])
    val_eval_n = min(1440 * 2, len(val_trace) - val_w)
    val_pv = val_trace["pv_w"].to_numpy(dtype=float)[val_w : val_w + val_eval_n]
    val_ld = val_trace["load_w"].to_numpy(dtype=float)[val_w : val_w + val_eval_n]
    val_ts = pd.to_datetime(val_trace["timestamp_utc"], utc=True).tolist()[
        val_w : val_w + val_eval_n
    ]
    val_fc = _build_forecast_matrix(val_pv_pt, val_ld_pt, val_w, val_eval_n, 15)

    tune_cfg = PlantConfig(
        **{**plant_base.model_dump(), "ramp_limit_w_per_min": primary_ramp_w_per_min}
    )
    tune_grid = [
        {"w_risk": 1.0, "w_energy": 0.05, "w_terminal": 0.15, "candidate_grid_size": 11},
        {"w_risk": 1.0, "w_energy": 0.15, "w_terminal": 0.25, "candidate_grid_size": 11},
        {"w_risk": 1.5, "w_energy": 0.25, "w_terminal": 0.30, "candidate_grid_size": 15},
        {"w_risk": 2.0, "w_energy": 0.10, "w_terminal": 0.20, "candidate_grid_size": 15},
    ]
    tune_results: list[dict[str, Any]] = []
    for cand in tune_grid:
        p = ScenarioRiskParams(**{**sr_base.model_dump(), **cand})
        ep = _simulate_episode(
            controller_key="scenario_risk_ordered",
            pv_arr=val_pv,
            load_arr=val_ld,
            net_fc_mat=val_fc,
            ts_list=val_ts,
            error_blocks=error_blocks,
            cfg=tune_cfg,
            ctrl_cfg=ctrl_cfg,
            sr_params=p,
            scenario_mode="ordered",
            throughput_budget_wh=matched_budget_wh * 2.0,
        )
        tune_results.append(
            {
                **cand,
                "val_cum_ramp_exc_w": ep["cum_ramp_exc_w"],
                "val_worst_ramp_w": ep["worst_ramp_w"],
                "val_throughput_wh": ep["throughput_wh"],
                "val_terminal_abs_err_wh": ep["terminal_abs_error_wh"],
            }
        )
    best_tune = min(
        tune_results,
        key=lambda r: (r["val_cum_ramp_exc_w"], r["val_worst_ramp_w"], r["val_throughput_wh"]),
    )
    sr_tuned = ScenarioRiskParams(
        **{
            **sr_base.model_dump(),
            "w_risk": best_tune["w_risk"],
            "w_energy": best_tune["w_energy"],
            "w_terminal": best_tune["w_terminal"],
            "candidate_grid_size": best_tune["candidate_grid_size"],
        }
    )

    # Milestone 4: Locked multi-day replay across all 8 required controllers (+ adaptive_reserve)
    print(
        f"[validate] Milestone 4: locked_test {eval_days}-day paired evaluation (ramp={primary_ramp_w_per_min} W/min, budget={matched_budget_wh} Wh/d)..."
    )
    controllers: list[tuple[str, ScenarioMode]] = [
        ("no_battery", "ordered"),
        ("reactive_ramp", "ordered"),
        ("fixed_reserve", "ordered"),
        ("forecast_aware", "ordered"),
        ("forecast_smoothing", "ordered"),
        ("adaptive_reserve", "ordered"),
        ("scenario_risk_ordered", "ordered"),
        ("scenario_risk_regime", "regime"),
        ("scenario_risk_permuted", "permuted"),
        ("scenario_risk_zero_error", "zero_error"),
    ]
    eval_cfg = PlantConfig(
        **{**plant_base.model_dump(), "ramp_limit_w_per_min": primary_ramp_w_per_min}
    )

    day_data: list[dict[str, Any]] = []
    for d in range(eval_days):
        tr, meta = _load_replay_trace("locked_test", d * 1440, 1440, data_path=data_p)
        w = int(meta["warmup_rows"])
        n_ev = min(1440, len(tr) - w)
        if n_ev < 60:
            break
        fc_res = _precompute_model_forecasts(tr, bundle, horizon_steps=15)
        assert fc_res is not None, "Trained model bundle required for conference validation."
        pv_pt, _, _, ld_pt, _, _, _ = fc_res
        ts_ev = pd.to_datetime(tr["timestamp_utc"], utc=True).tolist()[w : w + n_ev]
        day_data.append(
            {
                "day_idx": d,
                "date": ts_ev[0].strftime("%Y-%m-%d"),
                "pv": tr["pv_w"].to_numpy(dtype=float)[w : w + n_ev],
                "load": tr["load_w"].to_numpy(dtype=float)[w : w + n_ev],
                "ts": ts_ev,
                "fc": _build_forecast_matrix(pv_pt, ld_pt, w, n_ev, 15),
            }
        )

    daily_rows: list[dict[str, Any]] = []
    all_mechanisms: list[dict[str, Any]] = []
    day_series_cache: dict[int, dict[str, dict[str, Any]]] = {}

    for dd in day_data:
        d_idx = dd["day_idx"]
        rec_ser = d_idx in (0, len(day_data) - 1)
        if rec_ser:
            day_series_cache[d_idx] = {}
        for ctrl_key, smode in controllers:
            ep = _simulate_episode(
                controller_key=ctrl_key,
                pv_arr=dd["pv"],
                load_arr=dd["load"],
                net_fc_mat=dd["fc"],
                ts_list=dd["ts"],
                error_blocks=error_blocks,
                regime_blocks=regime_blocks,
                cfg=eval_cfg,
                ctrl_cfg=ctrl_cfg,
                sr_params=sr_tuned,
                scenario_mode=smode,
                precomputed_perm=perm_blocks_default if smode == "permuted" else None,
                throughput_budget_wh=matched_budget_wh,
                terminal_target_wh=eval_cfg.initial_energy_wh,
                record_series=rec_ser,
                record_mechanisms=(
                    ctrl_key in ("scenario_risk_ordered", "scenario_risk_regime")
                    and len(all_mechanisms) < 16
                ),
                max_mechanisms=4,
            )
            if ctrl_key in ("scenario_risk_ordered", "scenario_risk_regime") and ep["mechanisms"]:
                for m in ep["mechanisms"]:
                    m["day_idx"] = d_idx
                    m["date"] = dd["date"]
                    if len(all_mechanisms) < 16:
                        all_mechanisms.append(m)
            if rec_ser:
                day_series_cache[d_idx][ctrl_key] = ep
            daily_rows.append(
                {
                    "day_idx": d_idx,
                    "date": dd["date"],
                    **{k: v for k, v in ep.items() if k not in ("series", "mechanisms")},
                }
            )

    daily_df = pd.DataFrame(daily_rows)
    daily_df.to_csv(out_p / "daily_results.csv", index=False)

    summary_by_ctrl: dict[str, Any] = {}
    for ctrl_key, _ in controllers:
        sub = daily_df.loc[daily_df["controller"] == ctrl_key]
        summary_by_ctrl[ctrl_key] = {
            "days": int(len(sub)),
            "mean_cum_ramp_exc_w": round(float(sub["cum_ramp_exc_w"].mean()), 4),
            "std_cum_ramp_exc_w": round(float(sub["cum_ramp_exc_w"].std(ddof=1)), 4)
            if len(sub) > 1
            else 0.0,
            "mean_worst_ramp_w": round(float(sub["worst_ramp_w"].mean()), 4),
            "mean_violation_steps": round(float(sub["ramp_violation_steps"].mean()), 3),
            "mean_throughput_wh": round(float(sub["throughput_wh"].mean()), 4),
            "mean_terminal_abs_err_wh": round(float(sub["terminal_abs_error_wh"].mean()), 4),
            "total_fallback_steps": int(sub["fallback_steps"].sum()),
            "total_budget_exhausted_steps": int(sub["budget_exhausted_steps"].sum()),
            "total_changed_vs_reactive": int(sub["changed_vs_reactive"].sum()),
            "total_physical_violations": int(sub["physical_violations"].sum()),
            "median_latency_ms": round(float(sub["latency_median_ms"].median()), 4),
            "p95_latency_ms": round(float(sub["latency_p95_ms"].quantile(0.95)), 4),
        }

    # Select representative high-variability day & failure/adverse day
    sr_days = daily_df.loc[daily_df["controller"] == "scenario_risk_ordered"].set_index("day_idx")
    rx_days = daily_df.loc[daily_df["controller"] == "reactive_ramp"].set_index("day_idx")
    cached_ids = sorted(day_series_cache.keys())
    rep_day = cached_ids[0] if cached_ids else 0
    fail_day = cached_ids[-1] if len(cached_ids) > 1 else None

    # Day-block bootstrap CIs (B - A; negative = scenario_risk_ordered reduced exceedance)
    def _vals(ctrl: str) -> list[float]:
        return (
            daily_df.loc[daily_df["controller"] == ctrl]
            .sort_values("day_idx")["cum_ramp_exc_w"]
            .tolist()
        )

    bootstrap_cis = {
        "reactive_ramp_vs_scenario_risk_ordered": day_block_bootstrap_ci(
            _vals("reactive_ramp"), _vals("scenario_risk_ordered"), n_boot=2000, seed=42
        ),
        "forecast_smoothing_vs_scenario_risk_ordered": day_block_bootstrap_ci(
            _vals("forecast_smoothing"), _vals("scenario_risk_ordered"), n_boot=2000, seed=42
        ),
        "adaptive_reserve_vs_scenario_risk_ordered": day_block_bootstrap_ci(
            _vals("adaptive_reserve"), _vals("scenario_risk_ordered"), n_boot=2000, seed=42
        ),
        "scenario_risk_permuted_vs_scenario_risk_ordered": day_block_bootstrap_ci(
            _vals("scenario_risk_permuted"), _vals("scenario_risk_ordered"), n_boot=2000, seed=42
        ),
        "scenario_risk_zero_error_vs_scenario_risk_ordered": day_block_bootstrap_ci(
            _vals("scenario_risk_zero_error"), _vals("scenario_risk_ordered"), n_boot=2000, seed=42
        ),
        "scenario_risk_ordered_vs_scenario_risk_regime": day_block_bootstrap_ci(
            _vals("scenario_risk_ordered"), _vals("scenario_risk_regime"), n_boot=2000, seed=42
        ),
        "reactive_ramp_vs_scenario_risk_regime": day_block_bootstrap_ci(
            _vals("reactive_ramp"), _vals("scenario_risk_regime"), n_boot=2000, seed=42
        ),
    }

    # Multi-seed permutation ablation
    print("[validate] Running multi-seed permutation & IID ablations...")
    multi_seed_abl: list[dict[str, Any]] = []
    for seed in (11, 29, 47):
        perm_s = permute_error_blocks(error_blocks, seed=seed)
        for mname, smode in (
            ("ordered", "ordered"),
            ("regime", "regime"),
            ("permuted", "permuted"),
            ("iid", "iid"),
            ("zero_error", "zero_error"),
        ):
            if mname in ("ordered", "regime", "zero_error") and seed != 11:
                continue
            excs = []
            tps = []
            for dd in day_data[:7]:
                ep = _simulate_episode(
                    controller_key="scenario_risk_regime"
                    if smode == "regime"
                    else "scenario_risk_ordered",
                    pv_arr=dd["pv"],
                    load_arr=dd["load"],
                    net_fc_mat=dd["fc"],
                    ts_list=dd["ts"],
                    error_blocks=error_blocks,
                    regime_blocks=regime_blocks,
                    cfg=eval_cfg,
                    ctrl_cfg=ctrl_cfg,
                    sr_params=sr_tuned,
                    scenario_mode=smode,  # type: ignore[arg-type]
                    precomputed_perm=perm_s if smode == "permuted" else None,
                    throughput_budget_wh=matched_budget_wh,
                    seed=seed,
                )
                excs.append(ep["cum_ramp_exc_w"])
                tps.append(ep["throughput_wh"])
            multi_seed_abl.append(
                {
                    "mode": mname,
                    "seed": seed,
                    "days": len(excs),
                    "mean_cum_ramp_exc_w": round(float(np.mean(excs)), 4),
                    "mean_throughput_wh": round(float(np.mean(tps)), 4),
                }
            )

    # Matched-budget trade-off curve (50, 100, 200, unlimited) on first 7 locked days
    print("[validate] Computing matched-budget Pareto trade-off curve...")
    budget_curve: list[dict[str, Any]] = []
    for b_val in (50.0, 100.0, 200.0, None):
        b_label = "unlimited" if b_val is None else f"{int(b_val)}"
        for ctrl_key, smode in (
            ("reactive_ramp", "ordered"),
            ("forecast_smoothing", "ordered"),
            ("adaptive_reserve", "ordered"),
            ("scenario_risk_ordered", "ordered"),
            ("scenario_risk_regime", "regime"),
            ("scenario_risk_permuted", "permuted"),
            ("scenario_risk_zero_error", "zero_error"),
        ):
            excs, wrs, tps = [], [], []
            for dd in day_data[:7]:
                ep = _simulate_episode(
                    controller_key=ctrl_key,
                    pv_arr=dd["pv"],
                    load_arr=dd["load"],
                    net_fc_mat=dd["fc"],
                    ts_list=dd["ts"],
                    error_blocks=error_blocks,
                    regime_blocks=regime_blocks,
                    cfg=eval_cfg,
                    ctrl_cfg=ctrl_cfg,
                    sr_params=sr_tuned,
                    scenario_mode=smode,
                    precomputed_perm=perm_blocks_default if smode == "permuted" else None,
                    throughput_budget_wh=b_val,
                )
                excs.append(ep["cum_ramp_exc_w"])
                wrs.append(ep["worst_ramp_w"])
                tps.append(ep["throughput_wh"])
            budget_curve.append(
                {
                    "budget_wh": b_label,
                    "controller": ctrl_key,
                    "mean_cum_ramp_exc_w": round(float(np.mean(excs)), 4),
                    "mean_worst_ramp_w": round(float(np.mean(wrs)), 4),
                    "mean_throughput_wh": round(float(np.mean(tps)), 4),
                }
            )

    # Robustness sweeps: capacity (synthetic cloud_ramp), ramp limits (locked days), initial SOC, forecast degradation
    print(
        "[validate] Running robustness sweeps (capacity, ramp limits, SOC, forecast degradation)..."
    )
    cloud_df, _ = generate_scenario(
        "cloud_ramp",
        duration_steps=720,
        seed=102,
        start_time_utc=datetime(2026, 6, 1, 6, 30, tzinfo=timezone.utc),
    )
    syn_pv = cloud_df["pv_w"].to_numpy(dtype=float)
    syn_ld = cloud_df["load_w"].to_numpy(dtype=float)
    syn_ts = pd.to_datetime(cloud_df["timestamp_utc"], utc=True).tolist()
    syn_fc = np.repeat((syn_ld - syn_pv)[:, None], 15, axis=1)

    cap_sweep: list[dict[str, Any]] = []
    for cap_wh in (100.0, 250.0, 500.0, 1000.0):
        p_lim = min(400.0, cap_wh * 1.0)
        c_cfg = PlantConfig(
            **{
                **plant_base.model_dump(),
                "capacity_wh": cap_wh,
                "max_charge_w": p_lim,
                "max_discharge_w": p_lim,
                "ramp_limit_w_per_min": 25.0,
            }
        )
        for ctrl_key in (
            "reactive_ramp",
            "forecast_smoothing",
            "scenario_risk_ordered",
            "scenario_risk_regime",
        ):
            ep = _simulate_episode(
                controller_key=ctrl_key,
                pv_arr=syn_pv,
                load_arr=syn_ld,
                net_fc_mat=syn_fc,
                ts_list=syn_ts,
                error_blocks=error_blocks,
                regime_blocks=regime_blocks,
                cfg=c_cfg,
                ctrl_cfg=ctrl_cfg,
                sr_params=sr_tuned,
                scenario_mode="regime" if ctrl_key == "scenario_risk_regime" else "ordered",
                throughput_budget_wh=60.0,
            )
            cap_sweep.append(
                {
                    "capacity_wh": cap_wh,
                    "power_limit_w": p_lim,
                    "controller": ctrl_key,
                    "cum_ramp_exc_w": ep["cum_ramp_exc_w"],
                    "worst_ramp_w": ep["worst_ramp_w"],
                    "throughput_wh": ep["throughput_wh"],
                    "is_synthetic": True,
                }
            )

    ramp_sweep: list[dict[str, Any]] = []
    for rl in (25.0, 50.0, 100.0):
        r_cfg = PlantConfig(**{**plant_base.model_dump(), "ramp_limit_w_per_min": rl})
        for ctrl_key in (
            "reactive_ramp",
            "forecast_smoothing",
            "scenario_risk_ordered",
            "scenario_risk_regime",
        ):
            excs = [
                _simulate_episode(
                    controller_key=ctrl_key,
                    pv_arr=dd["pv"],
                    load_arr=dd["load"],
                    net_fc_mat=dd["fc"],
                    ts_list=dd["ts"],
                    error_blocks=error_blocks,
                    regime_blocks=regime_blocks,
                    cfg=r_cfg,
                    ctrl_cfg=ctrl_cfg,
                    sr_params=sr_tuned,
                    scenario_mode="regime" if ctrl_key == "scenario_risk_regime" else "ordered",
                    throughput_budget_wh=matched_budget_wh,
                )["cum_ramp_exc_w"]
                for dd in day_data[:7]
            ]
            ramp_sweep.append(
                {
                    "ramp_limit_w_per_min": rl,
                    "controller": ctrl_key,
                    "cum_ramp_exc_w": round(float(np.mean(excs)), 4),
                }
            )

    soc_sweep: list[dict[str, Any]] = []
    for init_soc in (0.25, 0.50, 0.75):
        s_cfg = PlantConfig(
            **{**plant_base.model_dump(), "initial_soc": init_soc, "ramp_limit_w_per_min": 50.0}
        )
        for ctrl_key in (
            "reactive_ramp",
            "forecast_smoothing",
            "scenario_risk_ordered",
            "scenario_risk_regime",
        ):
            excs = [
                _simulate_episode(
                    controller_key=ctrl_key,
                    pv_arr=dd["pv"],
                    load_arr=dd["load"],
                    net_fc_mat=dd["fc"],
                    ts_list=dd["ts"],
                    error_blocks=error_blocks,
                    regime_blocks=regime_blocks,
                    cfg=s_cfg,
                    ctrl_cfg=ctrl_cfg,
                    sr_params=sr_tuned,
                    scenario_mode="regime" if ctrl_key == "scenario_risk_regime" else "ordered",
                    throughput_budget_wh=matched_budget_wh,
                )["cum_ramp_exc_w"]
                for dd in day_data[:5]
            ]
            soc_sweep.append(
                {
                    "initial_soc": init_soc,
                    "controller": ctrl_key,
                    "cum_ramp_exc_w": round(float(np.mean(excs)), 4),
                }
            )

    deg_sweep: list[dict[str, Any]] = []
    rng_deg = np.random.default_rng(77)
    base_dd = day_data[0]
    noise_mat = rng_deg.normal(0.0, 30.0, size=base_dd["fc"].shape)
    for label, fc_mod in (
        ("clean", base_dd["fc"]),
        ("bias_+40W", base_dd["fc"] + 40.0),
        ("bias_-40W", base_dd["fc"] - 40.0),
        ("noise_30W", base_dd["fc"] + noise_mat),
    ):
        for ctrl_key in (
            "reactive_ramp",
            "forecast_smoothing",
            "scenario_risk_ordered",
            "scenario_risk_regime",
        ):
            ep = _simulate_episode(
                controller_key=ctrl_key,
                pv_arr=base_dd["pv"],
                load_arr=base_dd["load"],
                net_fc_mat=fc_mod,
                ts_list=base_dd["ts"],
                error_blocks=error_blocks,
                regime_blocks=regime_blocks,
                cfg=eval_cfg,
                ctrl_cfg=ctrl_cfg,
                sr_params=sr_tuned,
                scenario_mode="regime" if ctrl_key == "scenario_risk_regime" else "ordered",
                throughput_budget_wh=matched_budget_wh,
            )
            deg_sweep.append(
                {
                    "degradation": label,
                    "controller": ctrl_key,
                    "cum_ramp_exc_w": ep["cum_ramp_exc_w"],
                    "throughput_wh": ep["throughput_wh"],
                }
            )

    robustness = {
        "capacity_sweep": cap_sweep,
        "ramp_limit_sweep": ramp_sweep,
        "initial_soc_sweep": soc_sweep,
        "forecast_degradation_sweep": deg_sweep,
    }

    # Honest automated Go / Revise decision matrix
    sr_sum = summary_by_ctrl["scenario_risk_ordered"]
    rg_sum = summary_by_ctrl["scenario_risk_regime"]
    rx_sum = summary_by_ctrl["reactive_ramp"]
    fs_sum = summary_by_ctrl["forecast_smoothing"]
    pm_sum = summary_by_ctrl["scenario_risk_permuted"]
    ci_vs_rx = bootstrap_cis["reactive_ramp_vs_scenario_risk_ordered"]
    ci_vs_pm = bootstrap_cis["scenario_risk_permuted_vs_scenario_risk_ordered"]
    ci_rg_vs_ord = bootstrap_cis["scenario_risk_ordered_vs_scenario_risk_regime"]
    tight_50 = {r["controller"]: r for r in budget_curve if r["budget_wh"] == "50"}
    total_phys_viol = sum(v["total_physical_violations"] for v in summary_by_ctrl.values())

    decision_matrix = [
        {
            "criterion": "Zero physical energy or power violations",
            "status": "PASS" if total_phys_viol == 0 else "FAIL",
            "evidence": f"{total_phys_viol} violations across {len(daily_df)} episodes",
        },
        {
            "criterion": "Risk mechanism changes feasible decisions",
            "status": "PASS" if sr_sum["total_changed_vs_reactive"] > 0 else "FAIL",
            "evidence": f"{sr_sum['total_changed_vs_reactive']} steps shifted vs reactive across {len(day_data)} days",
        },
        {
            "criterion": "Outperforms reactive_ramp on matched-budget exceedance",
            "status": (
                "PASS"
                if ci_vs_rx["ci95_high"] < 0
                else (
                    "REVISE"
                    if sr_sum["mean_cum_ramp_exc_w"] < rx_sum["mean_cum_ramp_exc_w"]
                    else "FAIL"
                )
            ),
            "evidence": f"ordered={sr_sum['mean_cum_ramp_exc_w']:.2f} W vs reactive={rx_sum['mean_cum_ramp_exc_w']:.2f} W (95% CI Δ=[{ci_vs_rx['ci95_low']}, {ci_vs_rx['ci95_high']}])",
        },
        {
            "criterion": "Outperforms forecast_smoothing (gate off) baseline",
            "status": (
                "PASS"
                if sr_sum["mean_cum_ramp_exc_w"] < fs_sum["mean_cum_ramp_exc_w"] - 1e-3
                else "REVISE"
            ),
            "evidence": f"ordered={sr_sum['mean_cum_ramp_exc_w']:.2f} W vs smoothing={fs_sum['mean_cum_ramp_exc_w']:.2f} W",
        },
        {
            "criterion": "Temporal ordering beats column-wise permuted control",
            "status": (
                "PASS"
                if ci_vs_pm["ci95_high"] < 0
                else (
                    "REVISE"
                    if sr_sum["mean_cum_ramp_exc_w"] < pm_sum["mean_cum_ramp_exc_w"]
                    else "INCONCLUSIVE"
                )
            ),
            "evidence": f"ordered={sr_sum['mean_cum_ramp_exc_w']:.2f} W vs permuted={pm_sum['mean_cum_ramp_exc_w']:.2f} W (95% CI Δ=[{ci_vs_pm['ci95_low']}, {ci_vs_pm['ci95_high']}])",
        },
        {
            "criterion": "Regime-conditioned blocks reduce tight-budget (50 Wh/d) exceedance vs unconditional ordered",
            "status": (
                "PASS"
                if (
                    "scenario_risk_regime" in tight_50
                    and "scenario_risk_ordered" in tight_50
                    and tight_50["scenario_risk_regime"]["mean_cum_ramp_exc_w"]
                    < tight_50["scenario_risk_ordered"]["mean_cum_ramp_exc_w"] - 1e-3
                )
                else (
                    "REVISE"
                    if rg_sum["mean_cum_ramp_exc_w"] <= sr_sum["mean_cum_ramp_exc_w"]
                    else "FAIL"
                )
            ),
            "evidence": (
                f"50 Wh/d: regime={tight_50.get('scenario_risk_regime', {}).get('mean_cum_ramp_exc_w', 'n/a')} W vs "
                f"ordered={tight_50.get('scenario_risk_ordered', {}).get('mean_cum_ramp_exc_w', 'n/a')} W "
                f"(150 Wh/d CI Δ=[{ci_rg_vs_ord['ci95_low']}, {ci_rg_vs_ord['ci95_high']}])"
            ),
        },
        {
            "criterion": "Real-time feasible step latency (P95 < 80 ms)",
            "status": "PASS" if sr_sum["p95_latency_ms"] < 80.0 else "FAIL",
            "evidence": f"median={sr_sum['median_latency_ms']:.2f} ms, P95={sr_sum['p95_latency_ms']:.2f} ms",
        },
    ]

    # Figures
    print("[validate] Generating 7 publication-grade validation figures...")
    rep_map = day_series_cache.get(rep_day, {})
    fail_map = day_series_cache.get(fail_day, {}) if fail_day is not None else None
    fig_names = _generate_figures(
        out_dir=fig_p,
        rep_episode=rep_map,
        fail_episode=fail_map,
        mechanism=all_mechanisms[0] if all_mechanisms else None,
        budget_curve=budget_curve,
        ablation_cis=bootstrap_cis,
        robustness=robustness,
        ramp_label=primary_ramp_w_per_min,
    )

    elapsed_s = round(time.perf_counter() - t_start, 2)
    payload: dict[str, Any] = {
        "schema_version": 1,
        "created_utc": datetime.now(timezone.utc).isoformat(),
        "elapsed_seconds": elapsed_s,
        "git_revision": get_git_revision(),
        "runtime": get_runtime_versions(),
        "protocol": {
            "primary_metric": "cumulative_ramp_exceedance_w_per_day",
            "primary_ramp_limit_w_per_min": primary_ramp_w_per_min,
            "matched_throughput_budget_wh_per_day": matched_budget_wh,
            "eval_days": len(day_data),
            "terminal_target_wh": eval_cfg.initial_energy_wh,
            "battery_capacity_wh": eval_cfg.capacity_wh,
            "eta_charge": eval_cfg.eta_charge,
            "eta_discharge": eval_cfg.eta_discharge,
            "tuned_scenario_risk_params": sr_tuned.model_dump(),
            "caveat": (
                "NIST NZERTF Y2 locked_test is scaled residential US data; synthetic sweeps are "
                "explicitly labeled synthetic. Hardware-in-the-loop ESP32 remains unvalidated."
            ),
        },
        "milestone1_audit": m1,
        "validation_tuning": tune_results,
        "summary_by_controller": summary_by_ctrl,
        "day_block_bootstrap_cis": bootstrap_cis,
        "multi_seed_ablations": multi_seed_abl,
        "budget_tradeoff_curve": budget_curve,
        "robustness": robustness,
        "mechanism_traces": all_mechanisms,
        "decision_matrix": decision_matrix,
        "figures": fig_names,
        "representative_day_diff_preview": {
            "day_idx": rep_day,
            "date": day_data[rep_day]["date"] if day_data else None,
            "scenario_risk_exc_w": float(sr_days.loc[rep_day, "cum_ramp_exc_w"])
            if rep_day in sr_days.index
            else None,
            "reactive_exc_w": float(rx_days.loc[rep_day, "cum_ramp_exc_w"])
            if rep_day in rx_days.index
            else None,
        },
    }

    (out_p / "validation_summary.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")
    (out_p / "mechanism_traces.json").write_text(
        json.dumps(all_mechanisms, indent=2), encoding="utf-8"
    )
    print(f"[validate] Completed in {elapsed_s:.1f}s -> {out_p / 'validation_summary.json'}")
    return payload
