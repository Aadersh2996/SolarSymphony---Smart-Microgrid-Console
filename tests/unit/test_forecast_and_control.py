"""Unit tests for leakage-safe features, controllers, scheduling, faults, and coordinator."""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone

import numpy as np
import pandas as pd

from microgrid.agents import Coordinator
from microgrid.config import load_control_config, load_plant_config
from microgrid.contracts import ForecastMessage, RunCreateRequest
from microgrid.control import (
    build_synthetic_error_blocks,
    compute_decision,
    estimate_adaptive_reserves,
)
from microgrid.experiments import execute_simulation_run
from microgrid.faults import FaultQualityMonitor, inject_faults
from microgrid.forecast.features import build_feature_matrix, build_supervised_dataset
from microgrid.metrics import control_metrics, fault_detection_metrics
from microgrid.plant import generate_scenario
from microgrid.scheduling import FlexibleLoadScheduler, detect_forecast_deficit


def test_feature_matrix_has_no_future_leakage() -> None:
    """Perturbing future rows (> t) must NEVER alter feature row at t."""
    df, _ = generate_scenario("clear_solar", duration_steps=200, seed=1)
    df["pv_observed"] = True
    df["load_observed"] = True
    df["split"] = "train"
    f_clean, _ = build_feature_matrix(df)

    t_check = 100
    df_pert = df.copy()
    df_pert.loc[df_pert.index[t_check + 1 :], "pv_w"] = 9999.0
    df_pert.loc[df_pert.index[t_check + 1 :], "load_w"] = 8888.0
    f_pert, _ = build_feature_matrix(df_pert)

    np.testing.assert_allclose(
        f_clean.iloc[: t_check + 1].to_numpy(dtype=float),
        f_pert.iloc[: t_check + 1].to_numpy(dtype=float),
        equal_nan=True,
        err_msg="Future leakage detected! Perturbing t+1.. changed features <= t.",
    )


def test_supervised_dataset_excludes_split_boundary_crossings() -> None:
    df, _ = generate_scenario("clear_solar", duration_steps=400, seed=2)
    df["pv_observed"] = True
    df["load_observed"] = True
    splits = np.full(len(df), "train", dtype=object)
    splits[200:] = "validation"
    df["split"] = splits

    _, _, valid_mask, _, _, _ = build_supervised_dataset(
        df,
        "pv_w",
        horizon_steps=15,
        lags_minutes=[1, 5, 15],
        rolling_windows_minutes=[5, 15],
    )
    # Rows 185..199 have target crossing train->validation; rows 200..214 have lookback crossing!
    assert not valid_mask[185:215].any(), "Boundary-crossing rows must be excluded."


def test_all_controllers_respect_feasibility() -> None:
    cfg = load_plant_config()
    ctrl_cfg = load_control_config()
    blocks = build_synthetic_error_blocks(15, 100, seed=42)
    net_fc = [200.0 + 10.0 * k for k in range(15)]

    for name in (
        "no_battery",
        "reactive_ramp",
        "fixed_reserve",
        "forecast_aware",
        "adaptive_reserve",
    ):
        dec = compute_decision(
            name,
            battery_wh=250.0,
            net_demand_now_w=350.0,
            previous_grid_w=120.0,
            cfg=cfg,
            ctrl_cfg=ctrl_cfg,
            net_forecast_w=net_fc,
            uncertainty_half_width_w=[30.0] * 15,
            error_blocks=blocks,
        )
        assert math.isfinite(dec.requested_b_w)
        assert -cfg.max_charge_w - 1e-6 <= dec.requested_b_w <= cfg.max_discharge_w + 1e-6
        assert dec.reason


