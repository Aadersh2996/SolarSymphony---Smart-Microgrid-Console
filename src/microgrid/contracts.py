"""Strict Pydantic v2 data contracts, agent messages, and serial/API schemas.

All control messages reject unknown fields, non-finite numbers, negative PV/load,
invalid battery bounds, and malformed forecast intervals (lower <= point <= upper).
"""

from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

QualityStatus = Literal["valid", "degraded", "missing", "stale", "invalid", "imputed"]
OperatingMode = Literal["replay", "scenario", "hil", "physical"]
ControllerName = Literal[
    "no_battery",
    "reactive_ramp",
    "fixed_reserve",
    "forecast_aware",
    "forecast_smoothing",
    "adaptive_reserve",
    "scenario_risk",
]
LoadPriority = Literal["critical", "important", "flexible"]


def _check_finite(val: float, name: str) -> float:
    if not math.isfinite(val):
        raise ValueError(f"{name} must be finite, got {val!r}")
    return float(val)


def _check_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        raise ValueError("Timestamp must be timezone-aware UTC ISO 8601.")
    return dt.astimezone(timezone.utc)


class ObservationMessage(BaseModel):
    """Minimum validated observation contract (Handbook Ch. 20)."""

    model_config = ConfigDict(extra="forbid")

    v: int = Field(default=1, ge=1)
    run_id: str = Field(min_length=1, max_length=128)
    step: int = Field(ge=0)
    time_utc: datetime
    pv_w: float
    load_w: float
    battery_wh: float
    previous_grid_w: float
    quality: QualityStatus = "valid"
    critical_load_w: float | None = None
    flexible_load_w: float | None = None
    irradiance_wm2: float | None = None
    ambient_temp_c: float | None = None
    source: OperatingMode = "replay"

    @field_validator("time_utc")
    @classmethod
    def validate_time(cls, v: datetime) -> datetime:
        return _check_utc(v)

    @field_validator("pv_w", "load_w", "battery_wh", "previous_grid_w")
    @classmethod
    def validate_required_finite(cls, v: float, info: Any) -> float:
        _check_finite(v, info.field_name)
        if info.field_name in ("pv_w", "load_w", "battery_wh") and v < 0.0:
            raise ValueError(f"{info.field_name} must be non-negative, got {v}")
        return float(v)

    @field_validator("critical_load_w", "flexible_load_w", "irradiance_wm2", "ambient_temp_c")
    @classmethod
    def validate_optional_finite(cls, v: float | None, info: Any) -> float | None:
        if v is None:
            return None
        _check_finite(v, info.field_name)
        if info.field_name in ("critical_load_w", "flexible_load_w", "irradiance_wm2") and v < 0.0:
            raise ValueError(f"{info.field_name} must be non-negative, got {v}")
        return float(v)


class ForecastMessage(BaseModel):
    """Forecast output for t+1..t+horizon_steps with strict interval ordering."""

    model_config = ConfigDict(extra="forbid")

    v: int = Field(default=1, ge=1)
    run_id: str = Field(min_length=1)
    step: int = Field(ge=0)
    issue_step: int = Field(ge=0)
    issue_time_utc: datetime
    horizon_steps: int = Field(ge=1)
    target: Literal["pv_w", "load_w", "net_demand_w"]
    point_w: list[float]
    lower_w: list[float]
    upper_w: list[float]
    nominal_coverage: float = Field(default=0.90, gt=0.0, lt=1.0)
    model_version: str = Field(min_length=1)
    quality: QualityStatus = "valid"
    units: Literal["W"] = "W"

    @field_validator("issue_time_utc")
    @classmethod
    def validate_issue_time(cls, v: datetime) -> datetime:
        return _check_utc(v)

    @model_validator(mode="after")
    def validate_arrays(self) -> ForecastMessage:
        h = self.horizon_steps
        if len(self.point_w) != h or len(self.lower_w) != h or len(self.upper_w) != h:
            raise ValueError(
                f"Forecast arrays must have length horizon_steps={h}; got "
                f"point={len(self.point_w)}, lower={len(self.lower_w)}, upper={len(self.upper_w)}."
            )
        for i in range(h):
            lo = _check_finite(self.lower_w[i], f"lower_w[{i}]")
            pt = _check_finite(self.point_w[i], f"point_w[{i}]")
            hi = _check_finite(self.upper_w[i], f"upper_w[{i}]")
            if not (lo <= pt + 1e-9 and pt <= hi + 1e-9):
                raise ValueError(
                    f"Forecast interval violation at h={i + 1}: require lower <= point <= upper, "
                    f"got lower={lo}, point={pt}, upper={hi}."
                )
            if self.target in ("pv_w", "load_w") and lo < -1e-9:
                raise ValueError(f"{self.target} lower bound cannot be negative at h={i + 1}: {lo}")
        return self


