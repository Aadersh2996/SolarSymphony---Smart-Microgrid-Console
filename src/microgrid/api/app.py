"""SolarSymphony local FastAPI backend with REST, SSE, and WebSocket streaming.

Binds to 127.0.0.1 by default. Validates all payloads strictly (422), returns 404 for unknown
runs, and 409 for conflicting run state or concurrency limits.
"""

from __future__ import annotations

import asyncio
import json
import os
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse

from microgrid import __schema_version__, __version__
from microgrid.config import get_runtime_versions
from microgrid.contracts import RunCreateRequest
from microgrid.control import controller_metadata
from microgrid.experiments import RunStore, execute_simulation_run
from microgrid.forecast.models import load_model_bundle
from microgrid.plant.scenarios import list_scenarios
from microgrid.plant.weather import LOCATION_PRESETS
from microgrid.transport.serial_adapter import ESP32SerialAdapter

MAX_CONCURRENT_RUNS = int(os.environ.get("SOLARSYMPHONY_MAX_CONCURRENT_RUNS", "2"))
REPORTS_RUNS_DIR = Path(os.environ.get("SOLARSYMPHONY_REPORTS_DIR", "reports")) / "runs"

app = FastAPI(
    title="SolarSymphony Local API",
    version=__version__,
    description=(
        "Local-first REST + SSE/WebSocket API for SolarSymphony: "
        "Renewable Energy Forecasting & Smart Grid Balancing."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "http://127.0.0.1:4173",
        "http://localhost:4173",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


class _ActiveRunHandle:
    def __init__(self, run_id: str, total_steps: int) -> None:
        self.run_id = run_id
        self.total_steps = total_steps
        self.stop_event = threading.Event()
        self.pause_event = threading.Event()
        self.latest_step: dict[str, Any] | None = None
        self.completed_steps: int = 0
        self.status: str = "running"
        self.error: str | None = None
        self.thread: threading.Thread | None = None


_store = RunStore()
_active_lock = threading.Lock()
_active_runs: dict[str, _ActiveRunHandle] = {}
_model_bundle_cache: dict[str, Any] | None = None
_esp32_adapter = ESP32SerialAdapter(port=os.environ.get("SOLARSYMPHONY_ESP32_PORT") or None)


def _get_bundle() -> dict[str, Any]:
    global _model_bundle_cache
    if _model_bundle_cache is None:
        _model_bundle_cache = load_model_bundle("models")
    return _model_bundle_cache


def _error(status_code: int, code: str, message: str) -> HTTPException:
    return HTTPException(status_code=status_code, detail={"code": code, "message": message})


def _load_run_json(run_id: str, filename: str) -> dict[str, Any] | None:
    p = REPORTS_RUNS_DIR / run_id / filename
    if p.exists():
        return json.loads(p.read_text(encoding="utf-8"))
    return None


@app.get("/health")
def health() -> dict[str, Any]:
    with _active_lock:
        running = sum(1 for h in _active_runs.values() if h.status == "running")
    cuda_info: dict[str, Any] = {"available": False}
    try:
        import torch

        if torch.cuda.is_available():
            cuda_info = {
                "available": True,
                "device": torch.cuda.get_device_name(0),
                "cuda_version": torch.version.cuda,
            }
    except Exception:
        pass
    return {
        "status": "ok",
        "service": "SolarSymphony",
        "version": __version__,
        "schema_version": __schema_version__,
        "time_utc": datetime.now(timezone.utc).isoformat(),
        "active_runs": running,
        "max_concurrent_runs": MAX_CONCURRENT_RUNS,
        "controllers": controller_metadata(),
        "cuda": cuda_info,
        "esp32": _esp32_adapter.status(),
        "runtime": get_runtime_versions(),
    }


@app.get("/scenarios")
def get_scenarios() -> dict[str, Any]:
    return {"scenarios": list_scenarios(), "locations": LOCATION_PRESETS}


@app.get("/datasets")
def get_datasets() -> dict[str, Any]:
    manifests: list[dict[str, Any]] = []
    seen_keys: set[tuple[str, str]] = set()
    for p in sorted(Path("data/processed").glob("manifest.json")) + sorted(
        Path("data/manifests").glob("*.json")
    ):
        if p.exists() and p.name != "nist_inspection.json":
            try:
                data = json.loads(p.read_text(encoding="utf-8"))
                key = (str(data.get("dataset_name", p.stem)), str(data.get("portal_url", "")))
                if key in seen_keys:
                    continue
                seen_keys.add(key)
                data["_manifest_path"] = str(p).replace("\\", "/")
                manifests.append(data)
            except Exception:
                continue
    audit_path = Path("data/processed/audit_report.json")
    audit = json.loads(audit_path.read_text(encoding="utf-8")) if audit_path.exists() else None
    return {"manifests": manifests, "audit_report": audit}


@app.get("/models")
def get_models() -> dict[str, Any]:
    reg_path = Path("models/registry.json")
    if not reg_path.exists():
        return {"available": False, "registry": None}
    reg = json.loads(reg_path.read_text(encoding="utf-8"))
    curves: dict[str, Any] = {}
    for target in ("pv_w", "load_w", "net_demand_w"):
        lp = Path(f"experiments/logs/gru_{target}_training.jsonl")
        if lp.exists():
            curves[target] = [
                json.loads(line)
                for line in lp.read_text(encoding="utf-8").splitlines()
                if line.strip()
            ]
    return {"available": True, "registry": reg, "gru_training_curves": curves}


@app.get("/models/preview/{target}")
def get_model_preview(
    target: str, limit: int = Query(default=360, ge=30, le=2880)
) -> dict[str, Any]:
    if target not in ("pv_w", "load_w", "net_demand_w"):
        raise _error(422, "invalid_target", f"Unknown forecast target '{target}'.")
    npz_path = Path(f"models/test_preds_{target}.npz")
    if not npz_path.exists():
        raise _error(404, "predictions_not_found", f"Locked-test preview missing for '{target}'.")
    d = np.load(npz_path, allow_pickle=False)
    n = min(limit, len(d["timestamps_iso"]))
    out: dict[str, Any] = {
        "target": target,
        "model_name": str(d["model_name"]),
        "split": "locked_test",
        "rows": [],
    }
    ts = d["timestamps_iso"][:n]
    yt = d["y_true"][:n]
    yp = d["y_pred"][:n]
    yl = d["y_lower"][:n]
    yu = d["y_upper"][:n]
    for i in range(n):
        out["rows"].append(
            {
                "time_utc": str(ts[i]),
                "h1_true": round(float(yt[i, 0]), 2),
                "h1_pred": round(float(yp[i, 0]), 2),
                "h1_lo": round(float(yl[i, 0]), 2),
                "h1_hi": round(float(yu[i, 0]), 2),
                "h5_true": round(float(yt[i, 4]), 2),
                "h5_pred": round(float(yp[i, 4]), 2),
                "h5_lo": round(float(yl[i, 4]), 2),
                "h5_hi": round(float(yu[i, 4]), 2),
                "h15_true": round(float(yt[i, 14]), 2),
                "h15_pred": round(float(yp[i, 14]), 2),
                "h15_lo": round(float(yl[i, 14]), 2),
                "h15_hi": round(float(yu[i, 14]), 2),
            }
        )
    return out


@app.get("/experiments")
def get_experiments() -> dict[str, Any]:
    sum_path = Path("experiments/manifests/experiment_suite_summary.json")
    daily_path = Path("experiments/manifests/daily_controller_comparison.csv")
    summary = json.loads(sum_path.read_text(encoding="utf-8")) if sum_path.exists() else None
    daily = pd.read_csv(daily_path).to_dict(orient="records") if daily_path.exists() else []
    figs = (
        sorted(p.name for p in Path("reports/figures").glob("*.png"))
        if Path("reports/figures").exists()
        else []
    )
    return {"summary": summary, "daily_rows": daily, "figures": figs}


_val_lock = threading.Lock()
_val_running = False
_val_error: str | None = None


@app.get("/validation")
def get_validation() -> dict[str, Any]:
    sum_path = Path("experiments/validation/validation_summary.json")
    daily_path = Path("experiments/validation/daily_results.csv")
    fig_dir = Path("reports/validation/figures")
    summary = json.loads(sum_path.read_text(encoding="utf-8")) if sum_path.exists() else None
    daily = pd.read_csv(daily_path).to_dict(orient="records") if daily_path.exists() else []
    figs = sorted(p.name for p in fig_dir.glob("*.png")) if fig_dir.exists() else []
    with _val_lock:
        running = _val_running
        err = _val_error
    return {
        "available": summary is not None,
        "running": running,
        "last_error": err,
        "summary": summary,
        "daily_rows": daily,
        "figures": figs,
    }


@app.get("/validation/figures/{filename}")
def get_validation_figure(filename: str) -> FileResponse:
    if "/" in filename or "\\" in filename or ".." in filename or not filename.endswith(".png"):
        raise _error(422, "invalid_filename", "Invalid figure filename.")
    p = Path("reports/validation/figures") / filename
    if not p.exists():
        raise _error(404, "figure_not_found", f"Validation figure '{filename}' not found.")
    return FileResponse(str(p), media_type="image/png")


@app.post("/validation/run", status_code=202)
def trigger_validation_run(
    days: int = Query(default=14, ge=3, le=30),
    ramp_limit: float = Query(default=50.0, ge=10.0, le=200.0),
    budget_wh: float = Query(default=150.0, ge=25.0, le=1000.0),
) -> dict[str, Any]:
    global _val_running, _val_error
    with _val_lock:
        if _val_running:
            raise _error(
                409, "validation_running", "Conference validation run already in progress."
            )
        _val_running = True
        _val_error = None

    def _worker() -> None:
        global _val_running, _val_error
        try:
            from microgrid.experiments.validation import run_conference_validation

            run_conference_validation(
                eval_days=days,
                primary_ramp_w_per_min=ramp_limit,
                matched_budget_wh=budget_wh,
            )
        except Exception as exc:
            with _val_lock:
                _val_error = f"{type(exc).__name__}: {exc}"
        finally:
            with _val_lock:
                _val_running = False

    threading.Thread(target=_worker, daemon=True).start()
    return {"status": "started", "days": days, "ramp_limit": ramp_limit, "budget_wh": budget_wh}


@app.get("/figures/{filename}")
def get_figure(filename: str) -> FileResponse:
    if "/" in filename or "\\" in filename or ".." in filename:
        raise _error(422, "invalid_filename", "Invalid figure path.")
    p = Path("reports/figures") / filename
    if not p.exists():
        raise _error(404, "figure_not_found", f"Figure '{filename}' not found.")
    return FileResponse(p)


@app.get("/runs")
def list_runs(limit: int = Query(default=200, ge=1, le=500)) -> dict[str, Any]:
    records = _store.list_runs(limit=limit)
    out = []
    for r in records:
        with _active_lock:
            act = _active_runs.get(r["run_id"])
            status = act.status if act else r["status"]
            comp = act.completed_steps if act else r["completed_steps"]
        out.append(
            {
                "run_id": r["run_id"],
                "status": status,
                "mode": r["mode"],
                "controller": r["controller"],
                "agent_mode": r["agent_mode"],
                "scenario_name": r["scenario_name"],
                "seed": r["seed"],
                "created_utc": r["created_utc"],
                "finished_utc": r["finished_utc"],
                "total_steps": r["total_steps"],
                "completed_steps": comp,
            }
        )
    return {"runs": out}


@app.post("/runs", status_code=201)
def create_run(req: RunCreateRequest) -> dict[str, Any]:
    run_id = req.run_id or f"{req.mode}_{req.controller}_{uuid.uuid4().hex[:8]}"
    if _store.exists(run_id) or (REPORTS_RUNS_DIR / run_id).exists():
        raise _error(409, "run_exists", f"Run ID '{run_id}' already exists. Choose a new ID.")

    with _active_lock:
        active_cnt = sum(1 for h in _active_runs.values() if h.status == "running")
        if active_cnt >= MAX_CONCURRENT_RUNS:
            raise _error(
                409,
                "concurrency_limit",
                f"Maximum concurrent runs ({MAX_CONCURRENT_RUNS}) reached. Stop or wait for an active run.",
            )
        handle = _ActiveRunHandle(run_id=run_id, total_steps=req.duration_steps)
        _active_runs[run_id] = handle

    req_with_id = req.model_copy(update={"run_id": run_id})

    def _on_step(row: dict[str, Any]) -> None:
        handle.latest_step = row
        handle.completed_steps += 1

    def _worker() -> None:
        try:
            res = execute_simulation_run(
                req_with_id,
                model_bundle=_get_bundle(),
                store=_store,
                overwrite=False,
                on_step=_on_step,
                stop_event=handle.stop_event,
                pause_event=handle.pause_event,
            )
            handle.status = res["manifest"]["status"]
        except Exception as exc:
            handle.status = "failed"
            handle.error = f"{type(exc).__name__}: {exc}"

    t = threading.Thread(target=_worker, daemon=True, name=f"run-{run_id}")
    handle.thread = t
    t.start()
    return {"run_id": run_id, "status": "running", "mode": req.mode, "controller": req.controller}


@app.get("/runs/{run_id}")
def get_run(run_id: str) -> dict[str, Any]:
    with _active_lock:
        act = _active_runs.get(run_id)
    rec = _store.get(run_id)
    manifest = _load_run_json(run_id, "manifest.json")
    if act is None and rec is None and manifest is None:
        raise _error(404, "run_not_found", f"Run '{run_id}' does not exist.")
    return {
        "run_id": run_id,
        "status": act.status if act else (rec["status"] if rec else manifest["status"]),  # type: ignore[index]
        "completed_steps": act.completed_steps if act else (rec["completed_steps"] if rec else 0),
        "total_steps": act.total_steps if act else (rec["total_steps"] if rec else 0),
        "paused": bool(act.pause_event.is_set()) if act else False,
        "latest_step": act.latest_step if act else None,
        "error": act.error if act else (rec.get("error_message") if rec else None),
        "manifest": manifest,
    }


@app.get("/runs/{run_id}/series")
def get_run_series(
    run_id: str,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=1440, ge=1, le=5000),
) -> dict[str, Any]:
    csv_path = REPORTS_RUNS_DIR / run_id / "steps.csv"
    if not csv_path.exists():
        if run_id in _active_runs:
            lat = _active_runs[run_id].latest_step
            return {
                "run_id": run_id,
                "status": _active_runs[run_id].status,
                "total_rows": 1 if lat else 0,
                "rows": [lat] if lat else [],
            }
        raise _error(404, "run_not_found", f"Series for run '{run_id}' not found.")
    df = pd.read_csv(csv_path)
    total = len(df)
    sliced = df.iloc[offset : offset + limit].replace({np.nan: None})
    return {
        "run_id": run_id,
        "total_rows": int(total),
        "offset": offset,
        "limit": limit,
        "rows": sliced.to_dict(orient="records"),
    }


@app.get("/runs/{run_id}/metrics")
def get_run_metrics(run_id: str) -> dict[str, Any]:
    m = _load_run_json(run_id, "metrics.json")
    ev = _load_run_json(run_id, "events.json")
    if m is None:
        if run_id in _active_runs:
            return JSONResponse(
                status_code=409,
                content={"code": "run_in_progress", "message": f"Run '{run_id}' is still running."},
            )
        raise _error(404, "run_not_found", f"Metrics for run '{run_id}' not found.")
    return {"run_id": run_id, "metrics": m, "events": ev or {}}


@app.post("/runs/{run_id}/stop")
def stop_run(run_id: str) -> dict[str, Any]:
    with _active_lock:
        act = _active_runs.get(run_id)
    if act is None:
        if _store.exists(run_id):
            raise _error(409, "run_not_active", f"Run '{run_id}' is not actively running.")
        raise _error(404, "run_not_found", f"Run '{run_id}' does not exist.")
    act.stop_event.set()
    return {"run_id": run_id, "status": "stopping"}


@app.post("/runs/{run_id}/pause")
def pause_run(run_id: str) -> dict[str, Any]:
    with _active_lock:
        act = _active_runs.get(run_id)
    if act is None or act.status != "running":
        raise _error(409, "run_not_running", f"Run '{run_id}' is not running.")
    act.pause_event.set()
    return {"run_id": run_id, "paused": True}


@app.post("/runs/{run_id}/resume")
def resume_run(run_id: str) -> dict[str, Any]:
    with _active_lock:
        act = _active_runs.get(run_id)
    if act is None or act.status != "running":
        raise _error(409, "run_not_running", f"Run '{run_id}' is not running.")
    act.pause_event.clear()
    return {"run_id": run_id, "paused": False}


@app.post("/runs/{run_id}/scenario")
def apply_scenario_action(run_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    """Allow safe runtime control actions (pause, resume, stop) on an active run."""
    action = str(payload.get("action", "")).lower()
    if action == "pause":
        return pause_run(run_id)
    if action == "resume":
        return resume_run(run_id)
    if action == "stop":
        return stop_run(run_id)
    raise _error(
        422, "unsupported_action", f"Unsupported action '{action}'. Allowed: pause, resume, stop."
    )


@app.get("/runs/{run_id}/events")
async def stream_run_sse(run_id: str) -> StreamingResponse:
    async def _gen() -> Any:
        last_sent = -1
        for _ in range(600):
            with _active_lock:
                act = _active_runs.get(run_id)
            if act is None:
                if _store.exists(run_id):
                    yield f"data: {json.dumps({'run_id': run_id, 'status': 'completed'})}\n\n"
                else:
                    yield f"data: {json.dumps({'run_id': run_id, 'status': 'not_found'})}\n\n"
                break
            if act.completed_steps != last_sent and act.latest_step is not None:
                last_sent = act.completed_steps
                payload = {
                    "run_id": run_id,
                    "status": act.status,
                    "completed_steps": act.completed_steps,
                    "total_steps": act.total_steps,
                    "paused": act.pause_event.is_set(),
                    "step": act.latest_step,
                }
                yield f"data: {json.dumps(payload)}\n\n"
            if act.status in ("completed", "stopped", "failed"):
                yield f"data: {json.dumps({'run_id': run_id, 'status': act.status, 'completed_steps': act.completed_steps})}\n\n"
                break
            await asyncio.sleep(0.25)

    return StreamingResponse(_gen(), media_type="text/event-stream")


@app.websocket("/runs/{run_id}/ws")
async def ws_run_stream(websocket: WebSocket, run_id: str) -> None:
    await websocket.accept()
    last_sent = -1
    try:
        while True:
            with _active_lock:
                act = _active_runs.get(run_id)
            if act is None:
                await websocket.send_json(
                    {
                        "run_id": run_id,
                        "status": "completed" if _store.exists(run_id) else "not_found",
                    }
                )
                break
            if act.completed_steps != last_sent and act.latest_step is not None:
                last_sent = act.completed_steps
                await websocket.send_json(
                    {
                        "run_id": run_id,
                        "status": act.status,
                        "completed_steps": act.completed_steps,
                        "total_steps": act.total_steps,
                        "paused": act.pause_event.is_set(),
                        "step": act.latest_step,
                    }
                )
            if act.status in ("completed", "stopped", "failed"):
                await websocket.send_json(
                    {"run_id": run_id, "status": act.status, "completed_steps": act.completed_steps}
                )
                break
            await asyncio.sleep(0.25)
    except WebSocketDisconnect:
        return
