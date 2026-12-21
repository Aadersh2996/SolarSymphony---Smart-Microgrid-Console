"""Deterministic single-building solar microgrid plant simulator.

Binding sign convention (Handbook Ch. 6, 17, 21):
    N_t = load_w_t - pv_w_t
    B_t > 0 => battery discharging into the system
    B_t < 0 => battery charging from the system
    G_t = N_t - B_t  (> 0 grid import, < 0 grid export)
    E_{t+1} = E_t - max(B_t, 0)*dt_h/eta_discharge + max(-B_t, 0)*dt_h*eta_charge
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime

from microgrid.config import PlantConfig
from microgrid.contracts import PlantStepResult


@dataclass(frozen=True)
class PlantState:
    """Immutable plant state passed into step_plant."""

    run_id: str
    step: int
    time_utc: datetime
    battery_wh: float
    previous_grid_w: float


@dataclass(frozen=True)
class FeasibilityEnvelope:
    """Battery-feasible interval and grid-ramp interval in signed battery power B_t (W)."""

    max_charge_magnitude_w: float
    max_discharge_w: float
    feasible_min_b_w: float  # -max_charge_magnitude_w
    feasible_max_b_w: float  # +max_discharge_w
    ramp_band_min_b_w: float
    ramp_band_max_b_w: float
    intersection_min_b_w: float | None
    intersection_max_b_w: float | None
    intersection_empty: bool


def compute_feasible_battery_bounds(
    battery_wh: float,
    cfg: PlantConfig,
) -> tuple[float, float]:
    """Return (max_charge_magnitude_feasible_w, max_discharge_feasible_w).

    Both return values are non-negative magnitudes (W).
    Signed feasible battery interval is [-max_charge_magnitude, +max_discharge].
    """
    if not math.isfinite(battery_wh):
        raise ValueError(f"battery_wh must be finite, got {battery_wh}")
    if cfg.dt_h <= 0.0:
        raise ValueError(f"dt_h must be positive, got {cfg.dt_h}")
    if not (0.0 < cfg.eta_charge <= 1.0 and 0.0 < cfg.eta_discharge <= 1.0):
        raise ValueError("Efficiencies must lie in (0, 1].")

    e_min = cfg.e_min_wh
    e_max = cfg.e_max_wh

    max_dis = min(
        cfg.max_discharge_w,
        max(0.0, battery_wh - e_min) * cfg.eta_discharge / cfg.dt_h,
    )
    max_ch = min(
        cfg.max_charge_w,
        max(0.0, e_max - battery_wh) / (cfg.eta_charge * cfg.dt_h),
    )
    return float(max_ch), float(max_dis)


def compute_ramp_battery_band(
    net_demand_w: float,
    previous_grid_w: float,
    ramp_allowance_w: float,
) -> tuple[float, float]:
    """Return desired battery interval [B_min, B_max] keeping G_t in [G_prev - R, G_prev + R].

    Since G_t = N_t - B_t:
        G_prev - R <= N_t - B_t <= G_prev + R
        <=> N_t - (G_prev + R) <= B_t <= N_t - (G_prev - R)
    """
    b_low = net_demand_w - (previous_grid_w + ramp_allowance_w)
    b_high = net_demand_w - (previous_grid_w - ramp_allowance_w)
    return float(b_low), float(b_high)


def compute_feasibility_envelope(
    battery_wh: float,
    net_demand_w: float,
    previous_grid_w: float,
    cfg: PlantConfig,
) -> FeasibilityEnvelope:
    """Intersect battery-feasible interval with desired grid-ramp band."""
    max_ch, max_dis = compute_feasible_battery_bounds(battery_wh, cfg)
    f_min, f_max = -max_ch, max_dis
    r_min, r_max = compute_ramp_battery_band(
        net_demand_w, previous_grid_w, cfg.ramp_allowance_w_per_step
    )
    i_min = max(f_min, r_min)
    i_max = min(f_max, r_max)
    if i_min <= i_max + 1e-12:
        return FeasibilityEnvelope(
            max_charge_magnitude_w=max_ch,
            max_discharge_w=max_dis,
            feasible_min_b_w=f_min,
            feasible_max_b_w=f_max,
            ramp_band_min_b_w=r_min,
            ramp_band_max_b_w=r_max,
            intersection_min_b_w=min(i_min, i_max),
            intersection_max_b_w=max(i_min, i_max),
            intersection_empty=False,
        )
    return FeasibilityEnvelope(
        max_charge_magnitude_w=max_ch,
        max_discharge_w=max_dis,
        feasible_min_b_w=f_min,
        feasible_max_b_w=f_max,
        ramp_band_min_b_w=r_min,
        ramp_band_max_b_w=r_max,
        intersection_min_b_w=None,
        intersection_max_b_w=None,
        intersection_empty=True,
    )


def _clamp(val: float, lo: float, hi: float) -> float:
    return min(hi, max(lo, val))


def step_plant(
    state: PlantState,
    pv_w: float,
    load_w: float,
    requested_b_w: float,
    cfg: PlantConfig,
    *,
    flexible_load_w: float = 0.0,
    grid_import_limit_w: float | None = None,
    grid_export_limit_w: float | None = None,
    extra_flags: list[str] | None = None,
) -> tuple[PlantState, PlantStepResult]:
    """Advance the deterministic microgrid plant by one discrete time step.

    The plant independently enforces battery energy bounds, charge/discharge power limits,
    and optional grid import/export limits. Requested vs applied battery power are logged
    separately. Curtailment and unserved demand are explicit when grid caps apply.
    """
    if not (math.isfinite(pv_w) and math.isfinite(load_w) and math.isfinite(requested_b_w)):
        raise ValueError(
            f"Non-finite plant input: pv_w={pv_w}, load_w={load_w}, requested_b_w={requested_b_w}"
        )
    if not (math.isfinite(flexible_load_w) and flexible_load_w >= 0.0):
        raise ValueError(f"flexible_load_w must be finite and >= 0, got {flexible_load_w}")
    if pv_w < 0.0:
        raise ValueError(f"pv_w must be non-negative after validation, got {pv_w}")
    if load_w < 0.0:
        raise ValueError(f"load_w must be non-negative after validation, got {load_w}")

    tol = cfg.energy_tolerance_wh
    e_min = cfg.e_min_wh
    e_max = cfg.e_max_wh
    if state.battery_wh < e_min - tol or state.battery_wh > e_max + tol:
        raise ValueError(
            f"Initial battery_wh ({state.battery_wh:.6f}) outside configured bounds "
            f"[{e_min:.6f}, {e_max:.6f}] (tol={tol})."
        )
    battery_before = _clamp(state.battery_wh, e_min, e_max)

    critical_load_w = max(0.0, load_w)
    total_load_w = critical_load_w + flexible_load_w
    net_demand_w = total_load_w - pv_w

    env = compute_feasibility_envelope(battery_before, net_demand_w, state.previous_grid_w, cfg)
    applied_b_w = _clamp(requested_b_w, env.feasible_min_b_w, env.feasible_max_b_w)
    flags: list[str] = list(extra_flags) if extra_flags else []
    clipped = abs(applied_b_w - requested_b_w) > 1e-9
    if clipped:
        flags.append("battery_clipped")

    # Apply directional battery energy update (B > 0 discharge, B < 0 charge)
    dt_h = cfg.dt_h
    e_after = (
        battery_before
        - max(applied_b_w, 0.0) * dt_h / cfg.eta_discharge
        + max(-applied_b_w, 0.0) * dt_h * cfg.eta_charge
    )
    if e_after < e_min - tol or e_after > e_max + tol:
        raise RuntimeError(
            f"Energy bound invariant violated: E_after={e_after:.8f} not in [{e_min:.8f}, {e_max:.8f}]"
        )
    e_after = _clamp(e_after, e_min, e_max)

    # Power balance at point of connection (G > 0 import, G < 0 export)
    raw_grid_w = net_demand_w - applied_b_w
    imp_cap = cfg.grid_import_limit_w if grid_import_limit_w is None else grid_import_limit_w
    exp_cap = cfg.grid_export_limit_w if grid_export_limit_w is None else grid_export_limit_w

    unserved_load_w = 0.0
    critical_interrupted_w = 0.0
    curtailment_w = 0.0
    grid_w = raw_grid_w

    if imp_cap is not None and grid_w > imp_cap + 1e-9:
        shortfall_w = grid_w - imp_cap
        grid_w = imp_cap
        unserved_load_w = shortfall_w
        # Shed flexible load before critical load if interruption is forced by a hard grid limit
        flex_shed = min(flexible_load_w, shortfall_w)
        critical_interrupted_w = max(0.0, shortfall_w - flex_shed)
        flags.append("grid_import_capped_unserved")
        if critical_interrupted_w > 1e-9:
            flags.append("critical_load_interrupted")

    if exp_cap is not None and grid_w < -exp_cap - 1e-9:
        excess_w = -grid_w - exp_cap
        grid_w = -exp_cap
        curtailment_w = min(pv_w, excess_w)
        flags.append("pv_curtailed_export_cap")

    pv_used_w = max(0.0, pv_w - curtailment_w)
    served_load_w = total_load_w - unserved_load_w

    # Conservation check: served_load_w - pv_used_w - applied_b_w - grid_w == 0
    balance_error_w = served_load_w - pv_used_w - applied_b_w - grid_w
    if abs(balance_error_w) > 1e-6:
        raise RuntimeError(f"Power balance conservation error: {balance_error_w:.8f} W")

    grid_ramp_w = grid_w - state.previous_grid_w
    ramp_allow = cfg.ramp_allowance_w_per_step
    ramp_exceedance_w = max(0.0, abs(grid_ramp_w) - ramp_allow)
    if ramp_exceedance_w > 1e-9:
        flags.append("ramp_violation_unavoidable" if env.intersection_empty else "ramp_exceedance")

    result = PlantStepResult(
        v=1,
        run_id=state.run_id,
        step=state.step,
        time_utc=state.time_utc,
        pv_w=float(pv_w),
        pv_used_w=float(pv_used_w),
        curtailment_w=float(curtailment_w),
        load_w=float(total_load_w),
        critical_load_w=float(critical_load_w),
        flexible_load_w=float(flexible_load_w),
        unserved_load_w=float(unserved_load_w),
        critical_interrupted_w=float(critical_interrupted_w),
        net_demand_w=float(net_demand_w),
        battery_wh_before=float(battery_before),
        battery_wh_after=float(e_after),
        soc_before=float(battery_before / cfg.capacity_wh),
        soc_after=float(e_after / cfg.capacity_wh),
        requested_b_w=float(requested_b_w),
        applied_b_w=float(applied_b_w),
        grid_w=float(grid_w),
        previous_grid_w=float(state.previous_grid_w),
        grid_ramp_w=float(grid_ramp_w),
        ramp_exceedance_w=float(ramp_exceedance_w),
        ramp_feasible_intersection_empty=env.intersection_empty,
        clipped=clipped,
        feasible_min_b_w=env.feasible_min_b_w,
        feasible_max_b_w=env.feasible_max_b_w,
        ramp_band_min_b_w=env.ramp_band_min_b_w,
        ramp_band_max_b_w=env.ramp_band_max_b_w,
        energy_balance_error_w=float(balance_error_w),
        flags=flags,
    )

    next_state = PlantState(
        run_id=state.run_id,
        step=state.step + 1,
        time_utc=state.time_utc,  # Caller advances timestamp by step_seconds
        battery_wh=float(e_after),
        previous_grid_w=float(grid_w),
    )
    return next_state, result
