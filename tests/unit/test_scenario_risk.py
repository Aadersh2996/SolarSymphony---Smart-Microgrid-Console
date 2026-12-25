from __future__ import annotations

from datetime import datetime, timezone

import numpy as np
import pytest

from microgrid.config import PlantConfig, ScenarioRiskParams, load_control_config, load_plant_config
from microgrid.contracts import RunCreateRequest
from microgrid.control import (
    compute_decision,
    decide_adaptive_reserve,
    decide_forecast_smoothing,
)
from microgrid.control.scenario_risk import (
    classify_causal_regime,
    compute_exact_cvar,
    decide_scenario_risk_detailed,
    permute_error_blocks,
    select_error_scenarios,
)
from microgrid.metrics import day_block_bootstrap_ci, empirical_cvar
from microgrid.plant.simulator import PlantState, step_plant


def test_exact_cvar_matches_hand_calculation() -> None:
    losses = np.array([0.0, 10.0, 20.0, 30.0, 100.0])
    # alpha=0.80 -> top 20% tail = 100.0
    assert compute_exact_cvar(losses, alpha=0.80) == pytest.approx(100.0, abs=1e-6)
    assert empirical_cvar(losses, alpha=0.80) == pytest.approx(100.0, abs=1e-6)
    # alpha=0.60 -> top 40% tail = (30 + 100)/2 = 65.0
    assert compute_exact_cvar(losses, alpha=0.60) == pytest.approx(65.0, abs=1e-6)


def test_column_permutation_preserves_exact_horizon_marginals() -> None:
    rng = np.random.default_rng(7)
    blocks = rng.normal(0.0, 25.0, size=(40, 15))
    perm = permute_error_blocks(blocks, seed=11)
    assert perm.shape == blocks.shape
    for col in range(15):
        np.testing.assert_allclose(np.sort(perm[:, col]), np.sort(blocks[:, col]))
    # Cross-horizon ordering is actually broken
    assert not np.allclose(perm, blocks)


def test_scenario_selection_modes_and_determinism() -> None:
    rng = np.random.default_rng(9)
    blocks = rng.normal(0.0, 15.0, size=(30, 15))
    s_ord_1 = select_error_scenarios(blocks, horizon=10, max_scenarios=12, mode="ordered", seed=5)
    s_ord_2 = select_error_scenarios(blocks, horizon=10, max_scenarios=12, mode="ordered", seed=5)
    np.testing.assert_allclose(s_ord_1, s_ord_2)
    assert s_ord_1.shape == (12, 10)

    s_zero = select_error_scenarios(blocks, horizon=10, max_scenarios=12, mode="zero_error", seed=5)
    assert s_zero.shape == (1, 10)
    assert np.all(s_zero == 0.0)


def test_scenario_risk_edge_cases_and_hard_budget() -> None:
    cfg = load_plant_config("configs/plant.yaml")
    params = ScenarioRiskParams(scenario_count=16, candidate_grid_size=9, horizon_steps=10)
    blocks = np.random.default_rng(3).normal(0.0, 35.0, size=(20, 15))

    # Stale forecast triggers explicit reactive fallback
    stale = decide_scenario_risk_detailed(
        battery_wh=250.0,
        net_demand_now_w=200.0,
        previous_grid_w=50.0,
        net_forecast_w=[200.0] * 10,
        error_blocks=blocks,
        cfg=cfg,
        params=params,
        forecast_stale=True,
    )
    assert stale.status == "fallback"
    assert stale.diagnostics["fallback_reason"] == "stale_or_invalid_forecast"

    # Non-finite forecast triggers explicit reactive fallback
    bad = decide_scenario_risk_detailed(
        battery_wh=250.0,
        net_demand_now_w=200.0,
        previous_grid_w=50.0,
        net_forecast_w=[float("nan")] * 10,
        error_blocks=blocks,
        cfg=cfg,
        params=params,
    )
    assert bad.status == "fallback"

    # Exhausted budget strictly returns zero (or minimum feasible) and flags fallback
    tight = decide_scenario_risk_detailed(
        battery_wh=250.0,
        net_demand_now_w=260.0,
        previous_grid_w=50.0,
        net_forecast_w=[260.0] * 10,
        error_blocks=blocks,
        cfg=cfg,
        params=params,
        remaining_budget_wh=0.0,
    )
    assert abs(tight.requested_b_w) <= 1e-6
    assert tight.diagnostics["budget_exhausted"] is True

    # Empty blocks + empty ramp intersection still respects physical bounds
    cfg_empty = PlantConfig(**{**cfg.model_dump(), "ramp_limit_w_per_min": 5.0})
    sat = decide_scenario_risk_detailed(
        battery_wh=cfg_empty.e_min_wh,
        net_demand_now_w=500.0,
        previous_grid_w=0.0,
        net_forecast_w=[500.0] * 10,
        error_blocks=np.zeros((0, 15)),
        cfg=cfg_empty,
        params=params,
    )
    assert sat.requested_b_w >= -1e-6
    assert sat.reserve_conflict is True