class ControlRequestMessage(BaseModel):
    """Strict controller/ESP32 output contract (rejects unknown fields)."""

    model_config = ConfigDict(extra="forbid")

    v: int = Field(default=1, ge=1)
    run_id: str = Field(min_length=1)
    step: int = Field(ge=0)
    requested_b_w: float
    reason: str = Field(min_length=1, max_length=128)
    status: Literal["ok", "degraded", "fallback", "timeout", "error"] = "ok"
    units: Literal["W"] = "W"

    @field_validator("requested_b_w")
    @classmethod
    def validate_power(cls, v: float) -> float:
        return _check_finite(v, "requested_b_w")


class BatteryAgentReport(BaseModel):
    """Feasible battery power envelope and directional reserve report."""

    model_config = ConfigDict(extra="forbid")

    v: int = 1
    run_id: str
    step: int = Field(ge=0)
    timestamp_utc: datetime
    status: Literal["ok", "degraded", "error"] = "ok"
    units_power: Literal["W"] = "W"
    units_energy: Literal["Wh"] = "Wh"
    battery_wh: float
    soc: float = Field(ge=0.0, le=1.0)
    max_charge_magnitude_w: float = Field(ge=0.0)
    max_discharge_w: float = Field(ge=0.0)
    discharge_reserve_wh: float = Field(default=0.0, ge=0.0)
    charge_headroom_wh: float = Field(default=0.0, ge=0.0)
    reserve_source: str = "none"
    note: str = ""

    @field_validator("timestamp_utc")
    @classmethod
    def validate_ts(cls, v: datetime) -> datetime:
        return _check_utc(v)


