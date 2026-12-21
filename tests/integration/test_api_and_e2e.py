"""Integration tests for FastAPI endpoints, error codes, and ESP32 serial protocol validation."""

from __future__ import annotations

import json
import time

from fastapi.testclient import TestClient

from microgrid.api.app import app
from microgrid.transport.serial_adapter import ESP32SerialAdapter


def test_api_health_scenarios_and_validation_errors() -> None:
    client = TestClient(app)
    h = client.get("/health")
    assert h.status_code == 200
    body = h.json()
    assert body["status"] == "ok"
    assert body["esp32"]["connected"] is False

    sc = client.get("/scenarios")
    assert sc.status_code == 200
    names = {s["name"] for s in sc.json()["scenarios"]}
    assert "cloud_ramp" in names and "genuine_cloud_vs_fault" in names

    # Invalid run request -> 422
    bad = client.post("/runs", json={"mode": "scenario", "initial_soc": 0.99})
    assert bad.status_code == 422

    # Unknown run -> 404
    assert client.get("/runs/does_not_exist_xyz").status_code == 404
    assert client.get("/runs/does_not_exist_xyz/metrics").status_code == 404
    assert client.post("/runs/does_not_exist_xyz/stop").status_code == 404


def test_api_run_lifecycle_and_duplicate_conflict() -> None:
    client = TestClient(app)
    rid = f"api_smoke_{int(time.time() * 1000)}"
    r = client.post(
        "/runs",
        json={
            "run_id": rid,
            "mode": "scenario",
            "scenario_name": "cloud_ramp",
            "controller": "reactive_ramp",
            "duration_steps": 60,
            "seed": 42,
        },
    )
    assert r.status_code == 201
    assert r.json()["run_id"] == rid

    # Wait briefly for completion
    for _ in range(40):
        st = client.get(f"/runs/{rid}").json()
        if st["status"] in ("completed", "failed", "stopped"):
            break
        time.sleep(0.1)
    assert st["status"] == "completed"

    # Duplicate run ID -> 409 conflict
    dup = client.post("/runs", json={"run_id": rid, "mode": "scenario", "duration_steps": 60})
    assert dup.status_code == 409

    ser = client.get(f"/runs/{rid}/series")
    assert ser.status_code == 200
    assert ser.json()["total_rows"] == 60

    met = client.get(f"/runs/{rid}/metrics")
    assert met.status_code == 200
    assert met.json()["metrics"]["step_count"] == 60

    # Clean up smoke-test run artifacts and SQLite row so pytest leaves no stray clutter
    import shutil
    import sqlite3
    from pathlib import Path

    run_dir = Path("reports/runs") / rid
    if run_dir.exists():
        shutil.rmtree(run_dir)
    db_path = Path("experiments/runs.db")
    if db_path.exists():
        with sqlite3.connect(str(db_path)) as conn:
            conn.execute("DELETE FROM runs WHERE run_id = ?", (rid,))
            conn.commit()


def test_serial_adapter_protocol_validation() -> None:
    adapter = ESP32SerialAdapter(max_abs_power_w=400.0)
    assert adapter.connected is False

    # Valid JSON matching Handbook Ch. 11
    good = json.dumps(
        {
            "v": 1,
            "run_id": "hil_1",
            "step": 42,
            "battery_w": 120,
            "reason": "ramp_limit",
            "status": "ok",
        }
    )
    res = adapter.parse_and_validate_line(good, expected_run_id="hil_1", expected_step=42)
    assert res.status == "ok" and res.requested_b_w == 120.0

    # Stale step rejected
    stale = json.dumps(
        {"v": 1, "run_id": "hil_1", "step": 41, "battery_w": 120, "reason": "ok", "status": "ok"}
    )
    r_stale = adapter.parse_and_validate_line(stale, expected_run_id="hil_1", expected_step=42)
    assert r_stale.status == "error" and r_stale.requested_b_w == 0.0

    # Malformed JSON rejected
    r_bad = adapter.parse_and_validate_line("{broken", expected_run_id="hil_1", expected_step=42)
    assert r_bad.status == "error" and r_bad.requested_b_w == 0.0

    # Out-of-range battery_w rejected
    oor = json.dumps(
        {"v": 1, "run_id": "hil_1", "step": 42, "battery_w": 900, "reason": "ok", "status": "ok"}
    )
    r_oor = adapter.parse_and_validate_line(oor, expected_run_id="hil_1", expected_step=42)
    assert r_oor.status == "error" and r_oor.requested_b_w == 0.0

    # Unknown extra field rejected
    extra = json.dumps(
        {
            "v": 1,
            "run_id": "hil_1",
            "step": 42,
            "battery_w": 50,
            "reason": "ok",
            "status": "ok",
            "evil": 1,
        }
    )
    r_ext = adapter.parse_and_validate_line(extra, expected_run_id="hil_1", expected_step=42)
    assert r_ext.status == "error" and r_ext.requested_b_w == 0.0
