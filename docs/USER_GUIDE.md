# SolarSymphony User Guide (`docs/USER_GUIDE.md`)

## Quick Start (Windows PowerShell)
```powershell
# 1. Inspect runtime & GPU
.\.venv\Scripts\python.exe -m microgrid.cli hardware

# 2. Run automated tests & linting
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m ruff check src tests

# 3. Launch local FastAPI backend (Terminal 1)
.\.venv\Scripts\python.exe -m microgrid.cli serve --host 127.0.0.1 --port 8000

# 4. Launch React/WebGL dashboard (Terminal 2)
npm --prefix frontend run dev
# Open http://127.0.0.1:5173
```

## Dashboard Walkthrough
- **Command Centre:** Live KPI cards (PV, Load, Net Demand, Battery SOC, Grid Exchange, Health), interactive 3D power-flow scene, recent power balance chart, decision reason & run summary.
- **Live Energy Scene:** Full-viewport Three.js architectural microgrid with click-to-inspect nodes (PV / Battery / Building / Grid / Bus) and an accessible **2D Fallback** button.
- **Forecast Studio:** Locked-test actual vs predicted curves (`pv_w`, `load_w`, `net_demand_w`), `+1 / +5 / +15 min` horizon switcher, 90% split-conformal bands, and model ladder metrics table.
- **Energy Control:** Requested vs plant-enforced applied `B_t`, battery energy & adaptive reserve bands, grid ramp vs ±100 W/min assumption, and decision audit log.
- **Simulator / Twin:** Launch reproducible historical replays or synthetic scenarios (`seed`, `initial_soc`, `ramp_limit`, DR & fault toggles) + interactive Play/Pause/Scrub playback.
- **Deficit & DR:** Projected shortfall timeline, illustrative `pump_01` flexible task queue, completion/delay metrics, and critical-load protection readout.
- **Fault Monitor:** Degraded-mode banner, fault flag timeline, detection/false-alarm/cloud-control metrics, and hysteresis recovery event log.
- **Experiments:** Paired daily locked-test comparison, ramp-vs-throughput trade-offs, adaptive-reserve ablations, centralized vs coordinated latency, and embedded 300-DPI figures.
- **Data & Models:** Dataset provenance, SHA-256 hashes, cross-meter verification, missingness audit, winning validation models, and GPU metadata.
- **System / Hardware:** Backend health, CUDA runtime, ESP32 serial status (offline by default), and HIL JSON contract preview.
