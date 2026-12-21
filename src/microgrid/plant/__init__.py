"""Deterministic microgrid plant simulator core."""

from .scenarios import SCENARIO_REGISTRY, generate_scenario, list_scenarios
from .simulator import (
    FeasibilityEnvelope,
    PlantState,
    compute_feasible_battery_bounds,
    compute_ramp_battery_band,
    step_plant,
)

__all__ = [
    "FeasibilityEnvelope",
    "PlantState",
    "SCENARIO_REGISTRY",
    "compute_feasible_battery_bounds",
    "compute_ramp_battery_band",
    "generate_scenario",
    "list_scenarios",
    "step_plant",
]