def test_scenario_risk_determinism_and_plant_bounds() -> None:
    cfg = load_plant_config("configs/plant.yaml")
    ctrl_cfg = load_control_config("configs/control.yaml")
    blocks = np.random.default_rng(12).normal(0.0, 40.0, size=(24, 15))
    d1 = compute_decision(
        "scenario_risk",
        battery_wh=220.0,
        net_demand_now_w=190.0,
        previous_grid_w=80.0,
        cfg=cfg,
        ctrl_cfg=ctrl_cfg,
        net_forecast_w=[240.0] * 15,
        error_blocks=blocks,
    )
    d2 = compute_decision(
        "scenario_risk",
        battery_wh=220.0,
        net_demand_now_w=190.0,
        previous_grid_w=80.0,
        cfg=cfg,
        ctrl_cfg=ctrl_cfg,
        net_forecast_w=[240.0] * 15,
        error_blocks=blocks,
    )
    assert d1.requested_b_w == d2.requested_b_w

    st = PlantState(
        run_id="t_sr",
        step=0,
        time_utc=datetime(2026, 1, 1, tzinfo=timezone.utc),
        battery_wh=220.0,
        previous_grid_w=80.0,
    )
    _, res = step_plant(st, pv_w=10.0, load_w=200.0, requested_b_w=d1.requested_b_w, cfg=cfg)
    assert cfg.e_min_wh - 1e-6 <= res.battery_wh_after <= cfg.e_max_wh + 1e-6
    assert abs(res.energy_balance_error_w) < 1e-6


def test_milestone1_handcheck_and_reserve_gate_intervention() -> None:
    cfg = load_plant_config("configs/plant.yaml")
    ctrl_cfg = load_control_config("configs/control.yaml")

    # Hand-check: 200 W discharge for 60 s at eta_discharge = 0.95 -> delta E = 3.5087719 Wh
    st = PlantState(
        run_id="hc",
        step=0,
        time_utc=datetime(2026, 1, 1, tzinfo=timezone.utc),
        battery_wh=250.0,
        previous_grid_w=400.0,
    )
    _, res = step_plant(st, pv_w=0.0, load_w=600.0, requested_b_w=200.0, cfg=cfg)
    assert (250.0 - res.battery_wh_after) == pytest.approx(200.0 * (1.0 / 60.0) / 0.95, abs=1e-6)
    assert res.grid_w == pytest.approx(400.0, abs=1e-6)

    # New forecast_smoothing baseline matches pure smoothing with gate off
    fs = decide_forecast_smoothing(
        battery_wh=250.0,
        net_demand_now_w=150.0,
        previous_grid_w=100.0,
        net_forecast_w=[200.0] * 15,
        cfg=cfg,
        ctrl_cfg=ctrl_cfg,
    )
    assert fs.reason == "forecast_smoothing_no_reserve_gate"

    # Contract accepts both new controllers and permuted/zero_error modes
    req = RunCreateRequest(
        controller="scenario_risk",
        error_block_mode="permuted",
        throughput_budget_wh=150.0,
        terminal_target_soc=0.5,
    )
    assert req.controller == "scenario_risk"
    assert req.error_block_mode == "permuted"

    # Near-limit reserve gate test using deterministic adverse error blocks
    adverse = np.full((32, 15), 240.0)
    cfg_t = PlantConfig(**{**cfg.model_dump(), "ramp_limit_w_per_min": 50.0})
    d_on = decide_adaptive_reserve(
        battery_wh=102.0,
        net_demand_now_w=180.0,
        previous_grid_w=100.0,
        net_forecast_w=[320.0] * 15,
        error_blocks=adverse,
        cfg=cfg_t,
        ctrl_cfg=ctrl_cfg,
        enable_reserve_check_override=True,
    )
    d_off = decide_adaptive_reserve(
        battery_wh=102.0,
        net_demand_now_w=180.0,
        previous_grid_w=100.0,
        net_forecast_w=[320.0] * 15,
        error_blocks=adverse,
        cfg=cfg_t,
        ctrl_cfg=ctrl_cfg,
        enable_reserve_check_override=False,
    )
    assert d_on.requested_b_w != d_off.requested_b_w or d_on.reserve_conflict is True


