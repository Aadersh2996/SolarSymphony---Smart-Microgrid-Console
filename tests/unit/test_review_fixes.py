from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from microgrid.config import load_control_config, load_plant_config
from microgrid.contracts import RunCreateRequest
from microgrid.control import decide_forecast_aware
from microgrid.forecast.models import _extract_error_blocks
from microgrid.transport.serial_adapter import ESP32SerialAdapter


def test_causal_forward_fill_does_not_leak_future() -> None:
    s1 = pd.Series([400.0, np.nan, 600.0])
    s2 = pd.Series([400.0, np.nan, 9999.0])
    assert s1.ffill(limit=5).iloc[1] == 400.0
    assert s2.ffill(limit=5).iloc[1] == 400.0
    assert s1.ffill(limit=5).iloc[1] == s2.ffill(limit=5).iloc[1]


def test_error_blocks_align_by_issue_timestamp() -> None:
    pv_ts = pd.to_datetime(
        ["2025-10-01T00:00Z", "2025-10-01T00:01Z", "2025-10-01T00:02Z"], utc=True
    )
    ld_ts = pd.to_datetime(
        ["2025-10-01T00:02Z", "2025-10-01T00:01Z", "2025-10-01T00:05Z"], utc=True
    )
    pv_true = np.array([[10.0, 10.0], [20.0, 20.0], [30.0, 30.0]], dtype=np.float32)
    pv_pred = np.array([[0.0, 0.0], [0.0, 0.0], [0.0, 0.0]], dtype=np.float32)
    ld_true = np.array([[140.0, 140.0], [120.0, 120.0], [999.0, 999.0]], dtype=np.float32)
    ld_pred = np.array([[0.0, 0.0], [0.0, 0.0], [0.0, 0.0]], dtype=np.float32)

    blocks = _extract_error_blocks(
        pv_true,
        pv_pred,
        ld_true,
        ld_pred,
        pv_timestamps=pv_ts,
        load_timestamps=ld_ts,
    )
    assert blocks.shape == (2, 2)
    np.testing.assert_allclose(blocks[0], [100.0, 100.0])
    np.testing.assert_allclose(blocks[1], [110.0, 110.0])


def test_error_blocks_reject_mismatched_lengths_without_timestamps() -> None:
    a = np.zeros((3, 2), dtype=np.float32)
    b = np.zeros((2, 2), dtype=np.float32)
    with pytest.raises(ValueError, match="timestamps"):
        _extract_error_blocks(a, a, b, b)


def test_forecast_aware_docstring_and_bounded_output() -> None:
    doc = decide_forecast_aware.__doc__ or ""
    assert "L-BFGS-B" in doc
    assert "SLSQP" not in doc

    cfg = load_plant_config("configs/plant.yaml")
    ctrl_cfg = load_control_config("configs/control.yaml")
    dec = decide_forecast_aware(
        battery_wh=250.0,
        net_demand_now_w=180.0,
        previous_grid_w=40.0,
        net_forecast_w=[180.0] * 15,
        cfg=cfg,
        ctrl_cfg=ctrl_cfg,
    )
    assert np.isfinite(dec.requested_b_w)
    assert -cfg.max_charge_w <= dec.requested_b_w <= cfg.max_discharge_w


def test_esp32_serial_adapter_rejects_bad_frames_safely() -> None:
    adapter = ESP32SerialAdapter(max_abs_power_w=400.0)

    bad_json = adapter.parse_and_validate_line(
        "{not json", expected_run_id="hil_1", expected_step=5
    )
    assert bad_json.requested_b_w == 0.0
    assert bad_json.status == "error"

    wrong_run = adapter.parse_and_validate_line(
        '{"v":1,"run_id":"other","step":5,"battery_w":50.0,"reason":"ok","status":"ok"}',
        expected_run_id="hil_1",
        expected_step=5,
    )
    assert wrong_run.requested_b_w == 0.0
    assert wrong_run.reason == "serial_run_id_mismatch"

    stale_step = adapter.parse_and_validate_line(
        '{"v":1,"run_id":"hil_1","step":4,"battery_w":50.0,"reason":"ok","status":"ok"}',
        expected_run_id="hil_1",
        expected_step=5,
    )
    assert stale_step.requested_b_w == 0.0
    assert "stale_step" in stale_step.reason

    oor = adapter.parse_and_validate_line(
        '{"v":1,"run_id":"hil_1","step":5,"battery_w":900.0,"reason":"ok","status":"ok"}',
        expected_run_id="hil_1",
        expected_step=5,
    )
    assert oor.requested_b_w == 0.0
    assert oor.reason == "serial_out_of_range_battery_w"

    valid = adapter.parse_and_validate_line(
        '{"v":1,"run_id":"hil_1","step":5,"battery_w":120.5,"reason":"ramp_limit","status":"ok"}',
        expected_run_id="hil_1",
        expected_step=5,
    )
    assert valid.requested_b_w == pytest.approx(120.5)
    assert valid.status == "ok"


def test_run_create_cloud_and_grid_mode_validation() -> None:
    with pytest.raises(ValueError, match="supplied together"):
        RunCreateRequest(cloud_coverage_pct=40.0)

    with pytest.raises(ValueError, match="synthetic scenarios only"):
        RunCreateRequest(mode="replay", cloud_coverage_pct=40.0, cloud_density=0.5)

    with pytest.raises(ValueError, match="grid_import_limit_w is required"):
        RunCreateRequest(grid_mode="limited")

    limited = RunCreateRequest(grid_mode="limited", grid_import_limit_w=250.0)
    assert limited.grid_import_limit_w == 250.0

    islanded = RunCreateRequest(grid_mode="disconnected")
    assert islanded.grid_mode == "disconnected"

    paired = RunCreateRequest(mode="scenario", cloud_coverage_pct=55.0, cloud_density=0.6)
    assert paired.cloud_coverage_pct == 55.0
    assert paired.cloud_density == 0.6
