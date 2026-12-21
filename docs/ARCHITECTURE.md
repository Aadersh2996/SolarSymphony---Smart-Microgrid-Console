# System Architecture (`docs/ARCHITECTURE.md`)

SolarSymphony implements all six required microgrid capabilities as **one integrated, local-first software system** with clean module boundaries:

1. **Uncertainty-Aware Forecasting** (`src/microgrid/forecast/`): Strictly causal features, persistence → Ridge → `HistGradientBoostingRegressor` (point + quantile) → compact PyTorch GRU (`cuda:0` RTX 5060), split-conformal 90% prediction intervals calibrated on `calibration`, selected strictly on `validation`, evaluated on `locked_test`.
2. **Smart-Grid Balancing** (`src/microgrid/control/`): `no_battery`, `reactive_ramp`, `fixed_reserve`, `forecast_aware` (15-step L-BFGS-B rolling MPC-style planner), and `adaptive_reserve` (ordered calibration error-block library vs IID ablation, optional reserve check).
3. **Deterministic Simulator Core** (`src/microgrid/plant/`): Independent plant step enforcing physical energy limits, directional efficiencies (`0.95` charge, `0.95` discharge; `0.9025` round-trip), ramp-band intersection, curtailment, and unserved load. Modes: `replay` (historical), `scenario` (seeded synthetic), `hil` (ESP32 serial + simulated plant), `physical` (disconnected by default).
4. **In-Process Multi-Agent Coordination** (`src/microgrid/agents/`): `ForecastAgent`, `BatteryAgent`, `LoadAgent`, and `Coordinator` communicating via Pydantic v2 typed messages (`v`, `run_id`, `step`, `timestamp_utc`, `status`, units), rejecting stale/mismatched messages and applying explicit fallbacks on timeouts/failures.
5. **Predictive Deficit Detection & Demand Response** (`src/microgrid/scheduling/`): Estimates point and adverse-scenario shortfalls across the 15-minute window and schedules eligible flexible tasks (`pump_01` illustrative example) before deadlines while prioritizing critical loads.
6. **Fault Tolerance & Recovery** (`src/microgrid/faults/`): Deterministic timestamp freshness/ordering, range, stuck-sensor, MAD upward-spike (preserving genuine cloud drops), and battery-physics consistency checks with hysteresis recovery (`recovery_consecutive_valid = 5`) and optional Isolation Forest ablation.

## Data Flow (Per 1-Minute Step `t`)
```
Trace/Sensor Observation (t)
  → FaultQualityMonitor (no truth labels!)
  → ForecastAgent (causal features ≤ t → t+1..t+15, 90% CI)
  → BatteryAgent (feasible [−P_ch, +P_dis] & error-block reserves)
  → LoadAgent (deficit detection + flexible task window scheduling)
  → Coordinator (reconcile, enforce priorities, log reason & latency)
  → Plant Simulator (independent enforcement, energy balance check)
  → Atomic Logs (steps.csv, metrics.json, manifest.json, events.json, SQLite)
  → FastAPI (127.0.0.1:8000) → React/TypeScript/Three.js Dashboard (+ 2D fallback)
```

## Non-Negotiable Boundaries
- `plant` never imports `control`, `forecast`, `agents`, or `api`.
- All core modules are callable from CLI/pytest without a browser or ESP32.
- Simulator-only execution is **never** labelled as a validated physical digital twin.
