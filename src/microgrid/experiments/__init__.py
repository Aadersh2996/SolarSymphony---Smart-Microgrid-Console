"""Reproducible simulation runner, SQLite run registry, paired experiments, and ablations."""

from __future__ import annotations

import json
import math
import shutil
import sqlite3
import threading
import time
import uuid
from collections.abc import Callable
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from microgrid.agents import Coordinator
from microgrid.config import (
    PlantConfig,
    get_git_revision,
    get_runtime_versions,
    load_control_config,
    load_plant_config,
    load_yaml,
    sha256_file,
)
from microgrid.contracts import ForecastMessage, RunCreateRequest
from microgrid.control import build_synthetic_error_blocks, compute_decision
from microgrid.faults import (
    FaultQualityMonitor,
    inject_faults,
    isolation_forest_fault_ablation,
)
from microgrid.forecast.models import load_model_bundle
from microgrid.metrics import control_metrics, fault_detection_metrics, paired_daily_summary
from microgrid.plant.scenarios import generate_scenario
from microgrid.plant.simulator import PlantState, step_plant
from microgrid.plant.weather import solar_position
from microgrid.scheduling import FlexibleLoadScheduler


class RunStore:
    """Lightweight local SQLite metadata store for reproducible experiment runs."""

    def __init__(self, db_path: str | Path = "experiments/runs.db") -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=30.0)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS runs (
                    run_id TEXT PRIMARY KEY,
                    status TEXT NOT NULL,
                    mode TEXT NOT NULL,
                    controller TEXT NOT NULL,
                    agent_mode TEXT NOT NULL,
                    scenario_name TEXT,
                    seed INTEGER,
                    created_utc TEXT NOT NULL,
                    finished_utc TEXT,
                    total_steps INTEGER DEFAULT 0,
                    completed_steps INTEGER DEFAULT 0,
                    output_dir TEXT NOT NULL,
                    manifest_json TEXT,
                    metrics_json TEXT,
                    error_message TEXT
                )
                """
            )
            conn.commit()

    def exists(self, run_id: str) -> bool:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT 1 FROM runs WHERE run_id = ?", (run_id,)).fetchone()
            return row is not None

    def upsert(self, record: dict[str, Any]) -> None:
        cols = [
            "run_id",
            "status",
            "mode",
            "controller",
            "agent_mode",
            "scenario_name",
            "seed",
            "created_utc",
            "finished_utc",
            "total_steps",
            "completed_steps",
            "output_dir",
            "manifest_json",
            "metrics_json",
            "error_message",
        ]
        vals = [record.get(c) for c in cols]
        placeholders = ",".join("?" for _ in cols)
        updates = ",".join(f"{c}=excluded.{c}" for c in cols[1:])
        with self._lock, self._connect() as conn:
            conn.execute(
                f"INSERT INTO runs ({','.join(cols)}) VALUES ({placeholders}) "
                f"ON CONFLICT(run_id) DO UPDATE SET {updates}",
                vals,
            )
            conn.commit()

    def get(self, run_id: str) -> dict[str, Any] | None:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM runs WHERE run_id = ?", (run_id,)).fetchone()
            if row is None:
                return None
            return dict(row)

    def list_runs(self, limit: int = 100) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM runs ORDER BY created_utc DESC LIMIT ?", (limit,)
            ).fetchall()
            return [dict(r) for r in rows]


def _make_naive_forecast_msg(
    *,
    run_id: str,
    step: int,
    time_utc: datetime,
    target: str,
    series: np.ndarray,
    horizon_steps: int,
    rng: np.random.Generator,
) -> ForecastMessage:
    """Past-only causal persistence forecast for synthetic scenarios lacking historical model context."""
    now_v = float(max(0.0, series[step])) if np.isfinite(series[step]) else 0.0
    lo_idx = max(0, step - 30)
    recent = series[lo_idx : step + 1]
    recent = recent[np.isfinite(recent)]
    vol = float(np.std(recent)) if len(recent) >= 5 else max(10.0, 0.08 * now_v)
    pt: list[float] = []
    lo: list[float] = []
    hi: list[float] = []
    for k in range(1, horizon_steps + 1):
        half = max(12.0, vol * np.sqrt(k / 3.0) * 1.45)
        pt.append(round(now_v, 3))
        lo.append(round(max(0.0, now_v - half), 3))
        hi.append(round(now_v + half, 3))
    return ForecastMessage(
        v=1,
        run_id=run_id,
        step=step,
        issue_step=step,
        issue_time_utc=time_utc,
        horizon_steps=horizon_steps,
        target=target,  # type: ignore[arg-type]
        point_w=pt,
        lower_w=lo,
        upper_w=hi,
        nominal_coverage=0.90,
        model_version="persistence_scenario_v1",
        quality="valid",
    )


def _precompute_model_forecasts(
    trace_df: pd.DataFrame,
    bundle: dict[str, Any],
    horizon_steps: int,
    *,
    stride_fallback: bool = False,
) -> (
    tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray, dict[str, str]]
    | None
):
    """Batch-predict t+1..t+H using causal historical model features for fast replay!"""
    if not bundle.get("available"):
        return None
    if "pv_w" not in bundle["models"] or "load_w" not in bundle["models"]:
        return None

    from microgrid.forecast.features import build_feature_matrix
    from microgrid.forecast.models import _apply_interval_bounds, _build_gru_raw_features

    n = len(trace_df)
    res: dict[str, tuple[np.ndarray, np.ndarray, np.ndarray, str]] = {}
    for target in ("pv_w", "load_w"):
        entry = bundle["models"][target]
        mtype = entry["type"]
        if mtype == "persistence":
            vals = np.nan_to_num(trace_df[target].to_numpy(dtype=np.float64), nan=0.0)
            pt = np.repeat(vals[:, None], horizon_steps, axis=1)
            half = np.maximum(15.0, 0.15 * np.abs(pt))
            res[target] = (pt, np.maximum(0.0, pt - half), pt + half, f"persistence_{target}")
        elif mtype == "gru":
            gru = entry["model"]
            meta = entry["meta"]
            raw_x, _ = _build_gru_raw_features(trace_df)
            pt = np.zeros((n, horizon_steps), dtype=np.float64)
            lo = np.zeros((n, horizon_steps), dtype=np.float64)
            hi = np.zeros((n, horizon_steps), dtype=np.float64)
            valid_idx = []
            row_ok = np.all(np.isfinite(raw_x), axis=1)
            prefix_bad = np.concatenate(([0], np.cumsum(~row_ok)))
            for i in range(gru.seq_len - 1, n):
                if prefix_bad[i + 1] - prefix_bad[i - gru.seq_len + 1] == 0:
                    valid_idx.append(i)
            if valid_idx:
                v_arr = np.asarray(valid_idx, dtype=int)
                preds = gru.predict(raw_x, v_arr, batch_size=1024)
                qh = np.asarray(meta["conformal_half_width_w"], dtype=np.float64)
                p_b, l_b, h_b = _apply_interval_bounds(
                    preds, qh, target=target, pv_upper_cap=meta.get("pv_upper_cap_w")
                )
                pt[v_arr], lo[v_arr], hi[v_arr] = p_b, l_b, h_b
            fb_mask = np.ones(n, dtype=bool)
            fb_mask[valid_idx] = False
            now_v = np.nan_to_num(trace_df[target].to_numpy(dtype=np.float64), nan=0.0)
            for i in np.where(fb_mask)[0]:
                v = max(0.0, now_v[i])
                pt[i] = v
                lo[i] = max(0.0, v - 20.0)
                hi[i] = v + 20.0
            res[target] = (pt, lo, hi, f"gru_{target}_v1")
        else:
            art = entry["artifact"]
            feat_df, _ = build_feature_matrix(trace_df)
            x_all = feat_df[art["feature_columns"]].to_numpy(dtype=np.float32)
            ok = np.all(np.isfinite(x_all), axis=1)
            pt = np.zeros((n, horizon_steps), dtype=np.float64)
            lo = np.zeros((n, horizon_steps), dtype=np.float64)
            hi = np.zeros((n, horizon_steps), dtype=np.float64)
            if ok.any():
                if mtype == "ridge":
                    preds = art["model"].predict(art["scaler"].transform(x_all[ok]))
                else:
                    preds = np.column_stack([m.predict(x_all[ok]) for m in art["models_pt"]])
                qh = np.asarray(art["conformal_half_width_w"], dtype=np.float64)
                p_b, l_b, h_b = _apply_interval_bounds(
                    preds, qh, target=target, pv_upper_cap=art.get("pv_upper_cap_w")
                )
                pt[ok], lo[ok], hi[ok] = p_b, l_b, h_b
            now_v = np.nan_to_num(trace_df[target].to_numpy(dtype=np.float64), nan=0.0)
            for i in np.where(~ok)[0]:
                v = max(0.0, now_v[i])
                pt[i] = v
                lo[i] = max(0.0, v - 20.0)
                hi[i] = v + 20.0
            res[target] = (pt, lo, hi, f"{mtype}_{target}_v1")

    pv_pt, pv_lo, pv_hi, pv_ver = res["pv_w"]
    ld_pt, ld_lo, ld_hi, ld_ver = res["load_w"]
    return pv_pt, pv_lo, pv_hi, ld_pt, ld_lo, ld_hi, {"pv_w": pv_ver, "load_w": ld_ver}


def _load_replay_trace(
    split: str,
    start_offset: int,
    duration_steps: int,
    data_path: str | Path | None = None,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Load historical trace with a causal warmup prefix so features & GRU sequences are warm."""
    p = Path(data_path or "data/processed/nist_nzertf_y2_minute.parquet")
    if not p.exists():
        p_fix = Path("tests/fixtures/sample_minute.csv")
        if p_fix.exists():
            df = pd.read_csv(p_fix)
            df["timestamp_utc"] = pd.to_datetime(df["timestamp_utc"], utc=True)
            sub = df.loc[df["split"] == split] if split in set(df["split"]) else df
            sub = sub.iloc[start_offset : start_offset + duration_steps].reset_index(drop=True)
            return sub, {
                "dataset_name": "offline_synthetic_fixture",
                "mode": "scenario",
                "is_synthetic": True,
                "data_path": str(p_fix).replace("\\", "/"),
                "data_sha256": sha256_file(p_fix),
                "split": split,
                "warmup_rows": 0,
            }
        raise FileNotFoundError(f"Neither {p} nor {p_fix} exists.")

    df = pd.read_parquet(p)
    df["timestamp_utc"] = pd.to_datetime(df["timestamp_utc"], utc=True)
    sp_idx = np.where(df["split"].to_numpy() == split)[0]
    if len(sp_idx) == 0:
        raise ValueError(f"Split '{split}' empty in {p}.")
    start_abs = int(sp_idx[0]) + start_offset
    end_abs = min(int(sp_idx[-1]) + 1, start_abs + duration_steps)
    warmup = 120
    slice_start = max(0, start_abs - warmup)
    actual_warmup = start_abs - slice_start
    sub = df.iloc[slice_start:end_abs].reset_index(drop=True)
    sub["pv_w"] = sub["pv_w"].ffill(limit=10).clip(lower=0.0)
    sub["load_w"] = sub["load_w"].ffill(limit=10).clip(lower=0.0)
    first_valid = sub.index[sub["pv_w"].notna() & sub["load_w"].notna()]
    if len(first_valid) > 0 and int(first_valid[0]) > 0:
        drop_n = int(first_valid[0])
        sub = sub.iloc[drop_n:].reset_index(drop=True)
        actual_warmup = max(0, actual_warmup - drop_n)
    sub["pv_w"] = sub["pv_w"].ffill().clip(lower=0.0)
    sub["load_w"] = sub["load_w"].ffill().clip(lower=0.0)
    sub["true_event_label"] = "historical_replay"
    sub["is_outage"] = False
    sub["grid_import_limit_w"] = np.nan

    return sub, {
        "dataset_name": "nist_nzertf_year2",
        "mode": "replay",
        "is_synthetic": False,
        "data_path": str(p).replace("\\", "/"),
        "data_sha256": sha256_file(p),
        "split": split,
        "warmup_rows": actual_warmup,
        "scale_factor": 0.05,
        "external_validity_note": (
            "NIST NZERTF Gaithersburg MD (USA), scaled uniformly by 0.05 to match 400 W / 500 Wh "
            "simulation rig. Not directly representative of an Indian campus."
        ),
    }


