"""Typed configuration loaders and reproducibility environment helpers."""

from __future__ import annotations

import hashlib
import importlib.metadata
import platform
import subprocess
import sys
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, model_validator


class TariffConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool = False
    note: str | None = None
    import_rate_per_kwh: float | None = Field(default=None, ge=0.0)
    export_rate_per_kwh: float | None = Field(default=None, ge=0.0)
    currency: str | None = None

    @model_validator(mode="after")
    def validate_enabled_rates(self) -> TariffConfig:
        if self.enabled and (self.import_rate_per_kwh is None or not self.currency):
            raise ValueError(
                "When tariff.enabled is true, import_rate_per_kwh and currency are required."
            )
        return self


class PlantConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    config_version: int = 1
    step_seconds: float = Field(default=60.0, gt=0.0)
    horizon_steps: int = Field(default=15, ge=1)
    capacity_wh: float = Field(default=500.0, gt=0.0)
    min_soc: float = Field(default=0.15, ge=0.0, lt=1.0)
    max_soc: float = Field(default=0.85, gt=0.0, le=1.0)
    initial_soc: float = Field(default=0.50, ge=0.0, le=1.0)
    max_charge_w: float = Field(default=400.0, ge=0.0)
    max_discharge_w: float = Field(default=400.0, ge=0.0)
    eta_charge: float = Field(default=0.95, gt=0.0, le=1.0)
    eta_discharge: float = Field(default=0.95, gt=0.0, le=1.0)
    ramp_limit_w_per_min: float = Field(default=100.0, ge=0.0)
    ramp_limit_is_assumption: bool = True
    grid_import_limit_w: float | None = Field(default=None, ge=0.0)
    grid_export_limit_w: float | None = Field(default=None, ge=0.0)
    energy_tolerance_wh: float = Field(default=1e-6, gt=0.0)
    tariff: TariffConfig = Field(default_factory=TariffConfig)

    @model_validator(mode="after")
    def validate_bounds(self) -> PlantConfig:
        if self.min_soc >= self.max_soc:
            raise ValueError(
                f"min_soc ({self.min_soc}) must be strictly less than max_soc ({self.max_soc})."
            )
        if not (self.min_soc - 1e-9 <= self.initial_soc <= self.max_soc + 1e-9):
            raise ValueError(
                f"initial_soc ({self.initial_soc}) must lie within [{self.min_soc}, {self.max_soc}]."
            )
        return self

    @property
    def dt_h(self) -> float:
        return self.step_seconds / 3600.0

    @property
    def e_min_wh(self) -> float:
        return self.capacity_wh * self.min_soc

    @property
    def e_max_wh(self) -> float:
        return self.capacity_wh * self.max_soc

    @property
    def initial_energy_wh(self) -> float:
        return self.capacity_wh * self.initial_soc

    @property
    def ramp_allowance_w_per_step(self) -> float:
        return self.ramp_limit_w_per_min * (self.step_seconds / 60.0)


class FixedReserveParams(BaseModel):
    model_config = ConfigDict(extra="allow")
    description: str = ""
    discharge_reserve_wh: float = Field(default=35.0, ge=0.0)
    charge_headroom_wh: float = Field(default=35.0, ge=0.0)


class ForecastAwareParams(BaseModel):
    model_config = ConfigDict(extra="allow")
    description: str = ""
    weight_ramp_exceedance: float = Field(default=10.0, ge=0.0)
    weight_battery_throughput: float = Field(default=0.05, ge=0.0)
    weight_soc_deviation: float = Field(default=0.15, ge=0.0)
    target_soc: float = Field(default=0.50, ge=0.0, le=1.0)
    use_uncertainty_margin: bool = True


class AdaptiveReserveParams(BaseModel):
    model_config = ConfigDict(extra="allow")
    description: str = ""
    reserve_percentile: float = Field(default=0.90, gt=0.0, lt=1.0)
    error_block_mode: Literal["ordered", "permuted", "iid", "zero_error"] = "ordered"
    enable_reserve_check: bool = True
    smoothing_strength: float = Field(default=0.65, ge=0.0, le=1.0)
    fallback_policy: str = "reactive_ramp"


class ForecastSmoothingParams(BaseModel):
    model_config = ConfigDict(extra="allow")
    description: str = ""
    smoothing_strength: float = Field(default=0.65, ge=0.0, le=1.0)
    fallback_policy: str = "reactive_ramp"


class ScenarioRiskParams(BaseModel):
    model_config = ConfigDict(extra="allow")
    description: str = ""
    horizon_steps: int = Field(default=15, ge=1, le=60)
    scenario_count: int = Field(default=64, ge=4, le=512)
    candidate_grid_size: int = Field(default=11, ge=3, le=51)
    risk_alpha: float = Field(default=0.90, gt=0.0, lt=1.0)
    scenario_mode: Literal["ordered", "regime", "permuted", "iid", "zero_error"] = "ordered"
    w_risk: float = Field(default=1.0, ge=0.0)
    w_energy: float = Field(default=0.15, ge=0.0)
    w_terminal: float = Field(default=0.25, ge=0.0)
    risk_scale_w: float = Field(default=100.0, gt=0.0)
    energy_scale_wh: float = Field(default=20.0, gt=0.0)
    terminal_scale_wh: float = Field(default=50.0, gt=0.0)
    target_soc: float = Field(default=0.50, ge=0.0, le=1.0)
    throughput_budget_wh: float | None = Field(default=None, gt=0.0)
    max_solve_ms: float = Field(default=80.0, gt=1.0)
    fallback_policy: str = "reactive_ramp"


class FaultConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")
    max_staleness_seconds: float = Field(default=120.0, gt=0.0)
    recovery_consecutive_valid: int = Field(default=5, ge=1)
    rolling_window_steps: int = Field(default=30, ge=5)
    z_score_threshold: float = Field(default=5.5, gt=0.0)
    stuck_repeat_limit: int = Field(default=10, ge=2)
    max_ramp_pv_w_per_min: float = Field(default=1000.0, gt=0.0)
    max_ramp_load_w_per_min: float = Field(default=1500.0, gt=0.0)
    fallback_on_required_fault: Literal["reactive_ramp", "zero_battery"] = "reactive_ramp"
    fallback_on_invalid_state: Literal["zero_battery"] = "zero_battery"
    enable_isolation_forest_ablation: bool = True


class AgentsConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Literal["centralized", "coordinated"] = "coordinated"
    timeout_ms: float = Field(default=250.0, gt=0.0)
    reject_stale_step: bool = True
    reject_mismatched_run_id: bool = True
    on_agent_failure: Literal["zero_battery", "reactive_ramp"] = "zero_battery"


class TaskTemplate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str
    name: str = ""
    power_w: float = Field(gt=0.0)
    energy_wh: float = Field(gt=0.0)
    earliest_step: int = Field(ge=0)
    deadline_step: int = Field(ge=1)
    priority: Literal["critical", "important", "flexible"] = "flexible"
    interruptible: bool = True
    illustrative: bool = True

    @model_validator(mode="after")
    def check_window(self) -> TaskTemplate:
        if self.deadline_step <= self.earliest_step:
            raise ValueError("deadline_step must be greater than earliest_step.")
        return self


class DeficitDRConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: bool = True
    adverse_quantile_source: str = "upper_net_demand"
    default_grid_import_cap_w: float = Field(default=450.0, ge=0.0)
    allow_critical_interruption: bool = False
    illustrative_tasks: list[TaskTemplate] = Field(default_factory=list)


class ControlConfig(BaseModel):
    model_config = ConfigDict(extra="allow")
    config_version: int = 1
    default_controller: str = "adaptive_reserve"
    plant_config: str = "configs/plant.yaml"
    controllers: dict[str, dict[str, Any]] = Field(default_factory=dict)
    deficit_and_dr: DeficitDRConfig = Field(default_factory=DeficitDRConfig)
    fault_tolerance: FaultConfig = Field(default_factory=FaultConfig)
    agents: AgentsConfig = Field(default_factory=AgentsConfig)

    def get_fixed_reserve(self) -> FixedReserveParams:
        return FixedReserveParams.model_validate(self.controllers.get("fixed_reserve", {}))

    def get_forecast_aware(self) -> ForecastAwareParams:
        return ForecastAwareParams.model_validate(self.controllers.get("forecast_aware", {}))

    def get_adaptive_reserve(self) -> AdaptiveReserveParams:
        return AdaptiveReserveParams.model_validate(self.controllers.get("adaptive_reserve", {}))

    def get_forecast_smoothing(self) -> ForecastSmoothingParams:
        return ForecastSmoothingParams.model_validate(
            self.controllers.get("forecast_smoothing", {})
        )

    def get_scenario_risk(self) -> ScenarioRiskParams:
        return ScenarioRiskParams.model_validate(self.controllers.get("scenario_risk", {}))


def load_yaml(path: str | Path) -> dict[str, Any]:
    p = Path(path)
    if not p.exists():
        raise FileNotFoundError(f"Configuration file not found: {p}")
    with p.open("r", encoding="utf-8") as fh:
        raw = yaml.safe_load(fh)
    if raw is None:
        return {}
    if not isinstance(raw, dict):
        raise ValueError(f"Expected YAML mapping in {p}, got {type(raw).__name__}")
    return raw


def load_plant_config(path: str | Path = "configs/plant.yaml") -> PlantConfig:
    return PlantConfig.model_validate(load_yaml(path))


def load_control_config(path: str | Path = "configs/control.yaml") -> ControlConfig:
    return ControlConfig.model_validate(load_yaml(path))


def sha256_file(path: str | Path, chunk_size: int = 1024 * 1024) -> str:
    h = hashlib.sha256()
    with Path(path).open("rb") as fh:
        while chunk := fh.read(chunk_size):
            h.update(chunk)
    return h.hexdigest()


def get_git_revision(cwd: str | Path = ".") -> str:
    try:
        res = subprocess.run(
            ["git", "rev-parse", "--short=12", "HEAD"],
            cwd=str(cwd),
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout.strip()
    except Exception:
        pass
    return "uncommitted"


def get_runtime_versions() -> dict[str, Any]:
    packages = [
        "numpy",
        "pandas",
        "scipy",
        "scikit-learn",
        "torch",
        "fastapi",
        "uvicorn",
        "pydantic",
        "pyarrow",
        "matplotlib",
        "python-docx",
    ]
    versions: dict[str, str | None] = {}
    for pkg in packages:
        try:
            versions[pkg] = importlib.metadata.version(pkg)
        except importlib.metadata.PackageNotFoundError:
            versions[pkg] = None
    return {
        "os": platform.platform(),
        "python": sys.version.split()[0],
        "packages": versions,
    }
