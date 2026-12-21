# SolarSymphony

**Official academic project title:** *Renewable Energy Forecasting & Smart Grid Balancing*  
**Technical subtitle:** *Uncertainty-Aware Forecasting, Predictive Energy Management, and Coordinated Control for a Building-Scale Solar Microgrid*

SolarSymphony is a local-first, reproducible microgrid software product integrating six core elements in one cohesive architecture:
1. **Uncertainty-Aware Multi-Horizon Forecasting** (`t+1..t+15`, reporting 1-, 5-, and 15-min horizons; Persistence, Ridge, `HistGradientBoostingRegressor`, and RTX 5060 PyTorch GRU with split-conformal 90% intervals).
2. **Smart-Grid Balancing & Dispatch** (`no_battery`, `reactive_ramp`, `fixed_reserve`, `forecast_aware` 15-step optimizer, `adaptive_reserve` ordered error-block replay).
3. **Deterministic Plant Simulator Core** (strict binding sign convention, independent constraint enforcement, historical replay + seeded synthetic scenarios).
4. **In-Process Multi-Agent Coordination** (typed Pydantic v2 `ForecastAgent`, `BatteryAgent`, `LoadAgent`, `Coordinator` vs centralized controller benchmark).
5. **Predictive Deficit Detection & Demand Response** (point + adverse-scenario shortfall detection, window-feasible `pump_01` illustrative flexible task scheduler).
6. **Fault Tolerance & Recovery** (schema, freshness, range, stuck-sensor, MAD spike, battery bias checks; genuine cloud-drop false-alarm control; hysteresis recovery).

> **Honesty & Safety Notice:** Software grid exchange is simulated. Simulator-only runs are **not** labelled validated physical digital twins. Optional ESP32 HIL firmware (`firmware/esp32/`) and USB-serial adapter are disconnected by default and **not physically validated**.

## Binding Sign Convention
- `N_t = load_w_t - pv_w_t` (W)
- `B_t > 0` = battery discharging into bus; `B_t < 0` = battery charging from bus
- `G_t = N_t - B_t` (`G_t > 0` = grid import, `G_t < 0` = grid export)
- `E_{t+1} = E_t - max(B_t, 0)*dt_h/eta_discharge + max(-B_t, 0)*dt_h*eta_charge`
- Defaults: `500 Wh`, SOC `15%–85%`, `±400 W`, directional `eta_charge = eta_discharge = 0.95` (`0.9025` round-trip), `100 W/min` ramp assumption.

## Quick Start (Windows PowerShell)
```powershell
# Inspect hardware & CUDA runtime
.\.venv\Scripts\python.exe -m microgrid.cli hardware

# Run unit & integration tests + linting
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m ruff check src tests
.\.venv\Scripts\python.exe -m ruff format --check src tests

# Download & prepare NIST NZERTF Year 2 dataset (raw files kept outside Git)
.\.venv\Scripts\python.exe -m microgrid.cli data download --config configs/data.yaml
.\.venv\Scripts\python.exe -m microgrid.cli data inspect --config configs/data.yaml

# Train forecasting ladder (RTX 5060 CUDA via --device auto)
.\.venv\Scripts\python.exe -m microgrid.cli train --config configs/forecast.yaml --device auto
.\.venv\Scripts\python.exe -m microgrid.cli evaluate-forecast --config configs/forecast.yaml --split test

# Run replay, full comparison suite, figures & DOCX report
.\.venv\Scripts\python.exe -m microgrid.cli replay --config configs/run.yaml --overwrite
.\.venv\Scripts\python.exe -m microgrid.cli compare --config configs/scenarios.yaml
.\.venv\Scripts\python.exe -m microgrid.cli report

# Start Local API (Terminal 1) and React/WebGL Console (Terminal 2)
.\.venv\Scripts\python.exe -m microgrid.cli serve --host 127.0.0.1 --port 8000
npm --prefix frontend run dev
# Dashboard: http://127.0.0.1:5173
```

## Documentation
- [docs/PLAN.md](docs/PLAN.md) — Milestone plan & status
- [docs/DECISIONS.md](docs/DECISIONS.md) — Architecture decision log
- [docs/DATA_DICTIONARY.md](docs/DATA_DICTIONARY.md) — Dataset comparison, channels, scaling & caveats
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Module boundaries & data flow
- [docs/API.md](docs/API.md) — REST/SSE/WS endpoints & Pydantic contracts
- [docs/EXPERIMENT_PROTOCOL.md](docs/EXPERIMENT_PROTOCOL.md) — Splits, metrics, ablations
- [docs/SAFETY.md](docs/SAFETY.md) — Electrical, software & honesty boundaries
- [docs/USER_GUIDE.md](docs/USER_GUIDE.md) — Dashboard guide
- [docs/ASSET_ATTRIBUTION.md](docs/ASSET_ATTRIBUTION.md) — Open-source assets & attribution
- [reports/final/SolarSymphony_Academic_Report.docx](reports/final/SolarSymphony_Academic_Report.docx) — Full editable academic Word report