def test_adaptive_reserve_ordered_vs_iid_and_stale_fallback() -> None:
    cfg = load_plant_config()
    ctrl_cfg = load_control_config()
    blocks = build_synthetic_error_blocks(15, 150, seed=7)
    dis_ord, ch_ord = estimate_adaptive_reserves(
        battery_wh=250.0,
        net_forecast_w=[150.0] * 15,
        previous_grid_w=100.0,
        error_blocks=blocks,
        cfg=cfg,
        mode="ordered",
    )
    dis_iid, _ = estimate_adaptive_reserves(
        battery_wh=250.0,
        net_forecast_w=[150.0] * 15,
        previous_grid_w=100.0,
        error_blocks=blocks,
        cfg=cfg,
        mode="iid",
    )
    assert dis_ord >= 0.0 and ch_ord >= 0.0
    assert dis_ord >= dis_iid * 0.5  # ordered blocks preserve correlated drift

    stale_dec = compute_decision(
        "adaptive_reserve",
        battery_wh=250.0,
        net_demand_now_w=300.0,
        previous_grid_w=100.0,
        cfg=cfg,
        ctrl_cfg=ctrl_cfg,
        net_forecast_w=None,
        error_blocks=blocks,
        forecast_stale=True,
    )
    assert stale_dec.status == "fallback"
    assert "stale_fallback" in stale_dec.reason


def test_deficit_detection_and_flexible_pump_scheduler() -> None:
    cfg = load_plant_config()
    d = detect_forecast_deficit(
        battery_wh=80.0,  # almost empty (e_min=75)
        pv_point_w=[0.0] * 15,
        load_point_w=[550.0] * 15,
        pv_lower_w=[0.0] * 15,
        load_upper_w=[600.0] * 15,
        cfg=cfg,
        grid_import_cap_w=400.0,
    )
    assert d.detected
    # First minute is fully covered by remaining 5 Wh above e_min (80 - 75 Wh);
    # deficit begins on minute 2 (14 minutes total, 32.75 Wh).
    assert d.duration_min == 14
    assert d.start_offset_min == 2
    assert math.isclose(d.energy_wh, 32.75, abs_tol=1e-4)
    assert d.adverse_energy_wh >= d.energy_wh

    task = {
        "id": "pump_01",
        "power_w": 30.0,
        "energy_wh": 60.0,
        "earliest_step": 0,
        "deadline_step": 180,
        "priority": "flexible",
        "interruptible": True,
    }
    sched = FlexibleLoadScheduler([task], step_seconds=60.0, policy="predictive")
    fw, act, defd, _ = sched.decide_step(
        step=0, net_demand_now_w=200.0, available_margin_w=10.0, deficit=d
    )
    assert fw == 0.0 and act == [] and defd == ["pump_01"]

    # Near deadline (60 min remaining == 120 min? no, remaining=60 Wh at 30W => 120 min needed)
    fw2, act2, _, reason2 = sched.decide_step(
        step=60, net_demand_now_w=200.0, available_margin_w=10.0, deficit=d
    )
    assert fw2 == 30.0 and act2 == ["pump_01"] and "deadline_forced" in reason2
    sched.commit_service(act2, served_fraction=1.0)
    assert sched.tasks[0].remaining_wh < 60.0


def test_fault_monitor_detects_faults_recovers_and_avoids_cloud_false_alarms() -> None:
    cfg = load_plant_config()
    ctrl_cfg = load_control_config()
    mon = FaultQualityMonitor(ctrl_cfg.fault_tolerance, cfg)

    df, meta = generate_scenario("fault_missing_pv", duration_steps=200, seed=109)
    cor, truth = inject_faults(df, meta["faults"])
    det = []
    for i in range(len(cor)):
        exp_ts = pd.to_datetime(cor["timestamp_utc"].iloc[i], utc=True).to_pydatetime()
        obs_ts = pd.to_datetime(cor["injected_timestamp_utc"].iloc[i], utc=True).to_pydatetime()
        pv_v = (
            None if pd.isna(cor["injected_pv_w"].iloc[i]) else float(cor["injected_pv_w"].iloc[i])
        )
        rep = mon.validate(
            run_id="f1",
            step=i,
            observed_time_utc=obs_ts,
            expected_time_utc=exp_ts,
            pv_w=pv_v,
            load_w=float(cor["injected_load_w"].iloc[i]),
            battery_wh=250.0,
        )
        det.append(bool(rep.fault_flags))
    fm = fault_detection_metrics(truth, np.asarray(det))
    assert fm["detection_rate"] == 1.0
    assert fm["false_alarm_rate"] == 0.0

    # Genuine rapid cloud drop should produce ZERO false alarms!
    mon.reset()
    df_c, _ = generate_scenario("genuine_cloud_vs_fault", duration_steps=300, seed=111)
    det_c = []
    for i in range(len(df_c)):
        ts = pd.to_datetime(df_c["timestamp_utc"].iloc[i], utc=True).to_pydatetime()
        rep = mon.validate(
            run_id="c1",
            step=i,
            observed_time_utc=ts,
            expected_time_utc=ts,
            pv_w=float(df_c["pv_w"].iloc[i]),
            load_w=float(df_c["load_w"].iloc[i]),
            battery_wh=250.0,
        )
        det_c.append(bool(rep.fault_flags))
    assert sum(det_c) == 0, f"Genuine cloud drop triggered {sum(det_c)} false fault flags!"


