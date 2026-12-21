"""Unit tests for binding sign convention, plant energy accounting, and strict contracts."""

from __future__ import annotations

import math
from datetime import datetime, timezone

import pytest
from pydantic import ValidationError

from microgrid.config import PlantConfig
from microgrid.contracts import (
    ControlRequestMessage,
    ForecastMessage,
    ObservationMessage,
    SerialControlResponse,
)
from microgrid.plant import (
    PlantState,
    compute_feasible_battery_bounds,
    compute_ramp_battery_band,
    generate_scenario,
    step_plant,
)


def _default_cfg(**overrides: float) -> PlantConfig:
    return PlantConfig(**overrides)


def test_hand_check_200w_discharge_one_minute() -> None:
    """Handbook Ch. 6/7 hand check:
    N = 600 W, B = +200 W (discharge) for 1 min @ eta_discharge=0.95 ->
    delta E = -200 * (1/60) / 0.95 = -3.5087719 Wh (~3.51 Wh), G = 400 W.
    """
    cfg = _default_cfg()
    t0 = datetime(2026, 6, 1, 10, 0, 0, tzinfo=timezone.utc)
    state = PlantState(
        run_id="handcheck", step=0, time_utc=t0, battery_wh=250.0, previous_grid_w=400.0
    )

    next_state, res = step_plant(state, pv_w=100.0, load_w=700.0, requested_b_w=200.0, cfg=cfg)

    expected_drop = 200.0 * (1.0 / 60.0) / 0.95
    assert math.isclose(expected_drop, 3.5087719298, rel_tol=1e-6)
    assert math.isclose(res.net_demand_w, 600.0, abs_tol=1e-9)
    assert math.isclose(res.applied_b_w, 200.0, abs_tol=1e-9)
    assert math.isclose(res.grid_w, 400.0, abs_tol=1e-9)
    assert math.isclose(res.battery_wh_before - res.battery_wh_after, expected_drop, abs_tol=1e-9)
    assert math.isclose(next_state.battery_wh, 250.0 - expected_drop, abs_tol=1e-9)
    assert res.battery_wh_after < res.battery_wh_before, (
        "Sign inversion! Discharge must reduce stored energy."
    )
    assert abs(res.energy_balance_error_w) < 1e-9
    assert not res.clipped


def test_hand_check_three_step_trace_charge_and_discharge() -> None:
    """Three-step trace verifying charging (B < 0), idle (B = 0), and discharging (B > 0)."""
    cfg = _default_cfg()
    t0 = datetime(2026, 6, 1, 12, 0, 0, tzinfo=timezone.utc)
    s0 = PlantState(run_id="trace3", step=0, time_utc=t0, battery_wh=250.0, previous_grid_w=0.0)

    # Step 0: surplus PV (pv=400, load=100 -> N=-300 W). Charge at -250 W -> G = -300 - (-250) = -50 W (export).
    s1, r0 = step_plant(s0, pv_w=400.0, load_w=100.0, requested_b_w=-250.0, cfg=cfg)
    gain_wh = 250.0 * (1.0 / 60.0) * 0.95
    assert math.isclose(r0.applied_b_w, -250.0, abs_tol=1e-9)
    assert math.isclose(r0.grid_w, -50.0, abs_tol=1e-9)
    assert math.isclose(r0.battery_wh_after, 250.0 + gain_wh, abs_tol=1e-9)
    assert r0.battery_wh_after > r0.battery_wh_before, (
        "Sign inversion! Charge must increase stored energy."
    )

    # Step 1: exact balance (pv=200, load=200 -> N=0, B=0 -> G=0)
    s2, r1 = step_plant(s1, pv_w=200.0, load_w=200.0, requested_b_w=0.0, cfg=cfg)
    assert math.isclose(r1.grid_w, 0.0, abs_tol=1e-9)
    assert math.isclose(r1.battery_wh_after, s1.battery_wh, abs_tol=1e-9)

    # Step 2: zero PV, high load (pv=0, load=500 -> N=500, B=+300 -> G=200 import)
    _, r2 = step_plant(s2, pv_w=0.0, load_w=500.0, requested_b_w=300.0, cfg=cfg)
    loss_wh = 300.0 * (1.0 / 60.0) / 0.95
    assert math.isclose(r2.grid_w, 200.0, abs_tol=1e-9)
    assert math.isclose(r2.battery_wh_after, s2.battery_wh - loss_wh, abs_tol=1e-9)


