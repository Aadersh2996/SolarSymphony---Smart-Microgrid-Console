# SolarSymphony Implementation Plan (`docs/PLAN.md`)

**Status Legend:** `[ ]` Pending · `[~]` In Progress · `[x]` Completed · `[!]` Blocked / Deferred

## Phase 0 — Discover, Inspect, and Plan
- [x] Inspect workspace and verify all 3 source documents present & read completely
- [x] Probe OS, CPU (16 cores), RAM (16.87 GB total / 3.72 GB free), disk (`D:` 57.8 GiB free), Python 3.10.11, Node v24.15.0, npm 11.12.1, pnpm 12.21.0, Git 2.54.0
- [x] Verify NVIDIA GeForce RTX 5060 Laptop GPU (8151 MiB, Driver 621.47, CUDA UMD 13.5) and PyTorch `2.11.0+cu128` (`cuda_available=True`, `8.52 GB`)
- [x] Create `AGENTS.md`, `docs/PLAN.md`, `docs/DECISIONS.md`, `docs/RESEARCH_LOG.md`, `docs/EXPERIMENT_PROTOCOL.md`

## Phase 1 — Repository Scaffold, Contracts, and Plant Simulator
- [~] Create directory layout, `pyproject.toml`, `.gitignore`, `.env.example`, `LICENSE`, `configs/*.yaml`
- [ ] Initialize local Git repository and `.venv` (`--system-site-packages`) with editable install
- [ ] Implement `src/microgrid/config.py` and `src/microgrid/contracts.py` (Pydantic v2 strict schemas, sign/unit invariants)
- [ ] Implement deterministic plant simulator (`src/microgrid/plant/simulator.py`) + offline synthetic fixture + hand-check unit tests
- [ ] Milestone commit & verify `pytest` + `ruff`

## Phase 2 — Dataset Discovery, Download, Audit, and Splits
- [ ] Research & verify NIST NZERTF Year 2 (`2015-data-files`), NREL PVDAQ (OEDI), Dingle Peninsula, and NASA POWER metadata/terms
- [ ] Implement repeatable downloader + SHA-256 manifest recorder + schema inspector (`src/microgrid/data/`)
- [ ] Download NIST NZERTF `Metadata-minute.csv`, `PV-minute.csv`, `Elec-minute.csv`, `OutEnv-minute.csv` (keep raw files outside Git)
- [ ] Optionally fetch small NASA POWER Indian-coordinate hourly sample for external context (clearly labelled gridded reanalysis/model)
- [ ] Verify channel names, units (W vs Wh/kWh), DST/UTC conversion, daily resets, August/outage gaps, scaling factor
- [ ] Build cleaned 1-minute Parquet series, quality flags, imputation comparison, audit JSON/plots, and leakage-safe 4-way split manifest
- [ ] Write `docs/DATA_DICTIONARY.md`

## Phase 3 — Forecasting Pipeline & RTX 5060 Training
- [ ] Leakage-safe feature builder (past lags 1/5/15/30/60, past rolling stats, cyclical time, lagged outdoor weather where valid) + automated leakage tests
- [ ] Implement Persistence baseline (`t+1..t+15`, reporting 1, 5, 15 min)
- [ ] Implement Ridge regression multi-horizon model
- [ ] Implement `HistGradientBoostingRegressor` compact tree baseline (point + quantile loss)
- [ ] Implement direct net-demand (`load - PV`) experimental model for comparison
- [ ] Implement compact PyTorch GRU temporal model on RTX 5060 CUDA (`--device auto`), with live epoch logs, best-val checkpoint, early stopping, resume, and GPU memory logging
- [ ] Split-conformal / symmetric calibration residual intervals (90% nominal), physical PV clipping, validation-only selection, locked-test evaluation
- [ ] Save model manifests, checkpoints, metrics JSON/CSV

## Phase 4 — Control, Scheduling, Faults, and Multi-Agent Coordinator
- [ ] Implement controllers: `no_battery`, `reactive_ramp`, `fixed_reserve` (validation-tuned), `forecast_aware` (15-step rolling optimization/MPC), `adaptive_reserve` (ordered calibration error-block replay vs IID ablation, reserve-check toggle)
- [ ] Implement predictive deficit detector (point + adverse interval) and flexible-load scheduler (`pump_01` illustrative 30 W / 60 Wh / 2 h window + no-benefit scenario)
- [ ] Implement fault/quality validator (schema, freshness, ordering, range, stuck, bias, rolling stats, optional Isolation Forest ablation), fault injector (incl. genuine cloud drop), hysteresis recovery
- [ ] Implement typed in-process agents (`ForecastAgent`, `BatteryAgent`, `LoadAgent`, `FaultQualityMonitor`, `Coordinator`) with timeout/stale rejection + centralized vs coordinated comparison
- [ ] Implement scenario generator (all required scenarios, seeded & reproducible)
- [ ] Implement metrics engine (forecast, energy/control, DR, fault, agent latency) & SQLite/manifest experiment runner with atomic temp-dir write-and-rename

## Phase 5 — FastAPI Backend, WebSocket/SSE, and ESP32 Template
- [ ] Implement FastAPI local server (`127.0.0.1:8000`) with all required REST endpoints, validation (422/404/409), concurrency limit, pause/resume/stop, SSE & WebSocket streaming
- [ ] Implement `src/microgrid/transport/serial_adapter.py` (newline-delimited JSON, lazy `pyserial`, timeout/fallback)
- [ ] Create `firmware/esp32/` ESP-IDF C firmware template matching exact binding convention & protocol (explicitly marked untested on physical hardware)
- [ ] API integration tests

## Phase 6 — Premium React/TypeScript/WebGL Dashboard
- [ ] Scaffold `frontend/` (Vite + React + TypeScript + Tailwind CSS + Framer Motion + Three.js/React Three Fiber + Recharts + Lucide icons)
- [ ] Design deliberate Dark + Light energy-intelligence theme tokens, typography, accessible focus/ARIA, reduced-motion toggle
- [ ] Build 10 connected screens: Command Centre, Live Energy Scene (3D + 2D fallback), Forecast Studio, Energy Control, Digital Twin/Simulator, Deficit & Demand Response, Reliability/Fault Monitor, Experiments & Results, Data & Models, System/Hardware
- [ ] Verify `npm run build` + typecheck + lint
- [ ] Launch backend + frontend and verify interactive flows + capture real screenshots via browser subagent (desktop & narrow)

## Phase 7 — Locked Experiments, Figures & Reproducibility Verification
- [ ] Run full locked-test comparisons, paired daily metrics, ablations (uncertainty, adaptive reserve, ordered vs IID blocks, reserve check, scheduling, fault fallback, centralized vs coordinated)
- [ ] Generate high-DPI (300 DPI) publication figures directly from saved run logs & data audits (`src/microgrid/reporting/figures.py`)
- [ ] Verify seed reproducibility & full test suite (`pytest`, `ruff check`, `ruff format --check`)

## Phase 8 — Academic Word Report & Final Handoff
- [ ] Conduct fresh literature verification for IEEE references (all DOIs/URLs verified, zero fabricated citations)
- [ ] Generate editable `.docx` report in `reports/final/` (front matter, dynamic TOC, Chapters 1–11, Appendices A–F, editable tables, equations, high-DPI figures, strict status table)
- [ ] Inspect DOCX structure/XML/completeness and verify all paths
- [ ] Write complete `README.md`, `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/SAFETY.md`, `docs/USER_GUIDE.md`, `docs/ASSET_ATTRIBUTION.md`
- [ ] Final Git commit checkpoint and structured handoff message with exact tested commands
