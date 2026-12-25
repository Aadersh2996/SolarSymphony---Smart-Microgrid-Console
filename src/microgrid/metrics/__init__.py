"""Evaluation metrics for forecasting, control, demand response, faults, and agents."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd


def forecast_metrics(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    y_lower: np.ndarray | None = None,
    y_upper: np.ndarray | None = None,
    *,
    nominal_coverage: float = 0.90,
    quantiles: dict[float, np.ndarray] | None = None,
) -> dict[str, Any]:
    """Compute MAE, RMSE, PICP (interval coverage), MPIW (mean width), and optional pinball loss."""
    yt = np.asarray(y_true, dtype=float)
    yp = np.asarray(y_pred, dtype=float)
    ok = np.isfinite(yt) & np.isfinite(yp)
    if y_lower is not None and y_upper is not None:
        yl = np.asarray(y_lower, dtype=float)
        yu = np.asarray(y_upper, dtype=float)
        ok &= np.isfinite(yl) & np.isfinite(yu)
    else:
        yl = yu = None

    n = int(ok.sum())
    if n == 0:
        return {"n": 0, "mae_w": None, "rmse_w": None, "picp": None, "mpiw_w": None}

    err = yp[ok] - yt[ok]
    out: dict[str, Any] = {
        "n": n,
        "mae_w": round(float(np.mean(np.abs(err))), 4),
        "rmse_w": round(float(np.sqrt(np.mean(err**2))), 4),
        "bias_w": round(float(np.mean(err)), 4),
    }

    if yl is not None and yu is not None:
        inside = (yt[ok] >= yl[ok] - 1e-9) & (yt[ok] <= yu[ok] + 1e-9)
        width = yu[ok] - yl[ok]
        out["nominal_coverage"] = nominal_coverage
        out["picp"] = round(float(np.mean(inside)), 4)
        out["mpiw_w"] = round(float(np.mean(width)), 4)
        out["coverage_gap"] = round(float(np.mean(inside) - nominal_coverage), 4)
        alpha = 1.0 - nominal_coverage
        below = np.maximum(0.0, yl[ok] - yt[ok])
        above = np.maximum(0.0, yt[ok] - yu[ok])
        out["interval_score_w"] = round(float(np.mean(width + (2.0 / alpha) * (below + above))), 4)

    if quantiles:
        pb: dict[str, float] = {}
        for q, q_arr in quantiles.items():
            qa = np.asarray(q_arr, dtype=float)
            m = ok & np.isfinite(qa)
            if m.sum() > 0:
                diff = yt[m] - qa[m]
                loss = np.maximum(q * diff, (q - 1.0) * diff)
                pb[f"q{int(round(q * 100)):02d}"] = round(float(np.mean(loss)), 4)
        if pb:
            out["pinball_loss_w"] = pb
            out["pinball_mean_w"] = round(float(np.mean(list(pb.values()))), 4)
    return out


def control_metrics(
    steps_df: pd.DataFrame,
    *,
    step_seconds: float = 60.0,
    ramp_limit_w_per_min: float = 100.0,
    tariff_enabled: bool = False,
    import_rate_per_kwh: float | None = None,
    export_rate_per_kwh: float | None = None,
    currency: str | None = None,
) -> dict[str, Any]:
    """Compute energy-balance, ramp, battery, latency, and optional tariff metrics from steps log."""
    if steps_df.empty:
        return {"step_count": 0}

    dt_h = step_seconds / 3600.0
    ramp_allow = ramp_limit_w_per_min * (step_seconds / 60.0)

    pv_wh = float(steps_df["pv_w"].sum() * dt_h)
    pv_used_wh = float(steps_df["pv_used_w"].sum() * dt_h) if "pv_used_w" in steps_df else pv_wh
    curtail_wh = (
        float(steps_df["curtailment_w"].sum() * dt_h) if "curtailment_w" in steps_df else 0.0
    )
    load_wh = float(steps_df["load_w"].sum() * dt_h)
    unserved_wh = (
        float(steps_df["unserved_load_w"].sum() * dt_h) if "unserved_load_w" in steps_df else 0.0
    )
    crit_int_wh = (
        float(steps_df["critical_interrupted_w"].sum() * dt_h)
        if "critical_interrupted_w" in steps_df
        else 0.0
    )

    grid = steps_df["grid_w"].to_numpy(dtype=float)
    import_wh = float(np.maximum(grid, 0.0).sum() * dt_h)
    export_wh = float(np.maximum(-grid, 0.0).sum() * dt_h)

    b_app = steps_df["applied_b_w"].to_numpy(dtype=float)
    b_req = steps_df["requested_b_w"].to_numpy(dtype=float)
    throughput_wh = float(np.abs(b_app).sum() * dt_h)

    ramps = np.abs(steps_df["grid_ramp_w"].to_numpy(dtype=float))
    ramp_exc = np.maximum(0.0, ramps - ramp_allow)
    ramp_viol_mask = ramp_exc > 1e-9

    e_init = float(steps_df["battery_wh_before"].iloc[0])
    e_term = float(steps_df["battery_wh_after"].iloc[-1])

    out: dict[str, Any] = {
        "step_count": int(len(steps_df)),
        "duration_hours": round(len(steps_df) * dt_h, 3),
        "pv_energy_wh": round(pv_wh, 4),
        "pv_used_energy_wh": round(pv_used_wh, 4),
        "curtailment_wh": round(curtail_wh, 4),
        "renewable_utilisation_pct": round(100.0 * pv_used_wh / pv_wh, 3) if pv_wh > 1e-6 else None,
        "load_energy_wh": round(load_wh, 4),
        "unserved_demand_wh": round(unserved_wh, 4),
        "critical_interrupted_wh": round(crit_int_wh, 4),
        "critical_interruption_steps": int(
            (steps_df["critical_interrupted_w"].to_numpy(dtype=float) > 1e-6).sum()
        )
        if "critical_interrupted_w" in steps_df
        else 0,
        "grid_import_wh": round(import_wh, 4),
        "grid_export_wh": round(export_wh, 4),
        "net_grid_wh": round(import_wh - export_wh, 4),
        "ramp_limit_w_per_step": round(ramp_allow, 4),
        "cumulative_ramp_exceedance_w": round(float(ramp_exc.sum()), 4),
        "mean_ramp_exceedance_w": round(float(ramp_exc.mean()), 4),
        "ramp_violation_count": int(ramp_viol_mask.sum()),
        "ramp_violation_pct": round(100.0 * float(ramp_viol_mask.mean()), 3),
        "worst_ramp_w_per_step": round(float(ramps.max()), 4),
        "unavoidable_ramp_steps": int(steps_df["ramp_feasible_intersection_empty"].sum())
        if "ramp_feasible_intersection_empty" in steps_df
        else 0,
        "battery_throughput_wh": round(throughput_wh, 4),
        "battery_initial_wh": round(e_init, 4),
        "battery_terminal_wh": round(e_term, 4),
        "battery_energy_delta_wh": round(e_term - e_init, 4),
        "req_vs_applied_mae_w": round(float(np.abs(b_req - b_app).mean()), 4),
        "req_vs_applied_max_w": round(float(np.abs(b_req - b_app).max()), 4),
        "clipped_steps": int(steps_df["clipped"].sum()) if "clipped" in steps_df else 0,
        "fallback_steps": int((steps_df["status"] != "ok").sum()) if "status" in steps_df else 0,
        "degraded_steps": int(steps_df["degraded_mode"].sum())
        if "degraded_mode" in steps_df
        else 0,
        "reserve_conflict_steps": int(steps_df["reserve_conflict"].sum())
        if "reserve_conflict" in steps_df
        else 0,
        "max_energy_balance_error_w": round(
            float(np.abs(steps_df["energy_balance_error_w"]).max()), 9
        )
        if "energy_balance_error_w" in steps_df
        else 0.0,
    }

    if "latency_ms" in steps_df.columns:
        lat = steps_df["latency_ms"].to_numpy(dtype=float)
        lat = lat[np.isfinite(lat)]
        if len(lat):
            out["latency_mean_ms"] = round(float(lat.mean()), 4)
            out["latency_p95_ms"] = round(float(np.quantile(lat, 0.95)), 4)

    if tariff_enabled and import_rate_per_kwh is not None:
        exp_rate = float(export_rate_per_kwh or 0.0)
        cost = (import_wh / 1000.0) * float(import_rate_per_kwh) - (export_wh / 1000.0) * exp_rate
        out["energy_cost"] = round(cost, 4)
        out["energy_cost_currency"] = currency

    return out


def fault_detection_metrics(
    truth_is_fault: np.ndarray,
    detected_fault: np.ndarray,
    genuine_change_mask: np.ndarray | None = None,
) -> dict[str, Any]:
    """Evaluate fault detector without leaking labels to the detector itself."""
    yt = np.asarray(truth_is_fault, dtype=bool)
    yp = np.asarray(detected_fault, dtype=bool)
    if len(yt) != len(yp):
        raise ValueError("truth_is_fault and detected_fault must have equal length.")

    tp = int((yt & yp).sum())
    fn = int((yt & ~yp).sum())
    fp = int((~yt & yp).sum())
    tn = int((~yt & ~yp).sum())

    recall = tp / (tp + fn) if (tp + fn) > 0 else None
    fpr = fp / (fp + tn) if (fp + tn) > 0 else None
    precision = tp / (tp + fp) if (tp + fp) > 0 else None

    ttd: list[int] = []
    rec_times: list[int] = []
    i = 0
    n = len(yt)
    while i < n:
        if yt[i]:
            start = i
            while i < n and yt[i]:
                i += 1
            end = i
            det_hits = np.where(yp[start:end])[0]
            if len(det_hits):
                ttd.append(int(det_hits[0]))
            after = np.where(~yp[end:])[0]
            if len(after):
                rec_times.append(int(after[0]))
        else:
            i += 1

    gc_fpr = None
    if genuine_change_mask is not None:
        gm = np.asarray(genuine_change_mask, dtype=bool) & ~yt
        if gm.sum() > 0:
            gc_fpr = round(float(yp[gm].mean()), 4)

    return {
        "tp": tp,
        "fn": fn,
        "fp": fp,
        "tn": tn,
        "detection_rate": round(recall, 4) if recall is not None else None,
        "false_alarm_rate": round(fpr, 4) if fpr is not None else None,
        "precision": round(precision, 4) if precision is not None else None,
        "genuine_change_false_alarm_rate": gc_fpr,
        "mean_time_to_detect_steps": round(float(np.mean(ttd)), 2) if ttd else None,
        "mean_recovery_time_steps": round(float(np.mean(rec_times)), 2) if rec_times else None,
    }


def paired_daily_summary(values_a: list[float], values_b: list[float]) -> dict[str, Any]:
    """Paired summary comparing policy A vs policy B (delta = B - A)."""
    a = np.asarray(values_a, dtype=float)
    b = np.asarray(values_b, dtype=float)
    diff = b - a
    n = len(diff)
    if n == 0:
        return {"n_days": 0}
    mean_d = float(diff.mean())
    sd_d = float(diff.std(ddof=1)) if n > 1 else 0.0
    ci_half = (1.96 * sd_d / math.sqrt(n)) if n >= 5 else None
    return {
        "n_days": n,
        "mean_a": round(float(a.mean()), 4),
        "mean_b": round(float(b.mean()), 4),
        "mean_delta_b_minus_a": round(mean_d, 4),
        "std_delta": round(sd_d, 4),
        "median_delta": round(float(np.median(diff)), 4),
        "iqr_delta": round(float(np.quantile(diff, 0.75) - np.quantile(diff, 0.25)), 4),
        "ci95_low": round(mean_d - ci_half, 4) if ci_half is not None else None,
        "ci95_high": round(mean_d + ci_half, 4) if ci_half is not None else None,
        "b_improved_days": int((diff < 0.0).sum()),
        "b_worsened_days": int((diff > 0.0).sum()),
    }


def empirical_cvar(values: list[float] | np.ndarray, alpha: float = 0.90) -> float:
    """Exact finite-sample Rockafellar-Uryasev CVaR at tail level alpha."""
    arr = np.asarray(values, dtype=float)
    arr = arr[np.isfinite(arr)]
    if arr.size == 0:
        return 0.0
    if not (0.0 < alpha < 1.0):
        raise ValueError(f"alpha must lie in (0, 1), got {alpha}")
    sorted_vals = np.sort(arr)
    candidates = np.unique(sorted_vals)
    # Vectorized z + mean(max(loss - z, 0)) / (1 - alpha)
    tail = np.maximum(0.0, sorted_vals[None, :] - candidates[:, None]).mean(axis=1)
    return float(np.min(candidates + tail / (1.0 - alpha)))


def day_block_bootstrap_ci(
    values_a: list[float] | np.ndarray,
    values_b: list[float] | np.ndarray,
    *,
    n_boot: int = 2000,
    seed: int = 42,
    alpha: float = 0.05,
) -> dict[str, Any]:
    """Paired day-block bootstrap CI for delta = B - A across independent episode/day summaries."""
    a = np.asarray(values_a, dtype=float)
    b = np.asarray(values_b, dtype=float)
    if len(a) != len(b) or len(a) == 0:
        return {"n_days": 0}
    diff = b - a
    n = len(diff)
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, n, size=(n_boot, n))
    boot_means = diff[idx].mean(axis=1)
    lo = float(np.quantile(boot_means, alpha / 2.0))
    hi = float(np.quantile(boot_means, 1.0 - alpha / 2.0))
    return {
        "n_days": int(n),
        "n_boot": int(n_boot),
        "mean_a": round(float(a.mean()), 4),
        "mean_b": round(float(b.mean()), 4),
        "mean_delta_b_minus_a": round(float(diff.mean()), 4),
        "median_delta": round(float(np.median(diff)), 4),
        "ci95_low": round(lo, 4),
        "ci95_high": round(hi, 4),
        "p_b_lt_a": round(float((boot_means < 0.0).mean()), 4),
        "b_improved_days": int((diff < -1e-9).sum()),
        "b_tied_days": int((np.abs(diff) <= 1e-9).sum()),
        "b_worsened_days": int((diff > 1e-9).sum()),
    }