def test_directional_efficiency_not_round_trip() -> None:
    """Charging 100 W for 1 min then discharging energy back yields 0.95*0.95 = 0.9025 round-trip."""
    cfg = _default_cfg()
    t0 = datetime(2026, 6, 1, 10, 0, 0, tzinfo=timezone.utc)
    s0 = PlantState(run_id="rt", step=0, time_utc=t0, battery_wh=250.0, previous_grid_w=0.0)
    s1, _ = step_plant(s0, pv_w=100.0, load_w=0.0, requested_b_w=-100.0, cfg=cfg)
    added_wh = s1.battery_wh - 250.0
    # Discharge power that empties added_wh exactly in 1 min
    b_dis = added_wh * 0.95 / cfg.dt_h
    s2, r1 = step_plant(s1, pv_w=0.0, load_w=100.0, requested_b_w=b_dis, cfg=cfg)
    assert math.isclose(s2.battery_wh, 250.0, abs_tol=1e-9)
    assert math.isclose(r1.applied_b_w / 100.0, 0.95 * 0.95, abs_tol=1e-9)


def test_empty_and_full_battery_clipping() -> None:
    cfg = _default_cfg()  # E_min = 75 Wh, E_max = 425 Wh
    t0 = datetime(2026, 6, 1, 10, 0, 0, tzinfo=timezone.utc)

    # At E_min, discharge must clip to 0 W
    s_empty = PlantState(run_id="emp", step=0, time_utc=t0, battery_wh=75.0, previous_grid_w=0.0)
    _, r_emp = step_plant(s_empty, pv_w=0.0, load_w=300.0, requested_b_w=300.0, cfg=cfg)
    assert r_emp.applied_b_w == 0.0
    assert r_emp.clipped
    assert r_emp.battery_wh_after == 75.0
    assert math.isclose(r_emp.grid_w, 300.0, abs_tol=1e-9)

    # Near E_min (+1 Wh), discharge clips cleanly to energy headroom
    s_near = PlantState(run_id="near", step=0, time_utc=t0, battery_wh=76.0, previous_grid_w=0.0)
    _, r_near = step_plant(s_near, pv_w=0.0, load_w=300.0, requested_b_w=400.0, cfg=cfg)
    expected_b = 1.0 * 0.95 / cfg.dt_h  # 57 W
    assert math.isclose(r_near.applied_b_w, expected_b, abs_tol=1e-9)
    assert math.isclose(r_near.battery_wh_after, 75.0, abs_tol=1e-9)
    assert r_near.clipped

    # At E_max, charge must clip to 0 W
    s_full = PlantState(run_id="full", step=0, time_utc=t0, battery_wh=425.0, previous_grid_w=0.0)
    _, r_full = step_plant(s_full, pv_w=400.0, load_w=50.0, requested_b_w=-350.0, cfg=cfg)
    assert r_full.applied_b_w == 0.0
    assert r_full.clipped
    assert r_full.battery_wh_after == 425.0
    assert math.isclose(r_full.grid_w, -350.0, abs_tol=1e-9)


def test_ramp_band_math_and_infeasible_intersection() -> None:
    # G_prev = 100, R = 100 -> desired G in [0, 200]. N = 500 -> B in [300, 500]
    b_lo, b_hi = compute_ramp_battery_band(
        net_demand_w=500.0, previous_grid_w=100.0, ramp_allowance_w=100.0
    )
    assert math.isclose(b_lo, 300.0)
    assert math.isclose(b_hi, 500.0)

    # Empty battery (no discharge possible) with huge net demand creates empty intersection
    cfg = _default_cfg()
    t0 = datetime(2026, 6, 1, 10, 0, 0, tzinfo=timezone.utc)
    s_empty = PlantState(run_id="ramp", step=0, time_utc=t0, battery_wh=75.0, previous_grid_w=0.0)
    _, r = step_plant(s_empty, pv_w=0.0, load_w=500.0, requested_b_w=400.0, cfg=cfg)
    assert r.ramp_feasible_intersection_empty
    assert math.isclose(r.ramp_exceedance_w, 400.0, abs_tol=1e-9)
    assert "ramp_violation_unavoidable" in r.flags