def execute_simulation_run(
    req: RunCreateRequest,
    *,
    plant_cfg_path: str | Path = "configs/plant.yaml",
    control_cfg_path: str | Path = "configs/control.yaml",
    output_root: str | Path = "reports/runs",
    model_bundle: dict[str, Any] | None = None,
    store: RunStore | None = None,
    overwrite: bool = False,
    on_step: Callable[[dict[str, Any]], None] | None = None,
    stop_event: threading.Event | None = None,
    pause_event: threading.Event | None = None,
) -> dict[str, Any]:
    """Execute one complete reproducible simulation/replay run atomically (temp dir -> rename)."""
    t_wall0 = time.perf_counter()
    run_id = req.run_id or f"{req.mode}_{req.controller}_{uuid.uuid4().hex[:8]}"
    out_root = Path(output_root)
    out_root.mkdir(parents=True, exist_ok=True)
    final_dir = out_root / run_id
    if final_dir.exists() and not overwrite:
        raise FileExistsError(f"Run directory already exists: {final_dir}. Refusing to overwrite.")

    plant_base = load_plant_config(plant_cfg_path)
    eff_import_limit = 0.0 if req.grid_mode == "disconnected" else req.grid_import_limit_w
    eff_export_limit = 0.0 if req.grid_mode == "disconnected" else plant_base.grid_export_limit_w
    plant_cfg = PlantConfig(
        **{
            **plant_base.model_dump(),
            "capacity_wh": req.capacity_wh,
            "initial_soc": req.initial_soc,
            "ramp_limit_w_per_min": req.ramp_limit_w_per_min,
            "grid_import_limit_w": eff_import_limit,
            "grid_export_limit_w": eff_export_limit,
        }
    )
    ctrl_cfg = load_control_config(control_cfg_path)
    created_utc = datetime.now(timezone.utc).isoformat()

    if req.mode == "replay":
        trace_df, trace_meta = _load_replay_trace(
            req.split, req.start_offset_steps, req.duration_steps
        )
        warmup_rows = int(trace_meta.get("warmup_rows", 0))
        faults_spec: list[dict[str, Any]] = []
        tasks_spec: list[dict[str, Any]] = []
        if req.enable_dr:
            tasks_spec = [
                {
                    "id": "pump_01",
                    "name": "Illustrative Water Pump (Simulated)",
                    "power_w": 30.0,
                    "energy_wh": 60.0,
                    "earliest_step": 60,
                    "deadline_step": min(max(180, req.duration_steps - 10), 420),
                    "priority": "flexible",
                    "interruptible": True,
                    "illustrative": True,
                }
            ]
    else:
        scen_name = req.scenario_name or "cloud_ramp"
        parsed_start: datetime | None = None
        if req.start_time_utc:
            try:
                ps = datetime.fromisoformat(req.start_time_utc.replace("Z", "+00:00"))
                parsed_start = (
                    ps.astimezone(timezone.utc) if ps.tzinfo else ps.replace(tzinfo=timezone.utc)
                )
            except Exception:
                parsed_start = None
        trace_df, trace_meta = generate_scenario(
            scen_name,
            duration_steps=req.duration_steps,
            seed=req.seed,
            start_time_utc=parsed_start,
            step_seconds=int(plant_cfg.step_seconds),
            latitude_deg=req.latitude_deg,
            longitude_deg=req.longitude_deg,
            pv_capacity_w=req.pv_capacity_w,
            cloud_coverage_pct=req.cloud_coverage_pct,
            cloud_density=req.cloud_density,
            wind_speed_ms=req.wind_speed_ms,
            wind_direction_deg=req.wind_direction_deg,
            ambient_temp_c=req.ambient_temp_c,
            base_load_w=req.base_load_w,
            irradiance_override_wm2=req.irradiance_override_wm2,
        )
        warmup_rows = 0
        faults_spec = list(trace_meta.get("faults", []))
        tasks_spec = list(trace_meta.get("tasks", [])) if req.enable_dr else []
        if (
            req.grid_mode == "scenario"
            and req.grid_import_limit_w is None
            and trace_meta.get("grid_import_limit_w") is not None
        ):
            plant_cfg = PlantConfig(
                **{
                    **plant_cfg.model_dump(),
                    "grid_import_limit_w": float(trace_meta["grid_import_limit_w"]),
                }
            )

    eval_len = len(trace_df) - warmup_rows
    if eval_len <= 0:
        raise ValueError("Trace evaluation window is empty.")

    eval_slice = trace_df.iloc[warmup_rows:].reset_index(drop=True)
    if faults_spec:
        corrupted_eval, truth_is_fault = inject_faults(eval_slice, faults_spec)
    else:
        corrupted_eval = eval_slice.copy()
        corrupted_eval["injected_timestamp_utc"] = corrupted_eval["timestamp_utc"]
        corrupted_eval["injected_pv_w"] = corrupted_eval["pv_w"].astype(float)
        corrupted_eval["injected_load_w"] = corrupted_eval["load_w"].astype(float)
        corrupted_eval["injected_battery_bias_wh"] = 0.0
        corrupted_eval["injected_fault_type"] = "none"
        truth_is_fault = np.zeros(eval_len, dtype=bool)

    bundle = model_bundle if model_bundle is not None else load_model_bundle("models")
    use_real_fc = req.mode == "replay" and bundle.get("available", False)
    pre_fc = (
        _precompute_model_forecasts(trace_df, bundle, plant_cfg.horizon_steps)
        if use_real_fc
        else None
    )
    error_blocks = (
        bundle.get("error_blocks")
        if (bundle.get("available") and bundle.get("error_blocks") is not None)
        else build_synthetic_error_blocks(plant_cfg.horizon_steps, n_blocks=200, seed=req.seed)
    )
    regime_blocks = bundle.get("regime_blocks") if bundle.get("available") else None
    error_block_source = (
        bundle["registry"].get("error_blocks", {}).get("source_models", "calibration")
        if (bundle.get("available") and bundle.get("error_blocks") is not None)
        else "synthetic_ar1_placeholder"
    )

    if store is not None:
        store.upsert(
            {
                "run_id": run_id,
                "status": "running",
                "mode": req.mode,
                "controller": req.controller,
                "agent_mode": req.agent_mode,
                "scenario_name": req.scenario_name
                if req.mode == "scenario"
                else f"replay:{req.split}",
                "seed": req.seed,
                "created_utc": created_utc,
                "total_steps": eval_len,
                "completed_steps": 0,
                "output_dir": str(final_dir).replace("\\", "/"),
            }
        )

    scheduler = (
        FlexibleLoadScheduler(tasks_spec, step_seconds=plant_cfg.step_seconds, policy="predictive")
        if tasks_spec
        else None
    )
    coordinator = Coordinator(plant_cfg, ctrl_cfg, scheduler=scheduler)
    fault_mon = FaultQualityMonitor(ctrl_cfg.fault_tolerance, plant_cfg)
    rng = np.random.default_rng(req.seed)

    t0 = pd.to_datetime(corrupted_eval["timestamp_utc"].iloc[0], utc=True).to_pydatetime()
    init_pv = float(eval_slice["pv_w"].iloc[0])
    init_ld = float(eval_slice["load_w"].iloc[0])
    plant_state = PlantState(
        run_id=run_id,
        step=0,
        time_utc=t0,
        battery_wh=plant_cfg.initial_energy_wh,
        previous_grid_w=init_ld - init_pv,
    )
    fault_mon.record_expected_battery_wh(plant_state.battery_wh)

    pv_arr = eval_slice["pv_w"].to_numpy(dtype=np.float64)
    ld_arr = eval_slice["load_w"].to_numpy(dtype=np.float64)
    rows: list[dict[str, Any]] = []
    detected_faults: list[bool] = []
    stopped_early = False

    try:
        cum_pv_wh = 0.0
        cum_load_wh = 0.0
        cum_grid_imp_wh = 0.0
        cum_grid_exp_wh = 0.0
        cum_throughput_wh = 0.0
        dt_h = plant_cfg.step_seconds / 3600.0
        terminal_target_wh = (
            req.terminal_target_soc * plant_cfg.capacity_wh
            if req.terminal_target_soc is not None
            else None
        )
        replay_lat = 39.1434
        replay_lon = -77.2014

        for i in range(eval_len):
            if stop_event is not None and stop_event.is_set():
                stopped_early = True
                break
            while pause_event is not None and pause_event.is_set():
                if stop_event is not None and stop_event.is_set():
                    stopped_early = True
                    break
                time.sleep(0.05)
            if stopped_early:
                break

            exp_ts = pd.to_datetime(
                corrupted_eval["timestamp_utc"].iloc[i], utc=True
            ).to_pydatetime()
            obs_ts = pd.to_datetime(
                corrupted_eval["injected_timestamp_utc"].iloc[i], utc=True
            ).to_pydatetime()
            obs_pv = corrupted_eval["injected_pv_w"].iloc[i]
            obs_ld = corrupted_eval["injected_load_w"].iloc[i]
            obs_pv_val = None if pd.isna(obs_pv) else float(obs_pv)
            obs_ld_val = None if pd.isna(obs_ld) else float(obs_ld)
            bat_bias = float(corrupted_eval["injected_battery_bias_wh"].iloc[i])
            obs_bat_wh = plant_state.battery_wh + bat_bias

            true_pv = float(pv_arr[i])
            true_ld = float(ld_arr[i])
            imp_lim_raw = corrupted_eval["grid_import_limit_w"].iloc[i]
            imp_lim = plant_cfg.grid_import_limit_w if pd.isna(imp_lim_raw) else float(imp_lim_raw)
            if imp_lim is not None and plant_cfg.grid_import_limit_w is not None:
                imp_lim = min(imp_lim, plant_cfg.grid_import_limit_w)

            f_rep = fault_mon.validate(
                run_id=run_id,
                step=i,
                observed_time_utc=obs_ts,
                expected_time_utc=exp_ts,
                pv_w=obs_pv_val,
                load_w=obs_ld_val,
                battery_wh=obs_bat_wh,
                enabled=req.enable_fault_checks,
            )
            detected_faults.append(bool(f_rep.fault_flags))

            ctrl_pv = (
                obs_pv_val
                if (f_rep.channel_quality.get("pv_w") == "valid" and obs_pv_val is not None)
                else true_pv
                if not req.enable_fault_checks
                else float(rows[-1]["pv_w"] if rows else 0.0)
            )
            ctrl_ld = (
                obs_ld_val
                if (f_rep.channel_quality.get("load_w") == "valid" and obs_ld_val is not None)
                else true_ld
                if not req.enable_fault_checks
                else float(rows[-1]["load_w"] if rows else 0.0)
            )
            ctrl_bat = (
                obs_bat_wh
                if (f_rep.channel_quality.get("battery_wh") == "valid")
                else plant_state.battery_wh
            )

            if pre_fc is not None:
                pv_pt, pv_lo, pv_hi, ld_pt, ld_lo, ld_hi, vers = pre_fc
                ai = warmup_rows + i
                pv_fc = ForecastMessage(
                    v=1,
                    run_id=run_id,
                    step=i,
                    issue_step=i,
                    issue_time_utc=exp_ts,
                    horizon_steps=plant_cfg.horizon_steps,
                    target="pv_w",
                    point_w=[float(x) for x in pv_pt[ai]],
                    lower_w=[float(x) for x in pv_lo[ai]],
                    upper_w=[float(x) for x in pv_hi[ai]],
                    model_version=vers["pv_w"],
                    quality="degraded" if f_rep.degraded_mode else "valid",
                )
                load_fc = ForecastMessage(
                    v=1,
                    run_id=run_id,
                    step=i,
                    issue_step=i,
                    issue_time_utc=exp_ts,
                    horizon_steps=plant_cfg.horizon_steps,
                    target="load_w",
                    point_w=[float(x) for x in ld_pt[ai]],
                    lower_w=[float(x) for x in ld_lo[ai]],
                    upper_w=[float(x) for x in ld_hi[ai]],
                    model_version=vers["load_w"],
                    quality="degraded" if f_rep.degraded_mode else "valid",
                )
            else:
                pv_fc = _make_naive_forecast_msg(
                    run_id=run_id,
                    step=i,
                    time_utc=exp_ts,
                    target="pv_w",
                    series=pv_arr,
                    horizon_steps=plant_cfg.horizon_steps,
                    rng=rng,
                )
                load_fc = _make_naive_forecast_msg(
                    run_id=run_id,
                    step=i,
                    time_utc=exp_ts,
                    target="load_w",
                    series=ld_arr,
                    horizon_steps=plant_cfg.horizon_steps,
                    rng=rng,
                )

            sim_agent_fail = (
                "forecast"
                if str(corrupted_eval["injected_fault_type"].iloc[i]) == "agent_timeout"
                else None
            )
            if req.agent_mode == "coordinated":
                outcome = coordinator.step(
                    run_id=run_id,
                    step=i,
                    timestamp_utc=exp_ts,
                    controller_name=req.controller,
                    battery_wh=ctrl_bat,
                    pv_now_w=ctrl_pv,
                    load_now_w=ctrl_ld,
                    previous_grid_w=plant_state.previous_grid_w,
                    fault_report=f_rep,
                    pv_fc=pv_fc,
                    load_fc=load_fc,
                    error_blocks=error_blocks,
                    regime_blocks=regime_blocks,
                    grid_import_cap_w=imp_lim,
                    simulate_agent_failure=sim_agent_fail,
                    error_block_mode_override=req.error_block_mode,
                    enable_reserve_check_override=req.enable_reserve_check,
                    reserve_percentile_override=req.reserve_percentile,
                    remaining_budget_wh=(
                        max(0.0, req.throughput_budget_wh - cum_throughput_wh)
                        if req.throughput_budget_wh is not None
                        else None
                    ),
                    initial_budget_wh=req.throughput_budget_wh,
                    terminal_target_wh=terminal_target_wh,
                    rng=rng,
                )
                req_b_w = outcome.command.requested_b_w
                reason = outcome.command.reason
                status = outcome.command.status
                flex_w = outcome.active_flexible_load_w
                active_ids = outcome.active_task_ids
                deferred_ids = outcome.deferred_task_ids
                def_det = outcome.deficit_detected
                def_peak = outcome.deficit_peak_w
                def_dur = outcome.deficit_duration_min
                def_wh = outcome.deficit_energy_wh
                dis_res = outcome.discharge_reserve_wh
                ch_head = outcome.charge_headroom_wh
                res_conf = outcome.reserve_conflict
                lat_ms = outcome.latency_ms
                rejected = outcome.rejected_messages
            else:
                t_c0 = time.perf_counter()
                h_fc = min(len(pv_fc.point_w), len(load_fc.point_w))
                net_fc = [load_fc.point_w[k] - pv_fc.point_w[k] for k in range(h_fc)]
                unc_hw = [
                    0.5
                    * (
                        (load_fc.upper_w[k] - load_fc.lower_w[k])
                        + (pv_fc.upper_w[k] - pv_fc.lower_w[k])
                    )
                    for k in range(h_fc)
                ]
                if f_rep.fallback_recommended:
                    if f_rep.fallback_reason == "zero_battery":
                        req_b_w, reason, status = 0.0, "central_fault_zero_battery", "fallback"
                        dis_res, ch_head, res_conf = 0.0, 0.0, False
                    else:
                        dec = compute_decision(
                            "reactive_ramp",
                            battery_wh=ctrl_bat,
                            net_demand_now_w=ctrl_ld - ctrl_pv,
                            previous_grid_w=plant_state.previous_grid_w,
                            cfg=plant_cfg,
                            ctrl_cfg=ctrl_cfg,
                        )
                        req_b_w, reason, status = (
                            dec.requested_b_w,
                            "central_fault_reactive",
                            "fallback",
                        )
                        dis_res, ch_head, res_conf = 0.0, 0.0, False
                else:
                    dec = compute_decision(
                        req.controller,
                        battery_wh=ctrl_bat,
                        net_demand_now_w=ctrl_ld - ctrl_pv,
                        previous_grid_w=plant_state.previous_grid_w,
                        cfg=plant_cfg,
                        ctrl_cfg=ctrl_cfg,
                        net_forecast_w=net_fc,
                        uncertainty_half_width_w=unc_hw,
                        error_blocks=error_blocks,
                        regime_blocks=regime_blocks,
                        pv_now_w=ctrl_pv,
                        forecast_stale=False,
                        error_block_mode_override=req.error_block_mode,
                        enable_reserve_check_override=req.enable_reserve_check,
                        reserve_percentile_override=req.reserve_percentile,
                        remaining_budget_wh=(
                            max(0.0, req.throughput_budget_wh - cum_throughput_wh)
                            if req.throughput_budget_wh is not None
                            else None
                        ),
                        initial_budget_wh=req.throughput_budget_wh,
                        terminal_target_wh=terminal_target_wh,
                        rng=rng,
                    )
                    req_b_w, reason, status = dec.requested_b_w, f"central:{dec.reason}", dec.status
                    dis_res, ch_head, res_conf = (
                        dec.discharge_reserve_wh,
                        dec.charge_headroom_wh,
                        dec.reserve_conflict,
                    )
                flex_w = 0.0
                active_ids, deferred_ids = [], []
                def_det, def_peak, def_dur, def_wh = False, 0.0, 0, 0.0
                lat_ms = (time.perf_counter() - t_c0) * 1000.0
                rejected = []

            plant_state_in = PlantState(
                run_id=run_id,
                step=i,
                time_utc=exp_ts,
                battery_wh=plant_state.battery_wh,
                previous_grid_w=plant_state.previous_grid_w,
            )
            extra_flags = list(f_rep.fault_flags)
            if req.throughput_budget_wh is not None and req.controller != "no_battery":
                rem_b_wh = max(0.0, req.throughput_budget_wh - cum_throughput_wh)
                max_b_budget = rem_b_wh / dt_h
                if abs(req_b_w) > max_b_budget + 1e-9:
                    req_b_w = max(-max_b_budget, min(max_b_budget, req_b_w))
                    extra_flags.append("throughput_budget_clamped")
                    status = "fallback"

            next_ps, p_res = step_plant(
                plant_state_in,
                pv_w=true_pv,
                load_w=true_ld,
                requested_b_w=req_b_w,
                cfg=plant_cfg,
                flexible_load_w=flex_w,
                grid_import_limit_w=0.0 if req.grid_mode == "disconnected" else imp_lim,
                grid_export_limit_w=0.0
                if req.grid_mode == "disconnected"
                else plant_cfg.grid_export_limit_w,
                extra_flags=extra_flags,
            )
            cum_throughput_wh += abs(p_res.applied_b_w) * dt_h
            plant_state = PlantState(
                run_id=run_id,
                step=next_ps.step,
                time_utc=exp_ts + timedelta(seconds=plant_cfg.step_seconds),
                battery_wh=next_ps.battery_wh,
                previous_grid_w=next_ps.previous_grid_w,
            )
            fault_mon.record_expected_battery_wh(plant_state.battery_wh)

            if scheduler is not None and active_ids:
                served_frac = 1.0
                if p_res.unserved_load_w > 1e-6 and flex_w > 1e-6:
                    served_frac = max(0.0, 1.0 - min(flex_w, p_res.unserved_load_w) / flex_w)
                scheduler.commit_service(active_ids, served_fraction=served_frac)

            def _opt_float(col: str, _idx: int = i) -> float | None:
                if col not in corrupted_eval.columns:
                    return None
                val = corrupted_eval[col].iloc[_idx]
                if pd.isna(val):
                    return None
                fval = float(val)
                return round(fval, 3) if math.isfinite(fval) else None

            if req.mode == "replay":
                sp_pos = solar_position(replay_lat, replay_lon, exp_ts)
                sol_elev: float | None = sp_pos.elevation_deg
                sol_az: float | None = sp_pos.azimuth_deg
                wx_src = "nist_observed"
            else:
                sol_elev = _opt_float("solar_elevation_deg")
                sol_az = _opt_float("solar_azimuth_deg")
                wx_src = str(trace_meta.get("weather_source", "synthetic_weather_model"))

            cum_pv_wh += p_res.pv_w * dt_h
            cum_load_wh += p_res.load_w * dt_h
            if p_res.grid_w > 0.0:
                cum_grid_imp_wh += p_res.grid_w * dt_h
            else:
                cum_grid_exp_wh += -p_res.grid_w * dt_h

            row = {
                "step": i,
                "time_utc": exp_ts.isoformat(),
                "pv_w": round(p_res.pv_w, 4),
                "pv_used_w": round(p_res.pv_used_w, 4),
                "curtailment_w": round(p_res.curtailment_w, 4),
                "load_w": round(p_res.load_w, 4),
                "critical_load_w": round(p_res.critical_load_w, 4),
                "flexible_load_w": round(p_res.flexible_load_w, 4),
                "unserved_load_w": round(p_res.unserved_load_w, 4),
                "critical_interrupted_w": round(p_res.critical_interrupted_w, 4),
                "net_demand_w": round(p_res.net_demand_w, 4),
                "battery_wh_before": round(p_res.battery_wh_before, 4),
                "battery_wh_after": round(p_res.battery_wh_after, 4),
                "soc_after": round(p_res.soc_after, 5),
                "requested_b_w": round(p_res.requested_b_w, 4),
                "applied_b_w": round(p_res.applied_b_w, 4),
                "grid_w": round(p_res.grid_w, 4),
                "grid_ramp_w": round(p_res.grid_ramp_w, 4),
                "ramp_exceedance_w": round(p_res.ramp_exceedance_w, 4),
                "ramp_feasible_intersection_empty": bool(p_res.ramp_feasible_intersection_empty),
                "clipped": bool(p_res.clipped),
                "energy_balance_error_w": p_res.energy_balance_error_w,
                "pv_fc_h1_w": round(pv_fc.point_w[0], 3),
                "pv_fc_h1_lo_w": round(pv_fc.lower_w[0], 3),
                "pv_fc_h1_hi_w": round(pv_fc.upper_w[0], 3),
                "pv_fc_h5_w": round(pv_fc.point_w[min(4, len(pv_fc.point_w) - 1)], 3),
                "pv_fc_h15_w": round(pv_fc.point_w[min(14, len(pv_fc.point_w) - 1)], 3),
                "load_fc_h1_w": round(load_fc.point_w[0], 3),
                "load_fc_h1_lo_w": round(load_fc.lower_w[0], 3),
                "load_fc_h1_hi_w": round(load_fc.upper_w[0], 3),
                "load_fc_h5_w": round(load_fc.point_w[min(4, len(load_fc.point_w) - 1)], 3),
                "load_fc_h15_w": round(load_fc.point_w[min(14, len(load_fc.point_w) - 1)], 3),
                "irradiance_wm2": _opt_float("irradiance_wm2"),
                "ambient_temp_c": _opt_float("ambient_temp_c"),
                "wind_speed_ms": _opt_float("wind_speed_ms"),
                "wind_direction_deg": _opt_float("wind_direction_deg"),
                "cloud_coverage_pct": _opt_float("cloud_coverage_pct"),
                "cloud_density": _opt_float("cloud_density"),
                "solar_elevation_deg": sol_elev,
                "solar_azimuth_deg": sol_az,
                "weather_source": wx_src,
                "cumulative_pv_wh": round(cum_pv_wh, 4),
                "cumulative_load_wh": round(cum_load_wh, 4),
                "cumulative_grid_import_wh": round(cum_grid_imp_wh, 4),
                "cumulative_grid_export_wh": round(cum_grid_exp_wh, 4),
                "discharge_reserve_wh": round(dis_res, 4),
                "charge_headroom_wh": round(ch_head, 4),
                "reserve_conflict": bool(res_conf),
                "deficit_detected": bool(def_det),
                "deficit_peak_w": round(def_peak, 3),
                "deficit_duration_min": int(def_dur),
                "deficit_energy_wh": round(def_wh, 4),
                "active_tasks": ",".join(active_ids),
                "deferred_tasks": ",".join(deferred_ids),
                "quality": f_rep.overall_quality,
                "degraded_mode": bool(f_rep.degraded_mode),
                "recovery_streak": int(f_rep.recovery_streak),
                "fault_flags": ",".join(p_res.flags),
                "true_event_label": str(corrupted_eval["true_event_label"].iloc[i]),
                "injected_fault_type": str(corrupted_eval["injected_fault_type"].iloc[i]),
                "status": status,
                "reason": reason,
                "rejected_messages": ",".join(rejected),
                "latency_ms": round(lat_ms, 4),
                "controller": req.controller,
                "mode": req.mode,
                "model_pv_version": pv_fc.model_version,
                "model_load_version": load_fc.model_version,
            }
            rows.append(row)

            if on_step is not None:
                on_step(row)
            if req.replay_delay_ms > 0.0:
                time.sleep(req.replay_delay_ms / 1000.0)

        steps_df = pd.DataFrame(rows)
        metrics = control_metrics(
            steps_df,
            step_seconds=plant_cfg.step_seconds,
            ramp_limit_w_per_min=plant_cfg.ramp_limit_w_per_min,
            tariff_enabled=plant_cfg.tariff.enabled,
            import_rate_per_kwh=plant_cfg.tariff.import_rate_per_kwh,
            export_rate_per_kwh=plant_cfg.tariff.export_rate_per_kwh,
            currency=plant_cfg.tariff.currency,
        )
        if scheduler is not None:
            metrics["demand_response"] = scheduler.summary()

        genuine_change = (
            corrupted_eval["true_event_label"].iloc[: len(rows)].to_numpy() == "genuine_cloud_drop"
        )
        if faults_spec or genuine_change.any():
            metrics["fault_detection"] = fault_detection_metrics(
                truth_is_fault[: len(rows)],
                np.asarray(detected_faults, dtype=bool),
                genuine_change_mask=genuine_change,
            )

        finished_utc = datetime.now(timezone.utc).isoformat()
        run_status = "stopped" if stopped_early else "completed"
        manifest = {
            "run_id": run_id,
            "status": run_status,
            "mode": req.mode,
            "provenance_label": "historical_replay"
            if (req.mode == "replay" and not trace_meta.get("is_synthetic"))
            else "synthetic_scenario",
            "is_physical_digital_twin": False,
            "seed": req.seed,
            "created_utc": created_utc,
            "finished_utc": finished_utc,
            "wall_time_s": round(time.perf_counter() - t_wall0, 3),
            "controller": req.controller,
            "agent_mode": req.agent_mode,
            "scenario_name": req.scenario_name if req.mode == "scenario" else None,
            "split": req.split if req.mode == "replay" else None,
            "step_seconds": plant_cfg.step_seconds,
            "horizon_steps": plant_cfg.horizon_steps,
            "trace_meta": trace_meta,
            "error_block_source": error_block_source,
            "error_block_mode": req.error_block_mode,
            "enable_reserve_check": req.enable_reserve_check,
            "reserve_percentile": req.reserve_percentile,
            "enable_dr": req.enable_dr,
            "enable_fault_checks": req.enable_fault_checks,
            "plant_config": plant_cfg.model_dump(),
            "git_revision": get_git_revision(),
            "runtime_versions": get_runtime_versions(),
            "config_version": 1,
        }
        events_bundle = {
            "fault_events": fault_mon.events,
            "scheduler_events": scheduler.events if scheduler else [],
            "coordinator_events": coordinator.events,
        }

        tmp_dir = out_root / f".tmp_{run_id}_{uuid.uuid4().hex[:6]}"
        tmp_dir.mkdir(parents=True, exist_ok=True)
        steps_df.to_csv(tmp_dir / "steps.csv", index=False)
        (tmp_dir / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
        (tmp_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        (tmp_dir / "events.json").write_text(json.dumps(events_bundle, indent=2), encoding="utf-8")
        if final_dir.exists() and overwrite:
            shutil.rmtree(final_dir)
        tmp_dir.replace(final_dir)

        if store is not None:
            store.upsert(
                {
                    "run_id": run_id,
                    "status": run_status,
                    "mode": req.mode,
                    "controller": req.controller,
                    "agent_mode": req.agent_mode,
                    "scenario_name": req.scenario_name
                    if req.mode == "scenario"
                    else f"replay:{req.split}",
                    "seed": req.seed,
                    "created_utc": created_utc,
                    "finished_utc": finished_utc,
                    "total_steps": eval_len,
                    "completed_steps": len(rows),
                    "output_dir": str(final_dir).replace("\\", "/"),
                    "manifest_json": json.dumps(manifest),
                    "metrics_json": json.dumps(metrics),
                }
            )
        return {
            "run_id": run_id,
            "manifest": manifest,
            "metrics": metrics,
            "output_dir": str(final_dir),
        }

    except Exception as exc:
        if store is not None:
            store.upsert(
                {
                    "run_id": run_id,
                    "status": "failed",
                    "mode": req.mode,
                    "controller": req.controller,
                    "agent_mode": req.agent_mode,
                    "scenario_name": req.scenario_name,
                    "seed": req.seed,
                    "created_utc": created_utc,
                    "finished_utc": datetime.now(timezone.utc).isoformat(),
                    "total_steps": eval_len,
                    "completed_steps": len(rows),
                    "output_dir": str(final_dir).replace("\\", "/"),
                    "error_message": f"{type(exc).__name__}: {exc}",
                }
            )
        raise


def run_experiment_suite(
    scenarios_config_path: str | Path = "configs/scenarios.yaml",
    *,
    output_dir: str | Path = "experiments/manifests",
) -> dict[str, Any]:
    """Run full locked-test comparisons, daily paired statistics, DR/fault evaluations, and ablations."""
    cfg = load_yaml(scenarios_config_path)
    out_dir = Path(output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    bundle = load_model_bundle("models")
    store = RunStore()
    controllers = [
        "no_battery",
        "reactive_ramp",
        "fixed_reserve",
        "forecast_aware",
        "adaptive_reserve",
    ]
    n_days = int(cfg.get("comparison_days", 14))

    suite: dict[str, Any] = {
        "created_utc": datetime.now(timezone.utc).isoformat(),
        "git_revision": get_git_revision(),
        "controllers_compared": controllers,
        "historical_daily_comparison": {},
        "synthetic_scenario_comparison": {},
        "ablations": {},
        "demand_response_comparison": {},
        "fault_tolerance_evaluation": {},
        "agent_coordination_comparison": {},
    }

    print(
        f"\n[compare] Running {n_days}-day locked_test comparison across {len(controllers)} controllers...",
        flush=True,
    )
    daily_rows: list[dict[str, Any]] = []
    for d in range(n_days):
        offset = d * 1440
        for ctrl in controllers:
            rid = f"cmp_day{d:02d}_{ctrl}"
            try:
                res = execute_simulation_run(
                    RunCreateRequest(
                        run_id=rid,
                        mode="replay",
                        controller=ctrl,  # type: ignore[arg-type]
                        agent_mode="coordinated",
                        split="locked_test",
                        start_offset_steps=offset,
                        duration_steps=1440,
                        initial_soc=0.50,
                        seed=42,
                        enable_dr=False,
                    ),
                    model_bundle=bundle,
                    store=store,
                    overwrite=True,
                )
                m = res["metrics"]
                daily_rows.append(
                    {
                        "day": d,
                        "controller": ctrl,
                        "run_id": rid,
                        "start_utc": res["manifest"]["trace_meta"].get("split"),
                        "cumulative_ramp_exceedance_w": m["cumulative_ramp_exceedance_w"],
                        "ramp_violation_count": m["ramp_violation_count"],
                        "worst_ramp_w_per_step": m["worst_ramp_w_per_step"],
                        "battery_throughput_wh": m["battery_throughput_wh"],
                        "battery_energy_delta_wh": m["battery_energy_delta_wh"],
                        "grid_import_wh": m["grid_import_wh"],
                        "grid_export_wh": m["grid_export_wh"],
                        "unserved_demand_wh": m["unserved_demand_wh"],
                        "latency_mean_ms": m.get("latency_mean_ms", 0.0),
                        "reserve_conflict_steps": m["reserve_conflict_steps"],
                    }
                )
            except Exception as exc:
                print(f"[compare] Day {d} {ctrl} skipped: {exc}", flush=True)

    if daily_rows:
        daily_df = pd.DataFrame(daily_rows)
        daily_df.to_csv(out_dir / "daily_controller_comparison.csv", index=False)
        agg = {}
        for ctrl in controllers:
            sub = daily_df.loc[daily_df["controller"] == ctrl]
            if len(sub):
                agg[ctrl] = {
                    "days_evaluated": int(len(sub)),
                    "mean_cum_ramp_exc_w": round(
                        float(sub["cumulative_ramp_exceedance_w"].mean()), 2
                    ),
                    "std_cum_ramp_exc_w": round(
                        float(sub["cumulative_ramp_exceedance_w"].std(ddof=1))
                        if len(sub) > 1
                        else 0.0,
                        2,
                    ),
                    "mean_ramp_violations": round(float(sub["ramp_violation_count"].mean()), 2),
                    "mean_worst_ramp_w": round(float(sub["worst_ramp_w_per_step"].mean()), 2),
                    "mean_throughput_wh": round(float(sub["battery_throughput_wh"].mean()), 2),
                    "mean_terminal_delta_wh": round(
                        float(sub["battery_energy_delta_wh"].mean()), 2
                    ),
                    "mean_grid_import_wh": round(float(sub["grid_import_wh"].mean()), 2),
                    "mean_grid_export_wh": round(float(sub["grid_export_wh"].mean()), 2),
                    "mean_latency_ms": round(float(sub["latency_mean_ms"].mean()), 3),
                }
        suite["historical_daily_comparison"]["summary_by_controller"] = agg

        paired = {}
        ref = daily_df.loc[daily_df["controller"] == "reactive_ramp"].sort_values("day")
        for ctrl in ("fixed_reserve", "forecast_aware", "adaptive_reserve"):
            other = daily_df.loc[daily_df["controller"] == ctrl].sort_values("day")
            common = sorted(set(ref["day"]).intersection(set(other["day"])))
            if common:
                r_s = ref.set_index("day").loc[common]
                o_s = other.set_index("day").loc[common]
                paired[f"{ctrl}_vs_reactive_ramp"] = {
                    "cumulative_ramp_exceedance_w": paired_daily_summary(
                        r_s["cumulative_ramp_exceedance_w"].tolist(),
                        o_s["cumulative_ramp_exceedance_w"].tolist(),
                    ),
                    "battery_throughput_wh": paired_daily_summary(
                        r_s["battery_throughput_wh"].tolist(), o_s["battery_throughput_wh"].tolist()
                    ),
                }
        suite["historical_daily_comparison"]["paired_vs_reactive"] = paired

    print("[compare] Running synthetic scenario matrix...", flush=True)
    scen_list = [
        "cloud_ramp",
        "demand_spike",
        "low_soc_peak",
        "high_soc_surplus",
        "grid_outage_islanded",
    ]
    scen_summary: dict[str, dict[str, Any]] = {}
    for sn in scen_list:
        scen_summary[sn] = {}
        for ctrl in controllers:
            rid = f"scen_{sn}_{ctrl}"
            res = execute_simulation_run(
                RunCreateRequest(
                    run_id=rid,
                    mode="scenario",
                    scenario_name=sn,
                    controller=ctrl,  # type: ignore[arg-type]
                    agent_mode="coordinated",
                    seed=100,
                    duration_steps=480,
                    initial_soc=0.50
                    if sn not in ("low_soc_peak", "high_soc_surplus", "grid_outage_islanded")
                    else (
                        0.18 if sn == "low_soc_peak" else 0.82 if sn == "high_soc_surplus" else 0.65
                    ),
                    enable_dr=False,
                ),
                model_bundle=bundle,
                store=store,
                overwrite=True,
            )
            scen_summary[sn][ctrl] = res["metrics"]
    suite["synthetic_scenario_comparison"] = scen_summary

    print("[compare] Running adaptive-reserve ablations...", flush=True)
    ab_configs = [
        ("ordered_res_check_on", "ordered", True),
        ("iid_res_check_on", "iid", True),
        ("ordered_res_check_off", "ordered", False),
    ]
    for label, blk_mode, res_chk in ab_configs:
        res = execute_simulation_run(
            RunCreateRequest(
                run_id=f"ablation_{label}",
                mode="replay",
                controller="adaptive_reserve",
                agent_mode="coordinated",
                split="locked_test",
                start_offset_steps=0,
                duration_steps=1440,
                initial_soc=0.50,
                seed=42,
                error_block_mode=blk_mode,  # type: ignore[arg-type]
                enable_reserve_check=res_chk,
                enable_dr=False,
            ),
            model_bundle=bundle,
            store=store,
            overwrite=True,
        )
        suite["ablations"][label] = res["metrics"]

    print("[compare] Running demand-response scheduling comparison...", flush=True)
    for dr_scen in ("flexible_pump_beneficial", "flexible_pump_no_benefit"):
        df_s, meta_s = generate_scenario(dr_scen)
        plant_cfg = load_plant_config()
        if meta_s.get("grid_import_limit_w") is not None:
            plant_cfg = PlantConfig(
                **{
                    **plant_cfg.model_dump(),
                    "grid_import_limit_w": float(meta_s["grid_import_limit_w"]),
                }
            )
        pair_out: dict[str, Any] = {}
        for pol in ("immediate", "predictive"):
            sched = FlexibleLoadScheduler(
                meta_s["tasks"], step_seconds=plant_cfg.step_seconds, policy=pol
            )
            t0 = pd.to_datetime(df_s["timestamp_utc"].iloc[0], utc=True).to_pydatetime()
            ps = PlantState(
                run_id=f"dr_{dr_scen}_{pol}",
                step=0,
                time_utc=t0,
                battery_wh=plant_cfg.capacity_wh * meta_s["initial_soc"],
                previous_grid_w=0.0,
            )
            from microgrid.scheduling import detect_forecast_deficit

            unserved_wh = 0.0
            crit_int_wh = 0.0
            dt_h = plant_cfg.dt_h
            for i in range(len(df_s)):
                pv_now = float(df_s["pv_w"].iloc[i])
                ld_now = float(df_s["load_w"].iloc[i])
                h_end = min(len(df_s), i + 15)
                def_s = detect_forecast_deficit(
                    battery_wh=ps.battery_wh,
                    pv_point_w=df_s["pv_w"].iloc[i:h_end].tolist(),
                    load_point_w=df_s["load_w"].iloc[i:h_end].tolist(),
                    pv_lower_w=None,
                    load_upper_w=None,
                    cfg=plant_cfg,
                    grid_import_cap_w=meta_s.get("grid_import_limit_w"),
                )
                cap = float(meta_s.get("grid_import_limit_w") or 450.0)
                margin = (pv_now + cap + 150.0) - ld_now
                fw, act_ids, _, _ = sched.decide_step(
                    step=i,
                    net_demand_now_w=ld_now - pv_now,
                    available_margin_w=margin,
                    deficit=def_s,
                )
                dec = compute_decision(
                    "reactive_ramp",
                    battery_wh=ps.battery_wh,
                    net_demand_now_w=(ld_now + fw) - pv_now,
                    previous_grid_w=ps.previous_grid_w,
                    cfg=plant_cfg,
                    ctrl_cfg=load_control_config(),
                )
                ps, pr = step_plant(
                    ps,
                    pv_w=pv_now,
                    load_w=ld_now,
                    requested_b_w=dec.requested_b_w,
                    cfg=plant_cfg,
                    flexible_load_w=fw,
                    grid_import_limit_w=meta_s.get("grid_import_limit_w"),
                )
                unserved_wh += pr.unserved_load_w * dt_h
                crit_int_wh += pr.critical_interrupted_w * dt_h
                if act_ids:
                    frac = (
                        max(0.0, 1.0 - min(fw, pr.unserved_load_w) / max(fw, 1e-6))
                        if pr.unserved_load_w > 0
                        else 1.0
                    )
                    sched.commit_service(act_ids, served_fraction=frac)
            s_out = sched.summary()
            s_out["unserved_total_wh"] = round(unserved_wh, 4)
            s_out["critical_interrupted_wh"] = round(crit_int_wh, 4)
            pair_out[pol] = s_out
        suite["demand_response_comparison"][dr_scen] = pair_out

    print("[compare] Running fault-injection & genuine-cloud evaluations...", flush=True)
    for f_scen in ("fault_missing_pv", "fault_bias_stuck_stale", "genuine_cloud_vs_fault"):
        for checks_on in (True, False):
            rid = f"fault_{f_scen}_{'chkON' if checks_on else 'chkOFF'}"
            res = execute_simulation_run(
                RunCreateRequest(
                    run_id=rid,
                    mode="scenario",
                    scenario_name=f_scen,
                    controller="adaptive_reserve",
                    agent_mode="coordinated",
                    duration_steps=420 if f_scen == "fault_bias_stuck_stale" else 360,
                    enable_fault_checks=checks_on,
                    enable_dr=False,
                ),
                model_bundle=bundle,
                store=store,
                overwrite=True,
            )
            suite["fault_tolerance_evaluation"][rid] = {
                "scenario": f_scen,
                "fault_checks_enabled": checks_on,
                "energy": {
                    "cum_ramp_exc_w": res["metrics"]["cumulative_ramp_exceedance_w"],
                    "throughput_wh": res["metrics"]["battery_throughput_wh"],
                    "degraded_steps": res["metrics"]["degraded_steps"],
                    "fallback_steps": res["metrics"]["fallback_steps"],
                },
                "detection": res["metrics"].get("fault_detection"),
            }

    clean_tr, _ = generate_scenario("clear_solar", duration_steps=1440, seed=55)
    f_df, f_meta = generate_scenario("fault_bias_stuck_stale", duration_steps=420, seed=110)
    cor_df, truth_f = inject_faults(f_df, f_meta["faults"])
    if_res = isolation_forest_fault_ablation(
        clean_tr[["pv_w", "load_w"]].to_numpy(dtype=float),
        cor_df[["injected_pv_w", "injected_load_w"]].to_numpy(dtype=float),
        truth_f,
    )
    suite["fault_tolerance_evaluation"]["isolation_forest_ablation"] = if_res

    print("[compare] Running centralized vs coordinated agent comparison...", flush=True)
    for ag_mode in ("centralized", "coordinated"):
        res = execute_simulation_run(
            RunCreateRequest(
                run_id=f"agent_{ag_mode}_day00",
                mode="replay",
                controller="adaptive_reserve",
                agent_mode=ag_mode,  # type: ignore[arg-type]
                split="locked_test",
                start_offset_steps=0,
                duration_steps=1440,
                initial_soc=0.50,
                seed=42,
                enable_dr=False,
            ),
            model_bundle=bundle,
            store=store,
            overwrite=True,
        )
        suite["agent_coordination_comparison"][ag_mode] = res["metrics"]

    out_json = out_dir / "experiment_suite_summary.json"
    out_json.write_text(json.dumps(suite, indent=2), encoding="utf-8")
    print(f"[compare] Saved full suite summary to {out_json}", flush=True)
    return suite
