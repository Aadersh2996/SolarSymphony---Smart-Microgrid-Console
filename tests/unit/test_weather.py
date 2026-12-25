from __future__ import annotations

from datetime import datetime, timezone

from microgrid.plant.scenarios import generate_scenario
from microgrid.plant.weather import (
    clear_sky_ghi_wm2,
    cloud_transmittance,
    irradiance_to_pv_w,
    solar_position,
)


def test_solar_position_day_and_night() -> None:
    noon_chn = solar_position(13.0827, 80.2707, datetime(2026, 6, 1, 6, 40, tzinfo=timezone.utc))
    night_chn = solar_position(13.0827, 80.2707, datetime(2026, 6, 1, 18, 30, tzinfo=timezone.utc))
    assert noon_chn.is_daylight is True
    assert noon_chn.elevation_deg > 50.0
    assert clear_sky_ghi_wm2(noon_chn.cos_zenith) > 700.0
    assert night_chn.is_daylight is False
    assert clear_sky_ghi_wm2(night_chn.cos_zenith) == 0.0


def test_cloud_transmittance_and_pv_temp_derating() -> None:
    t_clear = cloud_transmittance(0.0, 0.5)
    t_overcast = cloud_transmittance(100.0, 1.0)
    assert t_clear == 1.0
    assert 0.12 <= t_overcast < 0.30

    pv_cool = irradiance_to_pv_w(1000.0, 500.0, 15.0)
    pv_hot = irradiance_to_pv_w(1000.0, 500.0, 42.0)
    assert pv_cool > pv_hot > 0.0
    assert irradiance_to_pv_w(0.0, 500.0, 25.0) == 0.0


def test_scenario_env_overrides_are_reproducible_and_bounded() -> None:
    df1, meta1 = generate_scenario(
        "cloud_ramp",
        duration_steps=60,
        seed=77,
        latitude_deg=13.0827,
        longitude_deg=80.2707,
        start_time_utc=datetime(2026, 6, 1, 6, 30, tzinfo=timezone.utc),
        pv_capacity_w=600.0,
        cloud_coverage_pct=15.0,
        cloud_density=0.4,
        wind_speed_ms=4.0,
        ambient_temp_c=28.0,
    )
    df2, _ = generate_scenario(
        "cloud_ramp",
        duration_steps=60,
        seed=77,
        latitude_deg=13.0827,
        longitude_deg=80.2707,
        start_time_utc=datetime(2026, 6, 1, 6, 30, tzinfo=timezone.utc),
        pv_capacity_w=600.0,
        cloud_coverage_pct=15.0,
        cloud_density=0.4,
        wind_speed_ms=4.0,
        ambient_temp_c=28.0,
    )
    assert meta1["has_env_override"] is True
    assert df1["pv_w"].equals(df2["pv_w"])
    assert (df1["pv_w"] >= 0.0).all()
    assert df1["irradiance_wm2"].max() > 600.0
    assert (df1["cloud_coverage_pct"] >= 0.0).all() and (df1["cloud_coverage_pct"] <= 100.0).all()


def test_storm_and_clear_weather_stay_stable_without_flicker() -> None:
    df_storm, _ = generate_scenario(
        "cloud_ramp",
        duration_steps=120,
        seed=102,
        latitude_deg=13.0827,
        longitude_deg=80.2707,
        start_time_utc=datetime(2026, 6, 1, 8, 30, tzinfo=timezone.utc),
        pv_capacity_w=420.0,
        cloud_coverage_pct=98.0,
        cloud_density=0.96,
        wind_speed_ms=14.0,
        ambient_temp_c=21.0,
    )
    assert (df_storm["cloud_coverage_pct"] >= 94.0).all()
    assert df_storm["wind_speed_ms"].std() < 1.0