def test_grid_import_cap_and_curtailment() -> None:
    cfg = _default_cfg()
    t0 = datetime(2026, 6, 1, 10, 0, 0, tzinfo=timezone.utc)
    s0 = PlantState(run_id="cap", step=0, time_utc=t0, battery_wh=75.0, previous_grid_w=0.0)
    # Outage (grid import cap = 0 W) with 100 W critical + 30 W flex = 130 W load, 0 PV
    _, r = step_plant(
        s0,
        pv_w=0.0,
        load_w=100.0,
        requested_b_w=0.0,
        cfg=cfg,
        flexible_load_w=30.0,
        grid_import_limit_w=0.0,
    )
    assert math.isclose(r.grid_w, 0.0, abs_tol=1e-9)
    assert math.isclose(r.unserved_load_w, 130.0, abs_tol=1e-9)
    assert math.isclose(r.critical_interrupted_w, 100.0, abs_tol=1e-9)
    assert "critical_load_interrupted" in r.flags

    # Export cap = 50 W with surplus 300 W PV, 0 load, full battery
    s_full = PlantState(run_id="exp", step=0, time_utc=t0, battery_wh=425.0, previous_grid_w=0.0)
    _, r_exp = step_plant(
        s_full, pv_w=300.0, load_w=0.0, requested_b_w=0.0, cfg=cfg, grid_export_limit_w=50.0
    )
    assert math.isclose(r_exp.grid_w, -50.0, abs_tol=1e-9)
    assert math.isclose(r_exp.curtailment_w, 250.0, abs_tol=1e-9)
    assert "pv_curtailed_export_cap" in r_exp.flags


def test_invalid_config_and_inputs_rejected() -> None:
    with pytest.raises(ValidationError):
        PlantConfig(step_seconds=0)
    with pytest.raises(ValidationError):
        PlantConfig(eta_charge=1.1)
    with pytest.raises(ValidationError):
        PlantConfig(eta_discharge=0.0)
    with pytest.raises(ValidationError):
        PlantConfig(min_soc=0.9, max_soc=0.5)
    with pytest.raises(ValueError):
        compute_feasible_battery_bounds(float("nan"), _default_cfg())


def test_contracts_reject_unknown_nonfinite_and_bad_intervals() -> None:
    t0 = datetime(2026, 6, 1, 10, 0, 0, tzinfo=timezone.utc)
    obs = ObservationMessage(
        v=1,
        run_id="demo",
        step=42,
        time_utc=t0,
        pv_w=420.0,
        load_w=610.0,
        battery_wh=240.0,
        previous_grid_w=190.0,
    )
    assert obs.quality == "valid"

    with pytest.raises(ValidationError):
        ObservationMessage(
            v=1,
            run_id="demo",
            step=1,
            time_utc=t0,
            pv_w=-10.0,
            load_w=100.0,
            battery_wh=200.0,
            previous_grid_w=0.0,
        )
    with pytest.raises(ValidationError):
        ObservationMessage(
            v=1,
            run_id="demo",
            step=1,
            time_utc=t0,
            pv_w=float("inf"),
            load_w=100.0,
            battery_wh=200.0,
            previous_grid_w=0.0,
        )
    with pytest.raises(ValidationError):
        ControlRequestMessage(
            v=1, run_id="demo", step=1, requested_b_w=10.0, reason="ok", unknown_extra=123
        )  # type: ignore[call-arg]
    with pytest.raises(ValidationError):
        SerialControlResponse(v=1, step=1, battery_w=float("nan"), reason="bad")
    with pytest.raises(ValidationError):
        ForecastMessage(
            v=1,
            run_id="demo",
            step=1,
            issue_step=1,
            issue_time_utc=t0,
            horizon_steps=2,
            target="pv_w",
            point_w=[100.0, 200.0],
            lower_w=[120.0, 150.0],  # lower > point!
            upper_w=[150.0, 250.0],
            model_version="v1",
        )


def test_scenario_generation_reproducible() -> None:
    df1, m1 = generate_scenario("cloud_ramp", seed=102)
    df2, m2 = generate_scenario("cloud_ramp", seed=102)
    assert df1.equals(df2)
    assert m1 == m2
    assert m1["is_synthetic"] is True
    assert (df1["pv_w"] >= 0).all()
    assert (df1["load_w"] >= 0).all()
    assert "genuine_cloud_drop" in set(df1["true_event_label"])
