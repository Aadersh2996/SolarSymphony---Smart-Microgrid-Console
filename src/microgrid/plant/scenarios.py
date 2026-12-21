"""Deterministic, seeded synthetic scenario generator (clearly labelled synthetic)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import numpy as np
import pandas as pd

from microgrid.config import load_yaml


def _solar_bell(minutes_from_midnight: np.ndarray, peak_pv_w: float) -> np.ndarray:
    """Smooth synthetic clear-sky curve peaking at 12:30 local-like solar time."""
    sunrise = 6.0 * 60.0
    sunset = 18.5 * 60.0
    phase = (minutes_from_midnight % 1440.0 - sunrise) / (sunset - sunrise)
    inside = (phase > 0.0) & (phase < 1.0)
    out = np.zeros_like(minutes_from_midnight, dtype=float)
    out[inside] = peak_pv_w * np.power(np.sin(np.pi * phase[inside]), 1.35)
    return out


def _residential_load(
    minutes_from_midnight: np.ndarray,
    base_load_w: float,
    peak_load_w: float,
    rng: np.random.Generator,
) -> np.ndarray:
    """Synthetic dual-peak building load (morning + evening) with smooth AR(1) fluctuation."""
    tod_h = (minutes_from_midnight % 1440.0) / 60.0
    morning = 0.55 * np.exp(-0.5 * ((tod_h - 8.2) / 1.4) ** 2)
    evening = 0.95 * np.exp(-0.5 * ((tod_h - 19.0) / 2.1) ** 2)
    midday = 0.30 * np.exp(-0.5 * ((tod_h - 13.0) / 2.5) ** 2)
    shape = np.clip(morning + evening + midday, 0.0, 1.0)
    base = base_load_w + (peak_load_w - base_load_w) * shape

    n = len(minutes_from_midnight)
    noise = np.zeros(n, dtype=float)
    for i in range(1, n):
        noise[i] = 0.92 * noise[i - 1] + rng.normal(0.0, 6.0)
    return np.clip(base + noise, 10.0, None)


def _load_scenarios_yaml(path: str = "configs/scenarios.yaml") -> dict[str, Any]:
    raw = load_yaml(path)
    return raw.get("scenarios", {})


SCENARIO_REGISTRY: dict[str, dict[str, Any]] = {
    "clear_solar": {
        "label": "Clear High-Solar Day (Synthetic)",
        "duration_steps": 1440,
        "initial_soc": 0.50,
        "peak_pv_w": 420.0,
        "base_load_w": 180.0,
        "peak_load_w": 380.0,
        "seed": 101,
    },
    "cloud_ramp": {
        "label": "Cloud-Cover PV Ramp & Recovery (Synthetic)",
        "duration_steps": 720,
        "initial_soc": 0.55,
        "peak_pv_w": 420.0,
        "base_load_w": 220.0,
        "peak_load_w": 390.0,
        "cloud_events": [
            {"start": 240, "end": 290, "attenuation": 0.22},
            {"start": 420, "end": 455, "attenuation": 0.30},
        ],
        "seed": 102,
    },
    "demand_spike": {
        "label": "Unexpected Building Demand Spike (Synthetic)",
        "duration_steps": 720,
        "initial_soc": 0.50,
        "peak_pv_w": 360.0,
        "base_load_w": 170.0,
        "peak_load_w": 320.0,
        "spike_events": [
            {"start": 300, "end": 360, "added_load_w": 340.0},
            {"start": 510, "end": 540, "added_load_w": 280.0},
        ],
        "seed": 103,
    },
    "low_soc_peak": {
        "label": "Low Initial Battery SOC During Peak Demand (Synthetic)",
        "duration_steps": 480,
        "initial_soc": 0.18,
        "peak_pv_w": 180.0,
        "base_load_w": 260.0,
        "peak_load_w": 380.0,
        "spike_events": [{"start": 120, "end": 210, "added_load_w": 240.0}],
        "seed": 104,
    },
    "high_soc_surplus": {
        "label": "High Initial Battery SOC & PV Surplus (Synthetic)",
        "duration_steps": 480,
        "initial_soc": 0.82,
        "peak_pv_w": 480.0,
        "base_load_w": 110.0,
        "peak_load_w": 190.0,
        "seed": 105,
    },
    "grid_outage_islanded": {
        "label": "Simulated Grid Import Limit / Outage (Synthetic)",
        "duration_steps": 480,
        "initial_soc": 0.65,
        "peak_pv_w": 280.0,
        "base_load_w": 160.0,
        "peak_load_w": 250.0,
        "outage_events": [{"start": 180, "end": 270}],
        "seed": 106,
    },
    "flexible_pump_beneficial": {
        "label": "Flexible Water-Pumping Task — Viable Window (Illustrative, Synthetic)",
        "duration_steps": 480,
        "initial_soc": 0.35,
        "peak_pv_w": 380.0,
        "base_load_w": 200.0,
        "peak_load_w": 310.0,
        "grid_import_limit_w": 220.0,
        "cloud_events": [{"start": 60, "end": 180, "attenuation": 0.15}],
        "tasks": [
            {
                "id": "pump_01",
                "name": "Water Pump (Illustrative)",
                "power_w": 30.0,
                "energy_wh": 60.0,
                "earliest_step": 40,
                "deadline_step": 400,
                "priority": "flexible",
                "interruptible": True,
                "illustrative": True,
            }
        ],
        "seed": 107,
    },
    "flexible_pump_no_benefit": {
        "label": "Flexible Task — No Scheduling Benefit (Illustrative, Synthetic)",
        "duration_steps": 360,
        "initial_soc": 0.60,
        "peak_pv_w": 400.0,
        "base_load_w": 140.0,
        "peak_load_w": 210.0,
        "grid_import_limit_w": 400.0,
        "tasks": [
            {
                "id": "pump_tight_01",
                "name": "Tight-Window Pump (Illustrative)",
                "power_w": 30.0,
                "energy_wh": 60.0,
                "earliest_step": 30,
                "deadline_step": 150,
                "priority": "flexible",
                "interruptible": False,
                "illustrative": True,
            }
        ],
        "seed": 108,
    },
    "fault_missing_pv": {
        "label": "Fault Injection: Missing PV Samples (Synthetic)",
        "duration_steps": 360,
        "initial_soc": 0.50,
        "peak_pv_w": 380.0,
        "base_load_w": 190.0,
        "peak_load_w": 310.0,
        "faults": [
            {"type": "missing_pv", "start": 140, "duration": 5},
            {"type": "missing_pv", "start": 250, "duration": 4},
        ],
        "seed": 109,
    },
    "fault_bias_stuck_stale": {
        "label": "Fault Injection: Battery Bias, Stuck PV, Stale Timestamp & Spike (Synthetic)",
        "duration_steps": 420,
        "initial_soc": 0.50,
        "peak_pv_w": 360.0,
        "base_load_w": 200.0,
        "peak_load_w": 320.0,
        "faults": [
            {"type": "battery_bias", "start": 90, "duration": 15, "offset_wh": 95.0},
            {"type": "stuck_pv", "start": 170, "duration": 18},
            {"type": "stale_timestamp", "start": 250, "duration": 6, "lag_seconds": 600},
            {"type": "spike_pv", "start": 330, "duration": 2, "spike_w": 4500.0},
        ],
        "seed": 110,
    },
    "genuine_cloud_vs_fault": {
        "label": "Control Case: Genuine Rapid Cloud Drop (No Sensor Fault)",
        "duration_steps": 360,
        "initial_soc": 0.55,
        "peak_pv_w": 400.0,
        "base_load_w": 200.0,
        "peak_load_w": 300.0,
        "cloud_events": [{"start": 150, "end": 185, "attenuation": 0.10}],
        "faults": [],
        "seed": 111,
    },
}


def list_scenarios() -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for name, cfg in SCENARIO_REGISTRY.items():
        items.append(
            {
                "name": name,
                "label": cfg["label"],
                "mode": "scenario",
                "duration_steps": cfg["duration_steps"],
                "initial_soc": cfg["initial_soc"],
                "seed": cfg["seed"],
                "has_faults": bool(cfg.get("faults")),
                "has_tasks": bool(cfg.get("tasks")),
                "grid_import_limit_w": cfg.get("grid_import_limit_w"),
                "is_synthetic": True,
            }
        )
    return items


def generate_scenario(
    name: str,
    *,
    duration_steps: int | None = None,
    seed: int | None = None,
    start_time_utc: datetime | None = None,
    step_seconds: int = 60,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Generate a reproducible synthetic trace and scenario metadata.

    Columns returned:
        timestamp_utc, step, pv_w, load_w, grid_import_limit_w, is_outage,
        true_event_label, quality
    Note: `faults` metadata is returned separately so detector inputs never receive labels.
    """
    if name not in SCENARIO_REGISTRY:
        raise KeyError(f"Unknown scenario '{name}'. Available: {sorted(SCENARIO_REGISTRY)}")
    spec = dict(SCENARIO_REGISTRY[name])
    n = int(duration_steps if duration_steps is not None else spec["duration_steps"])
    eff_seed = int(seed if seed is not None else spec["seed"])
    rng = np.random.default_rng(eff_seed)

    # Start daytime scenarios at 06:30 UTC-like synthetic clock so solar generation is visible
    base_ts = start_time_utc or datetime(2026, 6, 1, 6, 30, 0, tzinfo=timezone.utc)
    if name == "clear_solar":
        base_ts = start_time_utc or datetime(2026, 6, 1, 0, 0, 0, tzinfo=timezone.utc)
        start_min = 0.0
    else:
        start_min = base_ts.hour * 60.0 + base_ts.minute

    minutes = start_min + np.arange(n, dtype=float) * (step_seconds / 60.0)
    pv = _solar_bell(minutes, float(spec.get("peak_pv_w", 380.0)))
    # Add realistic slight atmospheric ripple during daylight
    ripple = np.zeros(n, dtype=float)
    for i in range(1, n):
        ripple[i] = 0.88 * ripple[i - 1] + rng.normal(0.0, 2.5)
    pv = np.where(pv > 5.0, np.clip(pv + ripple, 0.0, None), 0.0)

    load = _residential_load(
        minutes,
        float(spec.get("base_load_w", 180.0)),
        float(spec.get("peak_load_w", 340.0)),
        rng,
    )

    event_labels = np.array(["normal"] * n, dtype=object)

    for cloud in spec.get("cloud_events", []):
        s, e = max(0, int(cloud["start"])), min(n, int(cloud["end"]))
        atten = float(cloud["attenuation"])
        if e > s:
            ramp_len = min(5, max(1, (e - s) // 5))
            envelope = np.full(e - s, atten, dtype=float)
            envelope[:ramp_len] = np.linspace(1.0, atten, ramp_len)
            envelope[-ramp_len:] = np.linspace(atten, 1.0, ramp_len)
            pv[s:e] *= envelope
            event_labels[s:e] = "genuine_cloud_drop"

    for spk in spec.get("spike_events", []):
        s, e = max(0, int(spk["start"])), min(n, int(spk["end"]))
        if e > s:
            load[s:e] += float(spk["added_load_w"])
            event_labels[s:e] = "demand_spike"

    is_outage = np.zeros(n, dtype=bool)
    imp_lim_val = spec.get("grid_import_limit_w")
    grid_import_limit = np.full(n, np.nan if imp_lim_val is None else float(imp_lim_val))
    for out in spec.get("outage_events", []):
        s, e = max(0, int(out["start"])), min(n, int(out["end"]))
        if e > s:
            is_outage[s:e] = True
            grid_import_limit[s:e] = 0.0
            event_labels[s:e] = "simulated_grid_outage"

    timestamps = [base_ts + timedelta(seconds=i * step_seconds) for i in range(n)]
    df = pd.DataFrame(
        {
            "timestamp_utc": pd.to_datetime(timestamps, utc=True),
            "step": np.arange(n, dtype=int),
            "pv_w": np.round(pv, 4),
            "load_w": np.round(load, 4),
            "grid_import_limit_w": grid_import_limit,
            "is_outage": is_outage,
            "true_event_label": event_labels,
            "quality": "valid",
        }
    )

    meta = {
        "name": name,
        "label": spec["label"],
        "mode": "scenario",
        "is_synthetic": True,
        "seed": eff_seed,
        "duration_steps": n,
        "initial_soc": float(spec.get("initial_soc", 0.50)),
        "grid_import_limit_w": imp_lim_val,
        "tasks": spec.get("tasks", []),
        "faults": spec.get("faults", []),
        "cloud_events": spec.get("cloud_events", []),
    }
    return df, meta


def load_scenario_from_yaml(name: str, path: str = "configs/scenarios.yaml") -> dict[str, Any]:
    all_cfg = _load_scenarios_yaml(path)
    if name in all_cfg:
        return all_cfg[name]
    if name in SCENARIO_REGISTRY:
        return SCENARIO_REGISTRY[name]
    raise KeyError(f"Scenario not found: {name}")