class FlexibleTaskSpec(BaseModel):
    """Flexible load task definition matching Handbook Ch. 9."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    name: str = ""
    power_w: float = Field(gt=0.0)
    energy_wh: float = Field(gt=0.0)
    earliest_step: int = Field(ge=0)
    deadline_step: int = Field(ge=1)
    priority: LoadPriority = "flexible"
    interruptible: bool = True
    remaining_wh: float | None = Field(default=None, ge=0.0)
    completed: bool = False
    missed_deadline: bool = False
    scheduled_steps: list[int] = Field(default_factory=list)
    illustrative: bool = True

    @model_validator(mode="after")
    def init_remaining(self) -> FlexibleTaskSpec:
        if self.deadline_step <= self.earliest_step:
            raise ValueError("deadline_step must exceed earliest_step")
        if self.remaining_wh is None:
            self.remaining_wh = self.energy_wh
        return self


class LoadAgentReport(BaseModel):
    """Load Agent decision report for a single step."""

    model_config = ConfigDict(extra="forbid")

    v: int = 1
    run_id: str
    step: int = Field(ge=0)
    timestamp_utc: datetime
    status: Literal["ok", "degraded", "error"] = "ok"
    units_power: Literal["W"] = "W"
    units_energy: Literal["Wh"] = "Wh"
    active_flexible_load_w: float = Field(ge=0.0)
    active_task_ids: list[str] = Field(default_factory=list)
    deferred_task_ids: list[str] = Field(default_factory=list)
    deficit_detected: bool = False
    deficit_peak_w: float = Field(default=0.0, ge=0.0)
    deficit_duration_min: int = Field(default=0, ge=0)
    deficit_energy_wh: float = Field(default=0.0, ge=0.0)
    deficit_start_offset_min: int | None = None
    note: str = ""

    @field_validator("timestamp_utc")
    @classmethod
    def validate_ts(cls, v: datetime) -> datetime:
        return _check_utc(v)


class FaultReport(BaseModel):
    """Fault/Quality subsystem report for a single control step."""

    model_config = ConfigDict(extra="forbid")

    v: int = 1
    run_id: str
    step: int = Field(ge=0)
    timestamp_utc: datetime
    overall_quality: QualityStatus = "valid"
    degraded_mode: bool = False
    fault_flags: list[str] = Field(default_factory=list)
    channel_quality: dict[str, QualityStatus] = Field(default_factory=dict)
    recovery_streak: int = Field(default=0, ge=0)
    recovery_target: int = Field(default=5, ge=1)
    fallback_recommended: bool = False
    fallback_reason: str | None = None

    @field_validator("timestamp_utc")
    @classmethod
    def validate_ts(cls, v: datetime) -> datetime:
        return _check_utc(v)


class PlantStepResult(BaseModel):
    """Result returned by the independent deterministic plant step function."""

    model_config = ConfigDict(extra="forbid")

    v: int = 1
    run_id: str
    step: int = Field(ge=0)
    time_utc: datetime
    pv_w: float = Field(ge=0.0)
    pv_used_w: float = Field(ge=0.0)
    curtailment_w: float = Field(ge=0.0)
    load_w: float = Field(ge=0.0)
    critical_load_w: float = Field(ge=0.0)
    flexible_load_w: float = Field(ge=0.0)
    unserved_load_w: float = Field(ge=0.0)
    critical_interrupted_w: float = Field(ge=0.0)
    net_demand_w: float
    battery_wh_before: float = Field(ge=0.0)
    battery_wh_after: float = Field(ge=0.0)
    soc_before: float = Field(ge=0.0, le=1.0)
    soc_after: float = Field(ge=0.0, le=1.0)
    requested_b_w: float
    applied_b_w: float
    grid_w: float
    previous_grid_w: float
    grid_ramp_w: float
    ramp_exceedance_w: float = Field(ge=0.0)
    ramp_feasible_intersection_empty: bool = False
    clipped: bool = False
    feasible_min_b_w: float
    feasible_max_b_w: float
    ramp_band_min_b_w: float
    ramp_band_max_b_w: float
    energy_balance_error_w: float = 0.0
    flags: list[str] = Field(default_factory=list)


class SerialControlResponse(BaseModel):
    """Newline-delimited JSON response expected from ESP32 firmware (Handbook Ch. 11/20)."""

    model_config = ConfigDict(extra="forbid")

    v: int = Field(ge=1)
    run_id: str | None = None
    step: int = Field(ge=0)
    battery_w: float
    reason: str = Field(min_length=1, max_length=128)
    status: Literal["ok", "degraded", "fallback", "error"] = "ok"

    @field_validator("battery_w")
    @classmethod
    def check_bw(cls, v: float) -> float:
        return _check_finite(v, "battery_w")


class RunCreateRequest(BaseModel):
    """POST /runs request payload."""

    model_config = ConfigDict(extra="forbid")

    run_id: str | None = Field(
        default=None, min_length=1, max_length=80, pattern=r"^[a-zA-Z0-9_\-]+$"
    )
    mode: OperatingMode = "scenario"
    controller: ControllerName = "adaptive_reserve"
    agent_mode: Literal["centralized", "coordinated"] = "coordinated"
    scenario_name: str | None = "cloud_ramp"
    split: Literal["validation", "locked_test"] = "locked_test"
    start_offset_steps: int = Field(default=0, ge=0)
    duration_steps: int = Field(default=360, ge=15, le=10080)
    initial_soc: float = Field(default=0.50, ge=0.15, le=0.85)
    seed: int = Field(default=42, ge=0, le=2_147_483_647)
    ramp_limit_w_per_min: float = Field(default=100.0, ge=0.0, le=5000.0)
    capacity_wh: float = Field(default=500.0, gt=0.0, le=1_000_000.0)
    grid_mode: Literal["scenario", "limited", "disconnected"] = "scenario"
    grid_import_limit_w: float | None = Field(default=None, ge=0.0)
    enable_dr: bool = True
    enable_fault_checks: bool = True
    replay_delay_ms: float = Field(default=0.0, ge=0.0, le=2000.0)
    model_name: str | None = None
    error_block_mode: Literal["ordered", "regime", "permuted", "iid", "zero_error"] = "ordered"
    enable_reserve_check: bool = True
    reserve_percentile: float = Field(default=0.90, gt=0.0, lt=1.0)
    throughput_budget_wh: float | None = Field(default=None, gt=0.0)
    terminal_target_soc: float | None = Field(default=None, ge=0.0, le=1.0)
    latitude_deg: float | None = Field(default=None, ge=-90.0, le=90.0)
    longitude_deg: float | None = Field(default=None, ge=-180.0, le=180.0)
    start_time_utc: str | None = Field(default=None, max_length=40)
    pv_capacity_w: float | None = Field(default=None, gt=0.0, le=50000.0)
    cloud_coverage_pct: float | None = Field(default=None, ge=0.0, le=100.0)
    cloud_density: float | None = Field(default=None, ge=0.0, le=1.0)
    wind_speed_ms: float | None = Field(default=None, ge=0.0, le=40.0)
    wind_direction_deg: float | None = Field(default=None, ge=0.0, le=360.0)
    ambient_temp_c: float | None = Field(default=None, ge=-30.0, le=55.0)
    base_load_w: float | None = Field(default=None, ge=0.0, le=10000.0)
    irradiance_override_wm2: float | None = Field(default=None, ge=0.0, le=1400.0)

    @model_validator(mode="after")
    def validate_cloud_and_grid_settings(self) -> RunCreateRequest:
        if (self.cloud_coverage_pct is None) != (self.cloud_density is None):
            raise ValueError("Cloud coverage and density must be supplied together.")
        if self.cloud_coverage_pct is not None and self.mode != "scenario":
            raise ValueError("Cloud overrides apply to synthetic scenarios only.")
        if self.grid_mode == "limited" and self.grid_import_limit_w is None:
            raise ValueError("grid_import_limit_w is required when grid_mode='limited'.")
        return self


class APIErrorResponse(BaseModel):
    code: str
    message: str
    details: dict[str, Any] | None = None