def test_coordinator_rejects_stale_forecast_and_handles_agent_failure() -> None:
    cfg = load_plant_config()
    ctrl_cfg = load_control_config()
    coord = Coordinator(cfg, ctrl_cfg)
    mon = FaultQualityMonitor(ctrl_cfg.fault_tolerance, cfg)
    t0 = datetime(2026, 6, 1, 10, 0, 0, tzinfo=timezone.utc)
    f_rep = mon.validate(
        run_id="ag1",
        step=5,
        observed_time_utc=t0,
        expected_time_utc=t0,
        pv_w=200.0,
        load_w=300.0,
        battery_wh=250.0,
    )
    stale_fc = ForecastMessage(
        v=1,
        run_id="ag1",
        step=2,
        issue_step=2,
        issue_time_utc=t0 - timedelta(minutes=3),
        horizon_steps=15,
        target="pv_w",
        point_w=[200.0] * 15,
        lower_w=[180.0] * 15,
        upper_w=[220.0] * 15,
        model_version="v1",
    )
    out = coord.step(
        run_id="ag1",
        step=5,
        timestamp_utc=t0,
        controller_name="adaptive_reserve",
        battery_wh=250.0,
        pv_now_w=200.0,
        load_now_w=300.0,
        previous_grid_w=100.0,
        fault_report=f_rep,
        pv_fc=stale_fc,
        load_fc=stale_fc.model_copy(update={"target": "load_w"}),
    )
    assert "stale_or_mismatched_forecast" in out.rejected_messages
    assert out.command.status == "fallback"

    out_fail = coord.step(
        run_id="ag1",
        step=6,
        timestamp_utc=t0 + timedelta(minutes=1),
        controller_name="adaptive_reserve",
        battery_wh=250.0,
        pv_now_w=200.0,
        load_now_w=300.0,
        previous_grid_w=100.0,
        fault_report=mon.validate(
            run_id="ag1",
            step=6,
            observed_time_utc=t0 + timedelta(minutes=1),
            expected_time_utc=t0 + timedelta(minutes=1),
            pv_w=200.0,
            load_w=300.0,
            battery_wh=250.0,
        ),
        simulate_agent_failure="battery",
    )
    assert out_fail.command.status == "timeout"
    assert out_fail.command.requested_b_w == 0.0


def test_simulation_run_deterministic_reproducibility(tmp_path) -> None:
    req = RunCreateRequest(
        run_id="repro_test",
        mode="scenario",
        scenario_name="cloud_ramp",
        controller="reactive_ramp",
        duration_steps=120,
        seed=42,
    )
    r1 = execute_simulation_run(req, output_root=tmp_path, overwrite=True)
    df1 = pd.read_csv(tmp_path / "repro_test" / "steps.csv")
    r2 = execute_simulation_run(req, output_root=tmp_path, overwrite=True)
    df2 = pd.read_csv(tmp_path / "repro_test" / "steps.csv")

    assert (
        r1["metrics"]["cumulative_ramp_exceedance_w"]
        == r2["metrics"]["cumulative_ramp_exceedance_w"]
    )
    assert r1["metrics"]["battery_throughput_wh"] == r2["metrics"]["battery_throughput_wh"]
    # Compare deterministic numerical columns (exclude wall-time latency_ms)
    for col in ("pv_w", "load_w", "applied_b_w", "grid_w", "battery_wh_after"):
        np.testing.assert_allclose(df1[col].to_numpy(), df2[col].to_numpy(), atol=1e-9)
    m = control_metrics(df1)
    assert m["max_energy_balance_error_w"] < 1e-6
