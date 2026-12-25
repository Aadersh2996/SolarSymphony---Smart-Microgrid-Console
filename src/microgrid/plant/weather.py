from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime, timezone

import numpy as np

LOCATION_PRESETS: dict[str, dict[str, float | str]] = {
    "chennai": {"label": "Chennai, India", "latitude_deg": 13.0827, "longitude_deg": 80.2707},
    "gaithersburg": {
        "label": "Gaithersburg, MD (NIST)",
        "latitude_deg": 39.1434,
        "longitude_deg": -77.2014,
    },
    "munich": {"label": "Munich, Germany", "latitude_deg": 48.1351, "longitude_deg": 11.5820},
    "london": {"label": "London, UK", "latitude_deg": 51.5074, "longitude_deg": -0.1278},
    "phoenix": {"label": "Phoenix, AZ", "latitude_deg": 33.4484, "longitude_deg": -112.0740},
}


@dataclass(frozen=True)
class SolarPosition:
    elevation_deg: float
    azimuth_deg: float
    cos_zenith: float
    is_daylight: bool


def solar_position(
    lat_deg: float,
    lon_deg: float,
    dt_utc: datetime,
) -> SolarPosition:
    dt = dt_utc.astimezone(timezone.utc) if dt_utc.tzinfo else dt_utc.replace(tzinfo=timezone.utc)
    doy = dt.timetuple().tm_yday
    hour_utc = dt.hour + dt.minute / 60.0 + dt.second / 3600.0
    gamma = 2.0 * math.pi / 365.0 * (doy - 1 + (hour_utc - 12.0) / 24.0)

    eqtime = 229.18 * (
        0.000075
        + 0.001868 * math.cos(gamma)
        - 0.032077 * math.sin(gamma)
        - 0.014615 * math.cos(2.0 * gamma)
        - 0.040849 * math.sin(2.0 * gamma)
    )
    decl = (
        0.006918
        - 0.399912 * math.cos(gamma)
        + 0.070257 * math.sin(gamma)
        - 0.006758 * math.cos(2.0 * gamma)
        + 0.000907 * math.sin(2.0 * gamma)
        - 0.002697 * math.cos(3.0 * gamma)
        + 0.00148 * math.sin(3.0 * gamma)
    )

    time_offset = eqtime + 4.0 * lon_deg
    true_solar_min = (hour_utc * 60.0 + time_offset) % 1440.0
    hour_angle_deg = true_solar_min / 4.0 - 180.0
    ha = math.radians(hour_angle_deg)
    lat = math.radians(lat_deg)

    cos_z = math.sin(lat) * math.sin(decl) + math.cos(lat) * math.cos(decl) * math.cos(ha)
    cos_z = max(-1.0, min(1.0, cos_z))
    zenith = math.acos(cos_z)
    elev_deg = 90.0 - math.degrees(zenith)

    sin_z = max(1e-9, math.sin(zenith))
    cos_az = (
        math.sin(decl) * math.cos(lat) - math.cos(decl) * math.sin(lat) * math.cos(ha)
    ) / sin_z
    cos_az = max(-1.0, min(1.0, cos_az))
    az_deg = math.degrees(math.acos(cos_az))
    if hour_angle_deg > 0.0:
        az_deg = (360.0 - az_deg) % 360.0

    return SolarPosition(
        elevation_deg=round(elev_deg, 3),
        azimuth_deg=round(az_deg, 3),
        cos_zenith=cos_z,
        is_daylight=elev_deg > 0.0,
    )


def clear_sky_ghi_wm2(cos_zenith: float) -> float:
    if cos_zenith <= 0.01:
        return 0.0
    return float(max(0.0, 1098.0 * cos_zenith * math.exp(-0.057 / cos_zenith)))


def cloud_transmittance(cloud_coverage_pct: float, cloud_density: float) -> float:
    frac = max(0.0, min(1.0, cloud_coverage_pct / 100.0))
    dens = max(0.0, min(1.0, cloud_density))
    eff = frac * (0.4 + 0.6 * dens)
    return float(max(0.12, min(1.0, 1.0 - 0.75 * (eff**3.4))))