def test_day_block_bootstrap_ci_structure() -> None:
    ci = day_block_bootstrap_ci(
        [100.0, 120.0, 90.0, 110.0, 130.0], [80.0, 95.0, 75.0, 85.0, 100.0], n_boot=500, seed=42
    )
    assert ci["n_days"] == 5
    assert ci["mean_delta_b_minus_a"] < 0
    assert ci["ci95_low"] <= ci["mean_delta_b_minus_a"] <= ci["ci95_high"]


def test_budget_dual_conserves_energy_under_scarce_budget() -> None:
    cfg = load_plant_config("configs/plant.yaml")
    params = ScenarioRiskParams(scenario_count=16, candidate_grid_size=11, horizon_steps=10)
    # Mild forecast with zero tail ramp violation; low SOC would tempt terminal pull without dual gating
    blocks = np.zeros((16, 15))
    scarce = decide_scenario_risk_detailed(
        battery_wh=140.0,
        net_demand_now_w=120.0,
        previous_grid_w=120.0,
        net_forecast_w=[120.0] * 10,
        error_blocks=blocks,
        cfg=cfg,
        params=params,
        remaining_budget_wh=15.0,
        initial_budget_wh=50.0,
        terminal_target_wh=250.0,
    )
    assert scarce.diagnostics["budget_pressure"] == pytest.approx(0.7, abs=1e-4)
    assert abs(scarce.requested_b_w) <= 1e-3


def test_causal_regime_classification_and_selection() -> None:
    assert classify_causal_regime([120.0] * 15, pv_now_w=0.0) == "night_calm"
    assert classify_causal_regime([50.0] * 15, pv_now_w=180.0) == "day_steady"
    assert classify_causal_regime([50.0, 90.0, 120.0] * 5, pv_now_w=180.0) == "ramp_volatile"

    regime_blocks = {
        "night_calm": np.full((12, 15), 2.0),
        "day_steady": np.full((12, 15), 15.0),
        "ramp_volatile": np.full((12, 15), 60.0),
    }
    sel_night = select_error_scenarios(
        np.full((12, 15), 99.0),
        horizon=10,
        max_scenarios=8,
        mode="regime",
        regime_blocks=regime_blocks,
        active_regime="night_calm",
    )
    assert np.allclose(sel_night, 2.0)

    cfg = load_plant_config("configs/plant.yaml")
    ctrl_cfg = load_control_config("configs/control.yaml")
    dec = compute_decision(
        "scenario_risk",
        battery_wh=250.0,
        net_demand_now_w=100.0,
        previous_grid_w=100.0,
        cfg=cfg,
        ctrl_cfg=ctrl_cfg,
        net_forecast_w=[100.0] * 15,
        error_blocks=np.full((12, 15), 99.0),
        regime_blocks=regime_blocks,
        pv_now_w=0.0,
        error_block_mode_override="regime",
    )
    assert "regime" in dec.reason
