"""Deterministic, seeded synthetic scenario generator (clearly labelled synthetic)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import numpy as np
import pandas as pd

from microgrid.config import load_yaml
from microgrid.plant.weather import irradiance_to_pv_w, synthesize_weather_series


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
    latitude_deg: float | None = None,
    longitude_deg: float | None = None,
    pv_capacity_w: float | None = None,
    cloud_coverage_pct: float | None = None,
    cloud_density: float | None = None,
    wind_speed_ms: float | None = None,
    wind_direction_deg: float | None = None,
    ambient_temp_c: float | None = None,
    base_load_w: float | None = None,
    irradiance_override_wm2: float | None = None,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    if name not in SCENARIO_REGISTRY:
        raise KeyError(f"Unknown scenario '{name}'. Available: {sorted(SCENARIO_REGISTRY)}")
    spec = dict(SCENARIO_REGISTRY[name])
    n = int(duration_steps if duration_steps is not None else spec["duration_steps"])
    eff_seed = int(seed if seed is not None else spec["seed"])
    rng = np.random.default_rng(eff_seed)

    base_ts = start_time_utc or datetime(2026, 6, 1, 6, 30, 0, tzinfo=timezone.utc)
    if name == "clear_solar" and start_time_utc is None:
        base_ts = datetime(2026, 6, 1, 0, 0, 0, tzinfo=timezone.utc)
        start_min = 0.0
    else:
        start_min = base_ts.hour * 60.0 + base_ts.minute

    timestamps = [base_ts + timedelta(seconds=i * step_seconds) for i in range(n)]
    has_env_override = any(
        v is not None
        for v in (
            latitude_deg,
            longitude_deg,
            pv_capacity_w,
            cloud_coverage_pct,
            cloud_density,
            wind_speed_ms,
            wind_direction_deg,
            ambient_temp_c,
            irradiance_override_wm2,
        )
    )

    lat = float(latitude_deg if latitude_deg is not None else 13.0827)
    lon = float(longitude_deg if longitude_deg is not None else 80.2707)
    default_cloud = 12.0 if name == "clear_solar" else 42.0 if spec.get("cloud_events") else 24.0
    c_cov = float(cloud_coverage_pct if cloud_coverage_pct is not None else default_cloud)
    c_den = float(cloud_density if cloud_density is not None else 0.58)
    w_spd = float(wind_speed_ms if wind_speed_ms is not None else 3.8)
    w_dir = float(wind_direction_deg if wind_direction_deg is not None else 235.0)
    t_amb = float(ambient_temp_c if ambient_temp_c is not None else 27.0)
    eff_pv_cap = float(pv_capacity_w if pv_capacity_w is not None else spec.get("peak_pv_w", 380.0))

    wx = synthesize_weather_series(
        timestamps,
        latitude_deg=lat,
        longitude_deg=lon,
        cloud_coverage_pct=c_cov,
        cloud_density=c_den,
        wind_speed_ms=w_spd,
        wind_direction_deg=w_dir,
        ambient_temp_c=t_amb,
        irradiance_override_wm2=irradiance_override_wm2,
        seed=eff_seed + 17,
    )

    minutes = start_min + np.arange(n, dtype=float) * (step_seconds / 60.0)
    if has_env_override:
        pv = np.array(
            [
                irradiance_to_pv_w(float(g), eff_pv_cap, float(t))
                for g, t in zip(wx["irradiance_wm2"], wx["ambient_temp_c"], strict=True)
            ],
            dtype=float,
        )
        weather_source = "manual_override_model"
    else:
        pv = _solar_bell(minutes, float(spec.get("peak_pv_w", 380.0)))
        ripple = np.zeros(n, dtype=float)
        for i in range(1, n):
            ripple[i] = 0.88 * ripple[i - 1] + rng.normal(0.0, 2.5)
        pv = np.where(pv > 5.0, np.clip(pv + ripple, 0.0, None), 0.0)
        weather_source = "synthetic_weather_model"

    eff_base_load = float(
        base_load_w if base_load_w is not None else spec.get("base_load_w", 180.0)
    )
    eff_peak_load = (
        max(eff_base_load * 1.45, eff_base_load + 60.0)
        if base_load_w is not None
        else float(spec.get("peak_load_w", 340.0))
    )
    load = _residential_load(minutes, eff_base_load, eff_peak_load, rng)

    event_labels = np.array(["normal"] * n, dtype=object)

    cloud_arr = wx["cloud_coverage_pct"].copy()
    irr_arr = wx["irradiance_wm2"].copy()
    for cloud in spec.get("cloud_events", []):
        s, e = max(0, int(cloud["start"])), min(n, int(cloud["end"]))
        atten = float(cloud["attenuation"])
        if e > s:
            ramp_len = min(5, max(1, (e - s) // 5))
            envelope = np.full(e - s, atten, dtype=float)
            envelope[:ramp_len] = np.linspace(1.0, atten, ramp_len)
            envelope[-ramp_len:] = np.linspace(atten, 1.0, ramp_len)
            pv[s:e] *= envelope
            if irradiance_override_wm2 is None:
                irr_arr[s:e] *= envelope
            cloud_arr[s:e] = np.clip(
                np.maximum(cloud_arr[s:e], 82.0 * (1.0 - envelope) + 25.0), 0.0, 100.0
            )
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
            "irradiance_wm2": np.round(irr_arr, 2),
            "ambient_temp_c": wx["ambient_temp_c"],
            "wind_speed_ms": wx["wind_speed_ms"],
            "wind_direction_deg": wx["wind_direction_deg"],
            "cloud_coverage_pct": np.round(cloud_arr, 2),
            "cloud_density": wx["cloud_density"],
            "solar_elevation_deg": wx["solar_elevation_deg"],
            "solar_azimuth_deg": wx["solar_azimuth_deg"],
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
        "weather_source": weather_source,
        "pv_capacity_w": eff_pv_cap,
        "latitude_deg": lat,
        "longitude_deg": lon,
        "base_load_w": eff_base_load,
        "cloud_coverage_pct": c_cov,
        "cloud_density": c_den,
        "wind_speed_ms": w_spd,
        "wind_direction_deg": w_dir,
        "ambient_temp_c": t_amb,
        "irradiance_override_wm2": irradiance_override_wm2,
        "has_env_override": has_env_override,
    }
    return df, meta


def load_scenario_from_yaml(name: str, path: str = "configs/scenarios.yaml") -> dict[str, Any]:
    all_cfg = _load_scenarios_yaml(path)
    if name in all_cfg:
        return all_cfg[name]
    if name in SCENARIO_REGISTRY:
        return SCENARIO_REGISTRY[name]
    raise KeyError(f"Scenario not found: {name}")