def irradiance_to_pv_w(
    ghi_wm2: float,
    pv_capacity_w: float,
    ambient_temp_c: float,
    *,
    noct_c: float = 45.0,
    temp_coeff_per_c: float = -0.004,
) -> float:
    if ghi_wm2 <= 0.0 or pv_capacity_w <= 0.0:
        return 0.0
    t_cell = ambient_temp_c + ((noct_c - 20.0) / 800.0) * ghi_wm2
    derate = max(0.65, min(1.15, 1.0 + temp_coeff_per_c * (t_cell - 25.0)))
    return float(max(0.0, pv_capacity_w * (ghi_wm2 / 1000.0) * derate))


def synthesize_weather_series(
    timestamps: list[datetime],
    *,
    latitude_deg: float = 13.0827,
    longitude_deg: float = 80.2707,
    cloud_coverage_pct: float = 20.0,
    cloud_density: float = 0.55,
    wind_speed_ms: float = 3.5,
    wind_direction_deg: float = 240.0,
    ambient_temp_c: float = 27.0,
    irradiance_override_wm2: float | None = None,
    seed: int = 42,
) -> dict[str, np.ndarray]:
    n = len(timestamps)
    rng = np.random.default_rng(seed)

    elev = np.zeros(n, dtype=float)
    az = np.zeros(n, dtype=float)
    ghi_clear = np.zeros(n, dtype=float)

    for i, ts in enumerate(timestamps):
        pos = solar_position(latitude_deg, longitude_deg, ts)
        elev[i] = pos.elevation_deg
        az[i] = pos.azimuth_deg
        ghi_clear[i] = clear_sky_ghi_wm2(pos.cos_zenith)

    drift_rate = max(0.01, min(0.18, 0.015 + wind_speed_ms * 0.005))
    cloud_wave = np.zeros(n, dtype=float)
    if 3.0 < cloud_coverage_pct < 94.0:
        raw = np.zeros(n, dtype=float)
        for i in range(1, n):
            raw[i] = 0.97 * raw[i - 1] + rng.normal(0.0, 1.0)
        std = float(np.std(raw))
        if std > 1e-6:
            raw = raw / std
        t_idx = np.arange(n, dtype=float)
        periodic = 0.55 * np.sin(2.0 * math.pi * t_idx * drift_rate / 20.0)
        amp = min(8.0, max(1.8, cloud_coverage_pct * 0.09))
        cloud_wave = (0.55 * periodic + 0.45 * np.clip(raw, -1.6, 1.6)) * amp

    clouds = np.clip(cloud_coverage_pct + cloud_wave, 0.0, 100.0)
    dens = np.full(n, max(0.0, min(1.0, cloud_density)), dtype=float)

    wind_wave = np.zeros(n, dtype=float)
    if wind_speed_ms > 0.2:
        wraw = np.zeros(n, dtype=float)
        for i in range(1, n):
            wraw[i] = 0.92 * wraw[i - 1] + rng.normal(0.0, 1.0)
        wstd = float(np.std(wraw))
        if wstd > 1e-6:
            wraw = wraw / wstd
        wind_wave = np.clip(wraw, -1.8, 1.8) * max(0.1, wind_speed_ms * 0.04)
    wind_spd = np.clip(wind_speed_ms + wind_wave, 0.0, 40.0)
    wind_dir = np.full(n, wind_direction_deg % 360.0, dtype=float)

    diurnal_temp = np.array(
        [
            ambient_temp_c
            + 3.5
            * math.sin(math.pi * max(0.0, min(1.0, (ts.hour + ts.minute / 60.0 - 6.0) / 14.0)))
            - 1.5
            for ts in timestamps
        ],
        dtype=float,
    )

    if irradiance_override_wm2 is not None:
        ghi = np.full(n, max(0.0, float(irradiance_override_wm2)), dtype=float)
    else:
        trans = np.array(
            [cloud_transmittance(c, d) for c, d in zip(clouds, dens, strict=True)], dtype=float
        )
        ghi = np.clip(ghi_clear * trans, 0.0, 1380.0)

    return {
        "solar_elevation_deg": np.round(elev, 3),
        "solar_azimuth_deg": np.round(az, 3),
        "irradiance_wm2": np.round(ghi, 2),
        "cloud_coverage_pct": np.round(clouds, 2),
        "cloud_density": np.round(dens, 3),
        "wind_speed_ms": np.round(wind_spd, 2),
        "wind_direction_deg": np.round(wind_dir, 1),
        "ambient_temp_c": np.round(diurnal_temp, 2),
    }
