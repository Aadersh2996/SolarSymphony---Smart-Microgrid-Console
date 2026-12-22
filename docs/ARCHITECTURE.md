# Architecture Overview

SolarSymphony groups forecasting, dispatch, simulation, fault checks, demand response, and typed agent coordination into one local Python package plus a React dashboard.

## Modules
- `forecast/` — causal lags/rolling/cyclical/weather features; Persistence, Ridge, `HistGradientBoostingRegressor`, and PyTorch GRU with split-conformal 90% intervals (`calibration` residuals, `validation` selection, `locked_test` evaluation).
- `control/` — `no_battery`, `reactive_ramp`, `fixed_reserve`, `forecast_aware` (15-step L-BFGS-B planner), and `adaptive_reserve` (ordered calibration error-block library).
- `plant/` — decoupled deterministic simulator enforcing SOC bounds, directional efficiency (`0.95` each way, `0.9025` round-trip), power limits, and ramp-band intersections. Supports `replay`, `scenario`, `hil` (template), and `physical` (disconnected).
- `agents/` — in-process `ForecastAgent`, `BatteryAgent`, `LoadAgent`, and `Coordinator` passing strict Pydantic v2 messages (`v`, `run_id`, `step`, timestamps, units) with stale/mismatch rejection and fallbacks.
- `scheduling/` — point and adverse-scenario deficit estimates plus deadline-aware flexible-load scheduling (`pump_01` illustrative task).
- `faults/` — schema, timestamp freshness, range, non-zero stuck sensor, asymmetric upward-spike MAD rule (preserves true downward cloud drops), and battery-physics consistency checks with `n=5` hysteresis recovery. Includes an `IsolationForest` ablation.
- `api/` & `transport/` — localhost FastAPI (`127.0.0.1:8000`) with REST/SSE/WebSocket plus an optional disconnected-by-default ESP32 serial adapter.

## Per-Step Flow (1 min)
```text
Observation (t)
  -> FaultQualityMonitor
  -> ForecastAgent (features <= t -> t+1..t+15, 90% CI)
  -> BatteryAgent (feasible range + reserve bounds)
  -> LoadAgent (deficit + flexible task schedule)
  -> Coordinator (reconcile & log reason/latency)
  -> Plant simulator (independent constraint enforcement)
  -> steps.csv / metrics.json / manifest.json / events.json / SQLite
  -> FastAPI -> React + Three.js dashboard (or 2D fallback)
```

## Boundaries
- `plant` does not import `control`, `forecast`, `agents`, or `api`.
- Core modules run from CLI or `pytest` without a browser or ESP32.
- Simulator runs are not labelled as a validated physical digital twin.
