"""Receding-horizon scenario-risk battery controller with exact CVaR rollout scoring.

Uses a finite, auditable set of feasible first actions and vectorized causal rollouts
across aligned forecast-error trajectories. Never relaxes physical plant constraints
and never reads future realized observations.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any, Literal

import numpy as np

from microgrid.config import PlantConfig, ScenarioRiskParams
from microgrid.plant.simulator import compute_feasibility_envelope

ScenarioMode = Literal["ordered", "regime", "permuted", "iid", "zero_error"]
RiskMetric = Literal["exceedance", "worst_ramp"]
RegimeName = Literal["night_calm", "day_steady", "ramp_volatile"]


def classify_causal_regime(
    net_forecast_w: np.ndarray | list[float],
    pv_now_w: float | None = None,
    *,
    ramp_threshold_w: float = 22.0,
) -> RegimeName:
    """Classify current operating regime strictly from causal issue-time forecast/readings."""
    fc = np.asarray(net_forecast_w, dtype=float)
    if fc.size == 0 or not np.all(np.isfinite(fc)):
        return "day_steady"
    fc_span = float(np.max(fc) - np.min(fc))
    if fc_span >= ramp_threshold_w:
        return "ramp_volatile"
    if pv_now_w is not None and np.isfinite(pv_now_w):
        if pv_now_w <= 10.0:
            return "night_calm"
        return "day_steady"
    return "night_calm" if float(np.mean(fc)) >= 0.0 and fc_span < 12.0 else "day_steady"


@dataclass(frozen=True)
class ScenarioRiskDecision:
    requested_b_w: float
    reason: str
    status: str
    discharge_reserve_wh: float
    charge_headroom_wh: float
    reserve_conflict: bool
    diagnostics: dict[str, Any]


def permute_error_blocks(blocks: np.ndarray, seed: int = 42) -> np.ndarray:
    """Independently permute rows within each horizon column without replacement.

    Preserves each horizon's exact empirical marginal values while breaking
    cross-horizon temporal association. Call once per replicate and reuse.
    """
    arr = np.asarray(blocks, dtype=float)
    if arr.ndim != 2 or arr.size == 0:
        return arr.copy()
    rng = np.random.default_rng(seed)
    out = np.empty_like(arr)
    n_rows, n_cols = arr.shape
    for col in range(n_cols):
        out[:, col] = arr[rng.permutation(n_rows), col]
    return out


def select_error_scenarios(
    blocks: np.ndarray | None,
    *,
    horizon: int,
    max_scenarios: int = 64,
    mode: ScenarioMode = "ordered",
    seed: int = 42,
    precomputed_perm: np.ndarray | None = None,
    regime_blocks: dict[str, np.ndarray] | None = None,
    active_regime: RegimeName | None = None,
) -> np.ndarray:
    """Build deterministic `(n_scen, use_h)` error matrix for the chosen scenario mode."""
    if horizon <= 0:
        return np.zeros((1, 0), dtype=float)
    if mode == "zero_error":
        return np.zeros((1, horizon), dtype=float)
    if mode == "regime" and regime_blocks and active_regime in regime_blocks:
        r_blk = regime_blocks[active_regime]
        if r_blk is not None and len(r_blk) >= 8:
            blocks = r_blk
    if blocks is None or len(blocks) == 0:
        return np.zeros((1, horizon), dtype=float)

    arr = np.asarray(blocks, dtype=float)
    if arr.ndim != 2 or arr.shape[1] == 0:
        return np.zeros((1, horizon), dtype=float)

    use_h = min(horizon, arr.shape[1])
    base = arr[:, :use_h]
    finite_rows = np.all(np.isfinite(base), axis=1)
    base = base[finite_rows]
    if len(base) == 0:
        return np.zeros((1, use_h), dtype=float)

    n_rows = len(base)
    k = min(max(1, max_scenarios), n_rows)

    if mode == "permuted":
        src = (
            precomputed_perm[:, :use_h]
            if precomputed_perm is not None and precomputed_perm.shape == base.shape
            else permute_error_blocks(base, seed=seed)
        )
        if n_rows > k:
            idx = np.linspace(0, n_rows - 1, k, dtype=int)
            return src[idx]
        return src

    if mode == "iid":
        rng = np.random.default_rng(seed)
        out = np.empty((k, use_h), dtype=float)
        for col in range(use_h):
            out[:, col] = base[rng.integers(0, n_rows, size=k), col]
        return out

    # Ordered: retain intact calibration vectors (spread deterministically if capped)
    if n_rows > k:
        idx = np.linspace(0, n_rows - 1, k, dtype=int)
        return base[idx]
    return base.copy()


def compute_exact_cvar(losses: np.ndarray, alpha: float = 0.90) -> float:
    """Exact finite-sample Rockafellar-Uryasev CVaR: min_z (z + mean(max(loss - z, 0))/(1-a))."""
    arr = np.asarray(losses, dtype=float)
    if arr.size == 0:
        return 0.0
    if arr.size == 1:
        return float(arr[0])
    s = np.sort(arr)
    uniq = np.unique(s)
    tail = np.maximum(0.0, s[None, :] - uniq[:, None]).mean(axis=1)
    return float(np.min(uniq + tail / (1.0 - alpha)))


def _build_candidate_actions(
    *,
    lo: float,
    hi: float,
    band_lo: float,
    band_hi: float,
    intersection_empty: bool,
    reactive_b: float,
    smoothing_b: float,
    grid_size: int,
) -> np.ndarray:
    pts: list[float] = [reactive_b, smoothing_b, lo, hi]
    if lo <= 0.0 <= hi:
        pts.append(0.0)
    if grid_size >= 3 and hi - lo > 1e-9:
        pts.extend(np.linspace(lo, hi, grid_size).tolist())
    if not intersection_empty and band_hi - band_lo > 1e-9:
        pts.extend(np.linspace(max(lo, band_lo), min(hi, band_hi), max(3, grid_size // 2)).tolist())

    clamped = sorted(min(hi, max(lo, float(v))) for v in pts if np.isfinite(v))
    dedup: list[float] = []
    for v in clamped:
        if not dedup or abs(v - dedup[-1]) > 1e-3:
            dedup.append(v)
    return np.asarray(dedup, dtype=float)


def decide_scenario_risk_detailed(
    *,
    battery_wh: float,
    net_demand_now_w: float,
    previous_grid_w: float,
    net_forecast_w: list[float] | None,
    error_blocks: np.ndarray | None,
    cfg: PlantConfig,
    params: ScenarioRiskParams,
    forecast_stale: bool = False,
    scenario_mode_override: ScenarioMode | None = None,
    precomputed_perm: np.ndarray | None = None,
    regime_blocks: dict[str, np.ndarray] | None = None,
    pv_now_w: float | None = None,
    remaining_budget_wh: float | None = None,
    initial_budget_wh: float | None = None,
    terminal_target_wh: float | None = None,
    risk_metric: RiskMetric = "exceedance",
    issue_time_utc: str | None = None,
    library_id: str = "calibration_default",
    seed: int = 42,
    smoothing_strength: float = 0.65,
) -> ScenarioRiskDecision:
    """Evaluate feasible first actions across error scenarios with causal reactive continuation."""
    t0 = time.perf_counter()
    env = compute_feasibility_envelope(battery_wh, net_demand_now_w, previous_grid_w, cfg)
    dt_h = cfg.dt_h
    ramp_allow = cfg.ramp_allowance_w_per_step

    def _reactive_action() -> tuple[float, str]:
        if env.intersection_empty:
            if env.feasible_max_b_w < env.ramp_band_min_b_w:
                return float(env.feasible_max_b_w), "scenario_risk_fallback_saturated_discharge"
            return float(env.feasible_min_b_w), "scenario_risk_fallback_saturated_charge"
        target_b = min(env.ramp_band_max_b_w, max(env.ramp_band_min_b_w, 0.0))
        b = min(env.intersection_max_b_w, max(env.intersection_min_b_w, target_b))
        return float(b), "scenario_risk_fallback_reactive"

    reactive_b, fallback_reason = _reactive_action()
    mode: ScenarioMode = scenario_mode_override or params.scenario_mode

    if (
        forecast_stale
        or net_forecast_w is None
        or len(net_forecast_w) == 0
        or not np.all(np.isfinite(net_forecast_w))
        or not (np.isfinite(battery_wh) and np.isfinite(net_demand_now_w))
    ):
        solve_ms = (time.perf_counter() - t0) * 1000.0
        return ScenarioRiskDecision(
            requested_b_w=reactive_b,
            reason=fallback_reason,
            status="fallback",
            discharge_reserve_wh=0.0,
            charge_headroom_wh=0.0,
            reserve_conflict=env.intersection_empty,
            diagnostics={
                "fallback_reason": "stale_or_invalid_forecast",
                "scenario_mode": mode,
                "scenario_count": 0,
                "candidate_count": 1,
                "chosen_action_w": round(reactive_b, 4),
                "reactive_action_w": round(reactive_b, 4),
                "changed_from_reactive": False,
                "solve_ms": round(solve_ms, 4),
                "issue_time_utc": issue_time_utc,
                "library_id": library_id,
            },
        )

    horizon = min(params.horizon_steps, len(net_forecast_w))
    base_fc = np.asarray(net_forecast_w[:horizon], dtype=float)
    active_regime = classify_causal_regime(base_fc, pv_now_w=pv_now_w)
    err_scen = select_error_scenarios(
        error_blocks,
        horizon=horizon,
        max_scenarios=params.scenario_count,
        mode=mode,
        seed=seed,
        precomputed_perm=precomputed_perm,
        regime_blocks=regime_blocks,
        active_regime=active_regime,
    )
    use_h = err_scen.shape[1]
    trajs = base_fc[None, :use_h] + err_scen  # (n_scen, use_h)
    n_scen = trajs.shape[0]

    # Smoothing reference action inside intersection when feasible
    f_lead = float(np.mean(base_fc[: min(5, len(base_fc))]))
    target_grid = (1.0 - smoothing_strength) * previous_grid_w + smoothing_strength * f_lead
    raw_smooth = net_demand_now_w - target_grid
    if env.intersection_empty:
        smoothing_b = reactive_b
    else:
        smoothing_b = float(
            min(env.intersection_max_b_w, max(env.intersection_min_b_w, raw_smooth))
        )

    cands = _build_candidate_actions(
        lo=env.feasible_min_b_w,
        hi=env.feasible_max_b_w,
        band_lo=env.ramp_band_min_b_w,
        band_hi=env.ramp_band_max_b_w,
        intersection_empty=env.intersection_empty,
        reactive_b=reactive_b,
        smoothing_b=smoothing_b,
        grid_size=params.candidate_grid_size,
    )
    n_cand = len(cands)
    target_e = (
        float(terminal_target_wh)
        if terminal_target_wh is not None
        else cfg.capacity_wh * params.target_soc
    )

    # Vectorized rollout: shape (n_cand, n_scen)
    g0 = net_demand_now_w - cands
    ramp0 = np.abs(g0 - previous_grid_w)
    exc0 = np.maximum(0.0, ramp0 - ramp_allow)
    e_after0 = (
        battery_wh
        - np.maximum(cands, 0.0) * dt_h / cfg.eta_discharge
        + np.maximum(-cands, 0.0) * dt_h * cfg.eta_charge
    )
    e_after0 = np.clip(e_after0, cfg.e_min_wh, cfg.e_max_wh)
    tp0 = np.abs(cands) * dt_h

    e_mat = np.broadcast_to(e_after0[:, None], (n_cand, n_scen)).copy()
    g_prev = np.broadcast_to(g0[:, None], (n_cand, n_scen)).copy()
    cum_exc = np.broadcast_to(exc0[:, None], (n_cand, n_scen)).copy()
    worst_ramp = np.broadcast_to(ramp0[:, None], (n_cand, n_scen)).copy()
    cum_tp = np.broadcast_to(tp0[:, None], (n_cand, n_scen)).copy()

    budget_cap = (
        float(max(0.0, remaining_budget_wh))
        if remaining_budget_wh is not None
        else (
            float(max(0.0, params.throughput_budget_wh))
            if params.throughput_budget_wh is not None
            else None
        )
    )

    min_e_seen = e_mat.copy()
    max_e_seen = e_mat.copy()

    for k in range(use_h):
        if (time.perf_counter() - t0) * 1000.0 > params.max_solve_ms:
            solve_ms = (time.perf_counter() - t0) * 1000.0
            return ScenarioRiskDecision(
                requested_b_w=reactive_b,
                reason="scenario_risk_timeout_fallback",
                status="fallback",
                discharge_reserve_wh=0.0,
                charge_headroom_wh=0.0,
                reserve_conflict=env.intersection_empty,
                diagnostics={
                    "fallback_reason": "solve_timeout",
                    "scenario_mode": mode,
                    "scenario_count": n_scen,
                    "candidate_count": n_cand,
                    "chosen_action_w": round(reactive_b, 4),
                    "reactive_action_w": round(reactive_b, 4),
                    "changed_from_reactive": False,
                    "solve_ms": round(solve_ms, 4),
                    "issue_time_utc": issue_time_utc,
                    "library_id": library_id,
                },
            )

        net_k = trajs[:, k][None, :]  # (1, n_scen)
        max_dis_e = np.maximum(0.0, (e_mat - cfg.e_min_wh) * cfg.eta_discharge / dt_h)
        max_ch_e = np.maximum(0.0, (cfg.e_max_wh - e_mat) / (cfg.eta_charge * dt_h))
        hi_k = np.minimum(cfg.max_discharge_w, max_dis_e)
        lo_k = -np.minimum(cfg.max_charge_w, max_ch_e)

        if budget_cap is not None:
            rem_k = np.maximum(0.0, (budget_cap - cum_tp) / dt_h)
            hi_k = np.minimum(hi_k, rem_k)
            lo_k = np.maximum(lo_k, -rem_k)

        band_lo = net_k - (g_prev + ramp_allow)
        band_hi = net_k - (g_prev - ramp_allow)
        # Causal reactive continuation: closest to 0 in ramp band, clipped to physical & budget bounds
        target_k = np.clip(0.0, band_lo, band_hi)
        bk = np.clip(target_k, lo_k, hi_k)

        gk = net_k - bk
        rk = np.abs(gk - g_prev)
        cum_exc += np.maximum(0.0, rk - ramp_allow)
        worst_ramp = np.maximum(worst_ramp, rk)
        cum_tp += np.abs(bk) * dt_h

        e_mat = (
            e_mat
            - np.maximum(bk, 0.0) * dt_h / cfg.eta_discharge
            + np.maximum(-bk, 0.0) * dt_h * cfg.eta_charge
        )
        e_mat = np.clip(e_mat, cfg.e_min_wh, cfg.e_max_wh)
        min_e_seen = np.minimum(min_e_seen, e_mat)
        max_e_seen = np.maximum(max_e_seen, e_mat)
        g_prev = gk

    losses_mat = cum_exc if risk_metric == "exceedance" else worst_ramp
    cand_cvar = np.array(
        [compute_exact_cvar(losses_mat[c], alpha=params.risk_alpha) for c in range(n_cand)],
        dtype=float,
    )
    cand_tp = cum_tp.mean(axis=1)
    cand_term_e = e_mat.mean(axis=1)
    cand_term_err = np.abs(e_mat - target_e).mean(axis=1)

    init_b = (
        float(initial_budget_wh)
        if initial_budget_wh is not None and initial_budget_wh > 0.0
        else (
            float(params.throughput_budget_wh)
            if params.throughput_budget_wh is not None and params.throughput_budget_wh > 0.0
            else None
        )
    )
    budget_pressure = 0.0
    if budget_cap is not None and init_b is not None and init_b > 0.0:
        budget_pressure = float(min(1.0, max(0.0, 1.0 - budget_cap / init_b)))

    eff_w_energy = params.w_energy * (1.0 + 3.0 * (budget_pressure**2))
    eff_w_terminal = params.w_terminal * (1.0 - 0.90 * budget_pressure)

    scores = (
        params.w_risk * (cand_cvar / params.risk_scale_w)
        + eff_w_energy * (cand_tp / params.energy_scale_wh)
        + eff_w_terminal * (cand_term_err / params.terminal_scale_wh)
    )

    admissible = np.ones(n_cand, dtype=bool)
    budget_flag = False
    if budget_cap is not None:
        admissible = tp0 <= budget_cap + 1e-9
        if not np.any(admissible):
            # Hard budget exhausted: pick smallest |b0| (zero if feasible), flag violation
            budget_flag = True
            admissible = np.zeros(n_cand, dtype=bool)
            admissible[int(np.argmin(np.abs(cands)))] = True
        elif budget_cap <= 1e-9 and abs(reactive_b) > 1e-6:
            budget_flag = True

    # Under scarce budget pressure, conserve energy whenever reactive achieves zero tail CVaR
    rx_matches = np.where(np.abs(cands - reactive_b) <= 1e-2)[0]
    if (
        budget_cap is not None
        and budget_pressure > 0.25
        and len(rx_matches) > 0
        and admissible[rx_matches[0]]
        and cand_cvar[rx_matches[0]] <= 1e-6
    ):
        zero_risk_adm = [i for i in range(n_cand) if admissible[i] and cand_cvar[i] <= 1e-6]
        if zero_risk_adm:
            order = sorted(
                zero_risk_adm,
                key=lambda i: (round(float(cand_tp[i]), 6), round(abs(float(cands[i])), 6), i),
            )
        else:
            order = sorted(
                (i for i in range(n_cand) if admissible[i]),
                key=lambda i: (round(float(scores[i]), 9), round(abs(float(cands[i])), 6), i),
            )
    else:
        # Deterministic tie-breaking: score -> |b0| -> index
        order = sorted(
            (i for i in range(n_cand) if admissible[i]),
            key=lambda i: (round(float(scores[i]), 9), round(abs(float(cands[i])), 6), i),
        )
    best_idx = order[0]
    chosen_b = float(cands[best_idx])

    usable = cfg.e_max_wh - cfg.e_min_wh
    dis_res = float(
        min(0.45 * usable, max(0.0, battery_wh - np.quantile(min_e_seen[best_idx], 0.1)))
    )
    ch_head = float(
        min(0.45 * usable, max(0.0, np.quantile(max_e_seen[best_idx], 0.9) - battery_wh))
    )

    changed = abs(chosen_b - reactive_b) > 0.5
    if budget_flag:
        reason = "scenario_risk_budget_exhausted_min_action"
        status = "fallback"
    elif env.intersection_empty:
        reason = "scenario_risk_mandatory_ramp_conflict"
        status = "ok"
    elif changed:
        reason = f"scenario_risk_{mode}_shifted"
        status = "ok"
    else:
        reason = f"scenario_risk_{mode}_matches_reactive"
        status = "ok"

    solve_ms = (time.perf_counter() - t0) * 1000.0
    diagnostics: dict[str, Any] = {
        "scenario_mode": mode,
        "active_regime": active_regime,
        "risk_metric": risk_metric,
        "scenario_count": int(n_scen),
        "horizon_used": int(use_h),
        "candidate_count": int(n_cand),
        "chosen_idx": int(best_idx),
        "chosen_action_w": round(chosen_b, 4),
        "reactive_action_w": round(reactive_b, 4),
        "smoothing_action_w": round(smoothing_b, 4),
        "changed_from_reactive": bool(changed),
        "chosen_score": round(float(scores[best_idx]), 6),
        "chosen_cvar_w": round(float(cand_cvar[best_idx]), 4),
        "chosen_est_throughput_wh": round(float(cand_tp[best_idx]), 4),
        "chosen_pred_terminal_wh": round(float(cand_term_e[best_idx]), 4),
        "budget_remaining_wh": round(budget_cap, 4) if budget_cap is not None else None,
        "budget_pressure": round(budget_pressure, 4),
        "budget_exhausted": bool(budget_flag),
        "solve_ms": round(solve_ms, 4),
        "issue_time_utc": issue_time_utc,
        "library_id": library_id,
        "candidate_actions_w": [round(float(x), 3) for x in cands],
        "candidate_scores": [round(float(x), 5) for x in scores],
        "candidate_cvar_w": [round(float(x), 3) for x in cand_cvar],
        "candidate_throughput_wh": [round(float(x), 3) for x in cand_tp],
        "candidate_terminal_wh": [round(float(x), 3) for x in cand_term_e],
        "admissible": [bool(x) for x in admissible],
    }

    return ScenarioRiskDecision(
        requested_b_w=chosen_b,
        reason=reason,
        status=status,
        discharge_reserve_wh=round(dis_res, 4),
        charge_headroom_wh=round(ch_head, 4),
        reserve_conflict=bool(env.intersection_empty or budget_flag),
        diagnostics=diagnostics,
    )
