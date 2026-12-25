"""Smart-grid dispatch controllers (separated cleanly from plant simulator)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np
from scipy.optimize import minimize

from microgrid.config import ControlConfig, PlantConfig
from microgrid.control.scenario_risk import (
    decide_scenario_risk_detailed,
    permute_error_blocks,
)
from microgrid.plant.simulator import compute_feasibility_envelope, compute_feasible_battery_bounds


@dataclass(frozen=True)
class ControllerDecision:
    requested_b_w: float
    reason: str
    status: str
    discharge_reserve_wh: float = 0.0
    charge_headroom_wh: float = 0.0
    reserve_conflict: bool = False


def _closest_in_interval(target: float, lo: float, hi: float) -> float:
    return min(hi, max(lo, target))


def decide_no_battery() -> ControllerDecision:
    return ControllerDecision(requested_b_w=0.0, reason="no_battery_baseline", status="ok")


def decide_reactive_ramp(
    *,
    battery_wh: float,
    net_demand_w: float,
    previous_grid_w: float,
    cfg: PlantConfig,
    reason_prefix: str = "reactive_ramp",
) -> ControllerDecision:
    """Ramp-limited reactive policy using current net demand and feasible battery envelope."""
    env = compute_feasibility_envelope(battery_wh, net_demand_w, previous_grid_w, cfg)
    target_b = _closest_in_interval(0.0, env.ramp_band_min_b_w, env.ramp_band_max_b_w)
    if env.intersection_empty:
        if env.feasible_max_b_w < env.ramp_band_min_b_w:
            b = env.feasible_max_b_w
            reason = f"{reason_prefix}_saturated_discharge_unavoidable_ramp"
        else:
            b = env.feasible_min_b_w
            reason = f"{reason_prefix}_saturated_charge_unavoidable_ramp"
        return ControllerDecision(requested_b_w=float(b), reason=reason, status="ok")

    b = _closest_in_interval(target_b, env.intersection_min_b_w, env.intersection_max_b_w)
    reason = f"{reason_prefix}_hold_zero" if abs(b) < 1e-6 else f"{reason_prefix}_ramp_limit"
    return ControllerDecision(requested_b_w=float(b), reason=reason, status="ok")


def decide_fixed_reserve(
    *,
    battery_wh: float,
    net_demand_w: float,
    previous_grid_w: float,
    cfg: PlantConfig,
    discharge_reserve_wh: float,
    charge_headroom_wh: float,
) -> ControllerDecision:
    """Ramp-limited controller preserving fixed validation-tuned discharge/charge SOC margins."""
    env = compute_feasibility_envelope(battery_wh, net_demand_w, previous_grid_w, cfg)
    dt_h = cfg.dt_h
    res_low = cfg.e_min_wh + discharge_reserve_wh
    res_high = cfg.e_max_wh - charge_headroom_wh

    if env.intersection_empty:
        b_mand = (
            env.feasible_max_b_w
            if env.feasible_max_b_w < env.ramp_band_min_b_w
            else env.feasible_min_b_w
        )
        return ControllerDecision(
            requested_b_w=float(b_mand),
            reason="fixed_reserve_mandatory_ramp_conflict",
            status="ok",
            discharge_reserve_wh=discharge_reserve_wh,
            charge_headroom_wh=charge_headroom_wh,
            reserve_conflict=True,
        )

    b_zero_ramp = _closest_in_interval(0.0, env.intersection_min_b_w, env.intersection_max_b_w)
    target_b = 0.0
    conflict = False
    if battery_wh < res_low:
        needed_charge_w = (res_low - battery_wh) / (cfg.eta_charge * dt_h)
        target_b = -min(cfg.max_charge_w * 0.5, needed_charge_w)
    elif battery_wh > res_high:
        needed_dis_w = (battery_wh - res_high) * cfg.eta_discharge / dt_h
        target_b = min(cfg.max_discharge_w * 0.5, needed_dis_w)

    b = _closest_in_interval(target_b, env.intersection_min_b_w, env.intersection_max_b_w)
    e_pred = (
        battery_wh - max(b, 0.0) * dt_h / cfg.eta_discharge + max(-b, 0.0) * dt_h * cfg.eta_charge
    )
    if (e_pred < res_low - 1e-6 and b > 0) or (e_pred > res_high + 1e-6 and b < 0):
        conflict = True
        reason = "fixed_reserve_conflict_ramp_priority"
    elif abs(b - b_zero_ramp) > 1e-6:
        reason = "fixed_reserve_restore_margin"
    else:
        reason = "fixed_reserve_ramp_limit" if abs(b) > 1e-6 else "fixed_reserve_hold"

    return ControllerDecision(
        requested_b_w=float(b),
        reason=reason,
        status="ok",
        discharge_reserve_wh=discharge_reserve_wh,
        charge_headroom_wh=charge_headroom_wh,
        reserve_conflict=conflict,
    )


def decide_forecast_aware(
    *,
    battery_wh: float,
    net_demand_now_w: float,
    previous_grid_w: float,
    net_forecast_w: list[float],
    cfg: PlantConfig,
    ctrl_cfg: ControlConfig,
    uncertainty_half_width_w: list[float] | None = None,
) -> ControllerDecision:
    """15-step rolling-horizon box-constrained optimization (MPC-style) using SciPy L-BFGS-B.

    Applies soft quadratic penalties on reserve/energy bounds inside the objective; the plant
    independently enforces hard physical power, SOC, and energy limits.
    """
    fa = ctrl_cfg.get_forecast_aware()
    dt_h = cfg.dt_h
    ramp_allow = cfg.ramp_allowance_w_per_step
    target_e = cfg.capacity_wh * fa.target_soc

    seq_net = [float(net_demand_now_w)] + [float(x) for x in net_forecast_w]
    h = len(seq_net)
    w_ramp = fa.weight_ramp_exceedance
    w_cyc = fa.weight_battery_throughput
    w_soc = fa.weight_soc_deviation

    unc_margin_wh = 0.0
    if fa.use_uncertainty_margin and uncertainty_half_width_w:
        unc_margin_wh = min(
            0.22 * (cfg.e_max_wh - cfg.e_min_wh),
            float(np.mean(uncertainty_half_width_w)) * dt_h * 2.5,
        )

    x0 = np.zeros(h, dtype=float)
    e_sim = battery_wh
    g_prev = previous_grid_w
    for k in range(h):
        env_k = compute_feasibility_envelope(e_sim, seq_net[k], g_prev, cfg)
        if env_k.intersection_empty:
            bk = (
                env_k.feasible_max_b_w
                if env_k.feasible_max_b_w < env_k.ramp_band_min_b_w
                else env_k.feasible_min_b_w
            )
        else:
            bk = _closest_in_interval(0.0, env_k.intersection_min_b_w, env_k.intersection_max_b_w)
        x0[k] = bk
        e_sim = max(
            cfg.e_min_wh,
            min(
                cfg.e_max_wh,
                e_sim
                - max(bk, 0.0) * dt_h / cfg.eta_discharge
                + max(-bk, 0.0) * dt_h * cfg.eta_charge,
            ),
        )
        g_prev = seq_net[k] - bk

    def _objective(b_vec: np.ndarray) -> float:
        e = battery_wh
        gp = previous_grid_w
        cost = 0.0
        for k in range(h):
            bk = float(b_vec[k])
            gk = seq_net[k] - bk
            ramp_exc = max(0.0, abs(gk - gp) - ramp_allow)
            e = e - max(bk, 0.0) * dt_h / cfg.eta_discharge + max(-bk, 0.0) * dt_h * cfg.eta_charge
            bound_pen = 0.0
            if e < cfg.e_min_wh + unc_margin_wh:
                bound_pen += (cfg.e_min_wh + unc_margin_wh - e) ** 2
            if e > cfg.e_max_wh - unc_margin_wh:
                bound_pen += (e - (cfg.e_max_wh - unc_margin_wh)) ** 2
            cost += (
                w_ramp * (ramp_exc**2)
                + w_cyc * (bk**2) * dt_h
                + w_soc * ((e - target_e) ** 2)
                + 20.0 * bound_pen
            )
            gp = gk
        return cost

    bounds = [(-cfg.max_charge_w, cfg.max_discharge_w) for _ in range(h)]
    res = minimize(
        _objective,
        x0,
        method="L-BFGS-B",
        bounds=bounds,
        options={"maxiter": 35, "ftol": 1e-4},
    )
    b0_opt = float(res.x[0]) if res.success or np.all(np.isfinite(res.x)) else float(x0[0])

    max_ch, max_dis = compute_feasible_battery_bounds(battery_wh, cfg)
    b0 = _closest_in_interval(b0_opt, -max_ch, max_dis)

    env0 = compute_feasibility_envelope(battery_wh, net_demand_now_w, previous_grid_w, cfg)
    reason = (
        "forecast_mpc_uncertainty_aware"
        if fa.use_uncertainty_margin and unc_margin_wh > 0.0
        else "forecast_mpc_point"
    )
    if env0.intersection_empty:
        reason += "_unavoidable_ramp"

    return ControllerDecision(
        requested_b_w=b0,
        reason=reason,
        status="ok",
        discharge_reserve_wh=round(unc_margin_wh, 4),
        charge_headroom_wh=round(unc_margin_wh, 4),
    )


def estimate_adaptive_reserves(
    *,
    battery_wh: float,
    net_forecast_w: list[float],
    previous_grid_w: float,
    error_blocks: np.ndarray | None,
    cfg: PlantConfig,
    percentile: float = 0.90,
    mode: str = "ordered",
    rng: np.random.Generator | None = None,
) -> tuple[float, float]:
    """Replay calibration forecast-error blocks against forecast to estimate directional reserves.

    Handbook Ch. 7:
      Build a library of consecutive forecast-error blocks from calibration data.
      Add each block to the current forecast to form plausible net-load trajectories.
      Replay a ramp limiter and accumulate battery energy changes.
      Estimate separate discharge reserve and charging headroom from the largest
      cumulative depletion and gain in each trajectory at the selected percentile.
    """
    h = len(net_forecast_w)
    if error_blocks is None or len(error_blocks) == 0 or h == 0:
        return 0.0, 0.0

    blocks = np.asarray(error_blocks, dtype=float)
    if blocks.ndim != 2:
        return 0.0, 0.0
    use_h = min(h, blocks.shape[1])
    base = np.asarray(net_forecast_w[:use_h], dtype=float)
    blk = blocks[:, :use_h]

    if mode == "zero_error":
        return 0.0, 0.0

    if mode == "permuted":
        blk = permute_error_blocks(blk, seed=42)
    elif mode == "iid":
        gen = rng or np.random.default_rng(42)
        n_blk = len(blk)
        reordered = np.empty_like(blk)
        for col in range(use_h):
            reordered[:, col] = blk[gen.integers(0, n_blk, size=n_blk), col]
        blk = reordered

    dt_h = cfg.dt_h
    ramp_allow = cfg.ramp_allowance_w_per_step
    trajs = base[None, :] + blk

    n_b = trajs.shape[0]
    cum_e_delta = np.zeros(n_b, dtype=float)
    max_depletion = np.zeros(n_b, dtype=float)
    max_gain = np.zeros(n_b, dtype=float)
    g_prev = np.full(n_b, previous_grid_w, dtype=float)

    for k in range(use_h):
        net_k = trajs[:, k]
        b_lo = net_k - (g_prev + ramp_allow)
        b_hi = net_k - (g_prev - ramp_allow)
        bk = np.clip(0.0, b_lo, b_hi)
        bk = np.clip(bk, -cfg.max_charge_w, cfg.max_discharge_w)
        g_prev = net_k - bk
        d_e = (
            -np.maximum(bk, 0.0) * dt_h / cfg.eta_discharge
            + np.maximum(-bk, 0.0) * dt_h * cfg.eta_charge
        )
        cum_e_delta += d_e
        max_depletion = np.maximum(max_depletion, -cum_e_delta)
        max_gain = np.maximum(max_gain, cum_e_delta)

    usable = cfg.e_max_wh - cfg.e_min_wh
    dis_res = float(min(0.45 * usable, np.quantile(max_depletion, percentile)))
    ch_head = float(min(0.45 * usable, np.quantile(max_gain, percentile)))
    return max(0.0, dis_res), max(0.0, ch_head)


def decide_adaptive_reserve(
    *,
    battery_wh: float,
    net_demand_now_w: float,
    previous_grid_w: float,
    net_forecast_w: list[float] | None,
    error_blocks: np.ndarray | None,
    cfg: PlantConfig,
    ctrl_cfg: ControlConfig,
    forecast_stale: bool = False,
    error_block_mode_override: str | None = None,
    enable_reserve_check_override: bool | None = None,
    reserve_percentile_override: float | None = None,
    remaining_budget_wh: float | None = None,
    initial_budget_wh: float | None = None,
    terminal_target_wh: float | None = None,
    rng: np.random.Generator | None = None,
) -> ControllerDecision:
    """Adaptive-reserve controller with ordered calibration error-block replay and optional smoothing."""
    ar = ctrl_cfg.get_adaptive_reserve()
    if forecast_stale or not net_forecast_w:
        dec = decide_reactive_ramp(
            battery_wh=battery_wh,
            net_demand_w=net_demand_now_w,
            previous_grid_w=previous_grid_w,
            cfg=cfg,
            reason_prefix="adaptive_stale_fallback",
        )
        return ControllerDecision(
            requested_b_w=dec.requested_b_w,
            reason=dec.reason,
            status="fallback",
        )

    pct = (
        ar.reserve_percentile
        if reserve_percentile_override is None
        else reserve_percentile_override
    )
    blk_mode = (
        ar.error_block_mode if error_block_mode_override is None else error_block_mode_override
    )
    check_res = (
        ar.enable_reserve_check
        if enable_reserve_check_override is None
        else enable_reserve_check_override
    )

    dis_res, ch_head = estimate_adaptive_reserves(
        battery_wh=battery_wh,
        net_forecast_w=net_forecast_w,
        previous_grid_w=previous_grid_w,
        error_blocks=error_blocks,
        cfg=cfg,
        percentile=pct,
        mode=blk_mode,
        rng=rng,
    )

    dt_h = cfg.dt_h
    env = compute_feasibility_envelope(battery_wh, net_demand_now_w, previous_grid_w, cfg)

    if env.intersection_empty:
        b_mand = (
            env.feasible_max_b_w
            if env.feasible_max_b_w < env.ramp_band_min_b_w
            else env.feasible_min_b_w
        )
        return ControllerDecision(
            requested_b_w=float(b_mand),
            reason="adaptive_mandatory_feasible_ramp_conflict",
            status="ok",
            discharge_reserve_wh=round(dis_res, 4),
            charge_headroom_wh=round(ch_head, 4),
            reserve_conflict=True,
        )

    b_mand = _closest_in_interval(0.0, env.intersection_min_b_w, env.intersection_max_b_w)
    f_lead = float(np.mean(net_forecast_w[: min(5, len(net_forecast_w))]))
    target_grid = (1.0 - ar.smoothing_strength) * previous_grid_w + ar.smoothing_strength * f_lead
    b_smooth = _closest_in_interval(
        net_demand_now_w - target_grid,
        env.intersection_min_b_w,
        env.intersection_max_b_w,
    )

    res_low = cfg.e_min_wh + dis_res
    res_high = cfg.e_max_wh - ch_head
    e_after_smooth = (
        battery_wh
        - max(b_smooth, 0.0) * dt_h / cfg.eta_discharge
        + max(-b_smooth, 0.0) * dt_h * cfg.eta_charge
    )
    e_after_mand = (
        battery_wh
        - max(b_mand, 0.0) * dt_h / cfg.eta_discharge
        + max(-b_mand, 0.0) * dt_h * cfg.eta_charge
    )

    conflict = False
    if check_res:
        crosses_low = e_after_smooth < res_low - 1e-6 and b_smooth > b_mand
        crosses_high = e_after_smooth > res_high + 1e-6 and b_smooth < b_mand
        if crosses_low or crosses_high:
            b = b_mand
            conflict = True
            reason = "adaptive_smoothing_blocked_by_reserve"
        else:
            b = b_smooth
            reason = (
                "adaptive_smooth_within_reserve"
                if abs(b - b_mand) > 1e-6
                else "adaptive_ramp_within_reserve"
            )
        if (e_after_mand < res_low - 1e-6 and b_mand > 0) or (
            e_after_mand > res_high + 1e-6 and b_mand < 0
        ):
            conflict = True
            reason = "adaptive_mandatory_consumed_reserve"
    else:
        b = b_smooth
        reason = "adaptive_reserve_check_disabled"

    return ControllerDecision(
        requested_b_w=float(b),
        reason=reason,
        status="ok",
        discharge_reserve_wh=round(dis_res, 4),
        charge_headroom_wh=round(ch_head, 4),
        reserve_conflict=conflict,
    )


def decide_forecast_smoothing(
    *,
    battery_wh: float,
    net_demand_now_w: float,
    previous_grid_w: float,
    net_forecast_w: list[float] | None,
    cfg: PlantConfig,
    ctrl_cfg: ControlConfig,
    forecast_stale: bool = False,
) -> ControllerDecision:
    """Forecast-guided grid smoothing baseline with reserve gate disabled."""
    fs = ctrl_cfg.get_forecast_smoothing()
    if forecast_stale or not net_forecast_w:
        dec = decide_reactive_ramp(
            battery_wh=battery_wh,
            net_demand_w=net_demand_now_w,
            previous_grid_w=previous_grid_w,
            cfg=cfg,
            reason_prefix="forecast_smoothing_stale_fallback",
        )
        return ControllerDecision(dec.requested_b_w, dec.reason, "fallback")

    env = compute_feasibility_envelope(battery_wh, net_demand_now_w, previous_grid_w, cfg)
    if env.intersection_empty:
        b_mand = (
            env.feasible_max_b_w
            if env.feasible_max_b_w < env.ramp_band_min_b_w
            else env.feasible_min_b_w
        )
        return ControllerDecision(
            requested_b_w=float(b_mand),
            reason="forecast_smoothing_mandatory_ramp_conflict",
            status="ok",
            reserve_conflict=True,
        )

    f_lead = float(np.mean(net_forecast_w[: min(5, len(net_forecast_w))]))
    target_grid = (1.0 - fs.smoothing_strength) * previous_grid_w + fs.smoothing_strength * f_lead
    b_smooth = _closest_in_interval(
        net_demand_now_w - target_grid,
        env.intersection_min_b_w,
        env.intersection_max_b_w,
    )
    return ControllerDecision(
        requested_b_w=float(b_smooth),
        reason="forecast_smoothing_no_reserve_gate",
        status="ok",
    )


def build_synthetic_error_blocks(
    horizon_steps: int = 15, n_blocks: int = 200, seed: int = 42
) -> np.ndarray:
    """Deterministic placeholder error blocks ONLY for synthetic/unit-test runs without trained model."""
    rng = np.random.default_rng(seed)
    blocks = np.zeros((n_blocks, horizon_steps), dtype=float)
    for i in range(n_blocks):
        err = 0.0
        for k in range(horizon_steps):
            err = 0.85 * err + rng.normal(0.0, 14.0)
            blocks[i, k] = err
    return blocks


def compute_decision(
    controller_name: str,
    *,
    battery_wh: float,
    net_demand_now_w: float,
    previous_grid_w: float,
    cfg: PlantConfig,
    ctrl_cfg: ControlConfig,
    net_forecast_w: list[float] | None = None,
    uncertainty_half_width_w: list[float] | None = None,
    error_blocks: np.ndarray | None = None,
    regime_blocks: dict[str, np.ndarray] | None = None,
    pv_now_w: float | None = None,
    forecast_stale: bool = False,
    error_block_mode_override: str | None = None,
    enable_reserve_check_override: bool | None = None,
    reserve_percentile_override: float | None = None,
    remaining_budget_wh: float | None = None,
    initial_budget_wh: float | None = None,
    terminal_target_wh: float | None = None,
    rng: np.random.Generator | None = None,
) -> ControllerDecision:
    if controller_name == "no_battery":
        return decide_no_battery()
    if controller_name == "reactive_ramp":
        return decide_reactive_ramp(
            battery_wh=battery_wh,
            net_demand_w=net_demand_now_w,
            previous_grid_w=previous_grid_w,
            cfg=cfg,
        )
    if controller_name == "fixed_reserve":
        fr = ctrl_cfg.get_fixed_reserve()
        return decide_fixed_reserve(
            battery_wh=battery_wh,
            net_demand_w=net_demand_now_w,
            previous_grid_w=previous_grid_w,
            cfg=cfg,
            discharge_reserve_wh=fr.discharge_reserve_wh,
            charge_headroom_wh=fr.charge_headroom_wh,
        )
    if controller_name == "forecast_aware":
        if forecast_stale or not net_forecast_w:
            dec = decide_reactive_ramp(
                battery_wh=battery_wh,
                net_demand_w=net_demand_now_w,
                previous_grid_w=previous_grid_w,
                cfg=cfg,
                reason_prefix="forecast_aware_stale_fallback",
            )
            return ControllerDecision(dec.requested_b_w, dec.reason, "fallback")
        return decide_forecast_aware(
            battery_wh=battery_wh,
            net_demand_now_w=net_demand_now_w,
            previous_grid_w=previous_grid_w,
            net_forecast_w=net_forecast_w,
            cfg=cfg,
            ctrl_cfg=ctrl_cfg,
            uncertainty_half_width_w=uncertainty_half_width_w,
        )
    if controller_name == "adaptive_reserve":
        return decide_adaptive_reserve(
            battery_wh=battery_wh,
            net_demand_now_w=net_demand_now_w,
            previous_grid_w=previous_grid_w,
            net_forecast_w=net_forecast_w,
            error_blocks=error_blocks,
            cfg=cfg,
            ctrl_cfg=ctrl_cfg,
            forecast_stale=forecast_stale,
            error_block_mode_override=error_block_mode_override,
            enable_reserve_check_override=enable_reserve_check_override,
            reserve_percentile_override=reserve_percentile_override,
            rng=rng,
        )
    if controller_name == "forecast_smoothing":
        return decide_forecast_smoothing(
            battery_wh=battery_wh,
            net_demand_now_w=net_demand_now_w,
            previous_grid_w=previous_grid_w,
            net_forecast_w=net_forecast_w,
            cfg=cfg,
            ctrl_cfg=ctrl_cfg,
            forecast_stale=forecast_stale,
        )
    if controller_name == "scenario_risk":
        sr_params = ctrl_cfg.get_scenario_risk()
        mode_ovr = error_block_mode_override or sr_params.scenario_mode
        detailed = decide_scenario_risk_detailed(
            battery_wh=battery_wh,
            net_demand_now_w=net_demand_now_w,
            previous_grid_w=previous_grid_w,
            net_forecast_w=net_forecast_w,
            error_blocks=error_blocks,
            cfg=cfg,
            params=sr_params,
            forecast_stale=forecast_stale,
            scenario_mode_override=mode_ovr,  # type: ignore[arg-type]
            regime_blocks=regime_blocks,
            pv_now_w=pv_now_w,
            remaining_budget_wh=remaining_budget_wh,
            initial_budget_wh=initial_budget_wh,
            terminal_target_wh=terminal_target_wh,
            smoothing_strength=ctrl_cfg.get_adaptive_reserve().smoothing_strength,
        )
        return ControllerDecision(
            requested_b_w=detailed.requested_b_w,
            reason=detailed.reason,
            status=detailed.status,
            discharge_reserve_wh=detailed.discharge_reserve_wh,
            charge_headroom_wh=detailed.charge_headroom_wh,
            reserve_conflict=detailed.reserve_conflict,
        )
    raise ValueError(f"Unknown controller: {controller_name}")


def controller_metadata() -> dict[str, Any]:
    return {
        "no_battery": "Zero battery dispatch baseline (untreated grid exchange).",
        "reactive_ramp": "Immediate net-demand ramp-limited controller.",
        "fixed_reserve": "Ramp-limited controller with fixed SOC reserve margins.",
        "forecast_aware": "15-step rolling-horizon constrained optimizer (L-BFGS-B).",
        "forecast_smoothing": "Forecast-guided smoothing baseline (reserve gate disabled).",
        "adaptive_reserve": "Ordered calibration forecast-error block replay reserve policy.",
        "scenario_risk": "Receding-horizon CVaR candidate-rollout controller over causal error trajectories.",
    }
