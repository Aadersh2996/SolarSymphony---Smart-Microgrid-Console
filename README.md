<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="frontend/public/bg-dark.jpg" />
  <source media="(prefers-color-scheme: light)" srcset="frontend/public/bg-light.jpg" />
  <img alt="SolarSymphony — Building-Scale Solar Microgrid Banner" src="frontend/public/bg-light.jpg" width="100%" />
</picture>

# ☀️ SolarSymphony

### *Renewable Energy Forecasting & Smart Grid Balancing*
**Uncertainty-Aware Forecasting, Predictive Energy Management, and Coordinated Control for a Building-Scale Solar Microgrid**

[![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)](pyproject.toml)
[![PyTorch CUDA](https://img.shields.io/badge/PyTorch-2.11%20%7C%20CUDA%2012.8-EE4C2C?logo=pytorch&logoColor=white)](src/microgrid/forecast/models.py)
[![FastAPI](https://img.shields.io/badge/FastAPI-REST%20%7C%20SSE%20%7C%20WS-009688?logo=fastapi&logoColor=white)](docs/API.md)
[![React + Three.js](https://img.shields.io/badge/Frontend-React%2018%20%7C%20TypeScript%20%7C%20Three.js-61DAFB?logo=react&logoColor=black)](frontend/package.json)
[![Dataset](https://img.shields.io/badge/Data-NIST%20NZERTF%20Y2%20(525%2C597%20min)-0A66C2)](docs/DATA_DICTIONARY.md)
[![Tests](https://img.shields.io/badge/Tests-20%2F20%20pytest%20%7C%20Ruff%20clean-10B981)](tests/)
[![ESP32 HIL](https://img.shields.io/badge/ESP32%20HIL-Template%20Only%20(Not%20Validated)-F59E0B)](docs/HARDWARE_INTEGRATION.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-slate.svg)](LICENSE)

> **Honesty & Safety Statement:** All software grid exchange (`G_t`) is **simulated**. Simulator-only results are **never** claimed to be a validated physical digital twin. The ESP32 USB-serial bridge and ESP-IDF C firmware template are **disconnected by default, uncompiled, and not physically validated**. Zero metrics, plots, tables, or citations in this repository are mocked or fabricated.

</div>

---

## Table of Contents

- [Overview & Six Integrated Pillars](#overview--six-integrated-pillars)
- [Implementation & Evidence Status](#implementation--evidence-status)
- [System Architecture](#system-architecture)
- [Binding Mathematical Formulation](#binding-mathematical-formulation)
- [Dataset Provenance, Audit & Splitting](#dataset-provenance-audit--splitting)
- [Uncertainty-Aware Forecasting (RTX 5060)](#uncertainty-aware-forecasting-rtx-5060)
- [Smart-Grid Control, Locked Replay & Sensitivity Sweep](#smart-grid-control-locked-replay--sensitivity-sweep)
- [Demand Response, Fault Tolerance & Multi-Agent Coordination](#demand-response-fault-tolerance--multi-agent-coordination)
- [Patent Draft Drawings & Publication Evidence](#patent-draft-drawings--publication-evidence)
- [WebGL Operations Console (10 Screens)](#webgl-operations-console-10-screens)
- [Local REST, SSE & WebSocket API](#local-rest-sse--websocket-api)
- [Optional ESP32 / Low-Voltage HIL Integration](#optional-esp32--low-voltage-hil-integration)
- [Quick Start (Windows PowerShell)](#quick-start-windows-powershell)
- [Verification & Quality Gates](#verification--quality-gates)
- [Repository Map & Deliverables](#repository-map--deliverables)
- [Verified Limitations & Roadmap](#verified-limitations--roadmap)
- [Verified References](#verified-references)
- [Documentation Index & License](#documentation-index--license)

---

## Overview & Six Integrated Pillars

**SolarSymphony** is a local-first, reproducible, single-building solar-first microgrid software platform — designed as **one cohesive system** rather than six disconnected scripts:

| # | Pillar | Core Implementation | Key Evidence |
|---|--------|---------------------|--------------|
| **1** | **Uncertainty-Aware Multi-Horizon Forecasting** | Causal 1-min pipeline predicting `t+1..t+15` (reporting `1`, `5`, `15 min`): **Persistence**, **Ridge**, **HistGradientBoosting** (point + quantile), and **PyTorch GRU** (`cuda:0`, RTX 5060) with split-conformal 90% intervals (`lower ≤ point ≤ upper`) | [Table 1](#forecast-results-table-1), Figs. 3–5, 12 |
| **2** | **Smart-Grid Balancing & Dispatch** | Five comparable policies on identical traces: `no_battery`, `reactive_ramp`, `fixed_reserve`, `forecast_aware` (15-step optimizer), and `adaptive_reserve` (ordered calibration error-block replay `(600 × 15)`) | [Table 2](#14-day-paired-locked-test-table-2), [Table 4](#90-run-ramp-sensitivity-sweep-table-4), Figs. 6–9, 15, 18 |
| **3** | **Deterministic Plant Simulator Core** | Decoupled physical step engine enforcing battery energy limits, power limits, directional efficiencies, and grid-ramp intersections independently of controllers; modes: `replay`, `scenario`, `hil` (template), `physical` (disconnected) | `0.0 W` max balance error, hand-check unit tests |
| **4** | **In-Process Multi-Agent Coordination** | Typed Pydantic v2 (`extra="forbid"`) `ForecastAgent`, `BatteryAgent`, `LoadAgent`, and `Coordinator` with run/step/version validation, stale rejection, and timeout fallbacks | Identical dispatch vs centralized (`+0.43 ms` mean overhead) |
| **5** | **Predictive Deficit & Demand Response** | Point + adverse-interval shortfall detection with window-feasible, deadline-aware flexible-task scheduling (`pump_01` illustrative 30 W / 60 Wh task + tight-window no-benefit control) | `56.0 Wh` shifted vs `0.0 Wh` no-benefit, Fig. 11 |
| **6** | **Fault Tolerance & Degraded Recovery** | Deterministic gates (schema, timestamp freshness, range, non-zero stuck sensor, asymmetric upward-spike MAD rule preserving true downward cloud drops, battery residual check) + consecutive-valid hysteresis recovery (`n=5`) | `100%` missing-PV recall, `0%` cloud-drop FAR, [Table 3](#fault-injection-evaluation-table-3), Fig. 10 |

**Core Scope Boundaries:** One building · Solar PV as the only required renewable source · **1-minute** simulation steps with a **15-minute** forecast/control horizon (never conflated with 15-min sampling) · Local-first operation (zero cloud accounts or paid APIs required) · Low-voltage isolated hardware only (optional).

---

## Implementation & Evidence Status

| Component | Status | Verification Scope |
|-----------|--------|--------------------|
| Core Python package (`src/microgrid/`), Pydantic v2 contracts, YAML configs | **Implemented & Tested** | `20/20` pytest unit/integration tests; Ruff lint & format clean |
| Deterministic plant simulator (`replay` + 11 seeded `scenario` modes) | **Implemented & Tested** | Hand-calculated energy conservation, clamping, sign-inversion & ramp-infeasibility tests |
| NIST NZERTF Year 2 pipeline (`525,597` 1-min rows) + NASA POWER 2024 JSON | **Downloaded & Audited** | SHA-256 manifests (`e81f337c8f35c84e`), PV meter cross-check (`r = 0.999619`), raw files kept outside Git |
| Forecasting ladder (Persistence, Ridge, HGB, PyTorch GRU on RTX 5060) | **Trained & Evaluated** | Leakage-safe 4-way chronological split; locked-test evaluation across ~75k issue times |
| 5 controllers, DR scheduler, Fault monitor, Multi-agent Coordinator | **Implemented & Evaluated** | 14-day locked-test comparison + 90-run ramp sweep + tight-ramp ablations |
| FastAPI backend (`127.0.0.1:8000`) + SQLite index + SSE/WebSocket | **Implemented & Verified** | REST/SSE/WS endpoints, validation (`404`/`409`/`422`), smoke test self-cleanup |
| React 18 / TypeScript / Vite / Three.js 10-screen console | **Built & Live** | `tsc --noEmit` & `vite build` (`0` errors); light-mode default + dark mode; 2D SVG fallback |
| 19 publication/patent figures (300 DPI) + 4 CSV/MD/LaTeX tables + 2 `.docx` reports | **Generated & Tracked** | Editable Word reports (`3.98 MB` + `0.39 MB`) + IEEE references `[1]–[15]` |
| ESP32 serial adapter (`ESP32SerialAdapter`) | **Implemented & Unit-Tested** | Protocol validation, stale/malformed/out-of-range fallback tests (`0.0 W`) |
| ESP-IDF firmware (`firmware/esp32/main/main.c`) | **Template Only (Uncompiled)** | Pending physical ESP32 board & ESP-IDF toolchain build |
| Physical low-voltage demonstrator / field validation | **Pending (Out of Scope v1)** | **Not physically validated** — disconnected by default (`SOLARSYMPHONY_ESP32_PORT=`) |
| Automated headless Chrome screenshot suite | **Environment Blocked** | Host Chrome remote debugging (`DevToolsActivePort`) not enabled; verified via HTTP probes + manual screenshots |

---

## System Architecture

Strict architectural isolation keeps `plant` independent from `control`/`forecast`/`agents`/`api`, `control` independent from `dashboard`/`transport`, and `forecast` strictly causal (past-only features, zero future leakage).

```mermaid
flowchart LR
    D["Data Layer\nNIST NZERTF Y2 + Scenarios\n1-min UTC"] --> Q["Fault & Quality Gate\nSchema, Freshness, Stuck,\nAsymmetric MAD, Bias"]
    Q --> F["Forecast Agent\nPersistence / Ridge / HGB / GRU\n90% Split-Conformal Intervals"]
    F --> R["Error-Block Reserve Library\n600 x 15 Ordered Calib Blocks"]
    Q --> L["Load & Deficit Agent\nShortfall + Flexible Tasks"]
    Q --> B["Battery Agent\nFeasible Limits + Reserves"]
    F --> C["Typed-Contract Coordinator\nPydantic v2 (v, run_id, step)\nTimeout Fallback = 0 W"]
    R --> C
    L --> C
    B --> C
    C --> P["Independent Plant Simulator\nEnforces Bounds & Ramp Band\nB_requested vs B_applied"]
    P --> S["Audit Store & FastAPI\n127.0.0.1:8000 · SQLite\nREST / SSE / WS · Manifests"]
    S --> UI["React + Three.js Console\n127.0.0.1:5173 · 10 Screens\nLight/Dark + 2D Fallback"]
    C -. "Optional Disconnected\n115200 baud NDJSON" .-> H["ESP32 HIL Template\nNot Physically Validated"]
```

<p align="center">
  <img src="reports/figures/fig01_system_architecture.png" alt="Figure 1 — SolarSymphony System Architecture" width="95%" />
  <br />
  <sub><b>Fig. 1.</b> Implemented end-to-end SolarSymphony software architecture, showing strict module decoupling, causal forecast path, independent plant constraint enforcer, and disconnected-by-default ESP32 HIL boundary.</sub>
</p>

---

## Binding Mathematical Formulation

One identical mathematical convention is enforced across Python, Pydantic API contracts, dashboard labels, 3D particle flow directions, plots, tests, the Word report, and the ESP32 C firmware template.

- **Units:** Power in watts (`W`), energy in watt-hours (`Wh`), step duration `step_seconds` (`60` s default → `dt_h = step_seconds / 3600 = 1/60 h`). After validation: `pv_w >= 0`, `load_w >= 0`.
- **Net demand:**

$$N_t = \text{load}_{w,t} - \text{pv}_{w,t}$$

- **Battery power sign convention (immutable):**
  - `B_t > 0` → **discharging** into the bus
  - `B_t < 0` → **charging** from the bus
- **Simulated grid exchange:**

$$G_t = N_t - B_t \qquad (G_t > 0 \text{ import}, \quad G_t < 0 \text{ export}, \quad G_t = 0 \text{ balanced})$$

- **Battery energy update (directional efficiencies, NOT round-trip):**

$$E_{t+1} = E_t - \frac{\max(B_t, 0)\,\Delta t_h}{\eta_{\text{discharge}}} + \max(-B_t, 0)\,\Delta t_h\,\eta_{\text{charge}}$$

- **Independent plant feasibility clamping** (`E_min = C · SOC_min`, `E_max = C · SOC_max`):

$$B_{\max,\text{dis}} = \min\!\left(P_{\max,\text{dis}},\; \frac{\max(0, E_t - E_{\min})\,\eta_{\text{discharge}}}{\Delta t_h}\right)$$

$$B_{\max,\text{chg}} = \min\!\left(P_{\max,\text{chg}},\; \frac{\max(0, E_{\max} - E_t)}{\eta_{\text{charge}}\,\Delta t_h}\right)$$

$$B_{\text{applied}} = \operatorname{clip}\!\left(B_{\text{requested}},\; -B_{\max,\text{chg}},\; B_{\max,\text{dis}}\right)$$

- **Grid-ramp band intersection:** For ramp allowance `R` (W/step) and previous grid exchange `G_{t-1}`, the target grid interval `[G_{t-1} - R, G_{t-1} + R]` maps to battery interval `[N_t - (G_{t-1} + R), N_t - (G_{t-1} - R)]`, intersected with `[-B_max_chg, B_max_dis]`. If empty, the plant picks the closest feasible action and **explicitly flags** an unavoidable ramp violation.
- **Hand-check verification:** `B = +200 W` discharge for `1 min` at `η_discharge = 0.95` reduces `E` by `200 × (1/60) / 0.95 ≈ 3.5088 Wh`. With `N = 600 W`, `G = 600 − 200 = +400 W` import.
- **Default configurable rig assumptions (`configs/plant.yaml`):** `500 Wh` capacity · SOC `15%–85%` (`75–425 Wh`) · `±400 W` limits · `η_charge = η_discharge = 0.95` (**round-trip = `0.9025`, NOT `0.95`**) · initial SOC `50%` (`250 Wh`) · `R = 100 W/min` (sensitivity-tested across `20–150 W/min`).

---

## Dataset Provenance, Audit & Splitting

All raw files remain untouched outside Git in `data/raw/` with SHA-256 checksums in `data/manifests/`. Full details and channel selection rules live in [docs/DATA_DICTIONARY.md](docs/DATA_DICTIONARY.md).

| Dataset | Source / DOI | Sampling & Coverage | Size / Status | Role in SolarSymphony | Key Limitations |
|---------|-------------|---------------------|---------------|-----------------------|-----------------|
| **NIST NZERTF Year 2** | [pages.nist.gov/netzero/data.html](https://pages.nist.gov/netzero/data.html) (`2015-data-files`, Public Domain) | **1-minute**, `2015-02-01 05:02Z` → `2016-02-01 04:58Z` (**525,597** rows) | ~1.15 GiB, 6 CSVs (**Downloaded & Prepared**) | **Primary core** PV + whole-building load + pyranometer/weather | U.S. temperate residential test home (emulated 4-person schedule), NOT an Indian campus |
| **NASA POWER API (Bengaluru)** | [power.larc.nasa.gov](https://power.larc.nasa.gov/) (Open Earth data) | **Hourly**, `2024-01-01` → `2024-12-31` (`12.9716°N, 77.5946°E`) | Small JSON (**Downloaded**) | External Indian irradiance context only | Gridded satellite/reanalysis (`CERES/MERRA-2`), NOT a local 1-min pyranometer |
| **NREL PVDAQ (OEDI)** | DOI `10.25984/1846021` (Legacy V3 API decommissioned) | Typically **15-minute** | Not downloaded | Documented PV-only cross-site candidate | No matched building electrical load; coarser than 1-min core |
| **Dingle Peninsula (Ireland)** | *Scientific Data* (2026), DOI `10.1038/s41597-026-07186-3` (CC BY 4.0) | **30-minute** | Not downloaded | Supplementary conceptual EV/battery/tariff context | Too coarse for 1-min short-horizon forecasting |

### Key Data-Quality & Integrity Findings (NIST NZERTF Y2)
- **Processed artifact:** `data/processed/nist_nzertf_y2_minute.parquet` (`sha256: e81f337c8f35c84eb713f4513b4f10e386a8441abcb631c4e2b8f670e1f277d5`).
- **Uniform scaling:** Raw channels preserved intact (`pv_w_raw` max `10,284.3 W`, `load_w_raw` max `14,367.0 W`). Scaled uniformly by **`×0.04`** for the `500 Wh` bench-scale rig (`pv_max = 411.4 W`, `load_mean = 57.8 W`), preserving PV-to-load ratio.
- **Redundant PV meter cross-check:** Inverter total (`PV_Watts3PhTotalW3PhT1 + T2`) vs redundant shunt (`n = 515,771` paired rows): Pearson **`r = 0.999619`**, **MAE `31.86 W`**.
- **Load-channel hygiene:** Excluded `Elec_PowerPV1of2`/`PV2of2` (inverter feed-in, NOT load) and **21 instrumentation channels** (`Subsystem == Instr` / `PlugsInst*`). Filtered metadata-documented HVAC glitches (`-17,087 W`) and clamped 148 standby negative inverter ticks to `0 W`.
- **Missingness & outage audit:** `1.005%` PV missing, `1.709%` Load missing; 7 gaps ≥ 60 min (longest: **4,323 min**, Oct 20–23, 2015).
- **Why zero-fill is forbidden (masked training check):** `n = 1,192` PV / `n = 1,158` load masked rows — zero-fill gives **PV MAE `1,808.6 W`** vs **`149.9 W`** linear, and **Load MAE `1,542.4 W`** vs **`173.1 W`** linear. Linear interpolation (`≤ 3 min`) is applied strictly to feature continuity; **imputed target rows are excluded from evaluation**.
- **Chronological 4-way split (no shuffling, boundary-crossing windows excluded):** `train` (60%, Feb–Sep 2015) · `calibration` (15%) · `validation` (10%) · `locked_test` (15%, **Dec 8, 2015 – Feb 1, 2016** — winter heating season shift!).

<table>
  <tr>
    <td width="34%"><img src="reports/figures/fig02_data_audit_monthly.png" alt="Fig. 2 Monthly Data Audit" width="100%" /><br /><sub><b>Fig. 2.</b> NIST NZERTF Year 2 monthly PV/load profiles & missingness/outage audit (525,597 1-min rows).</sub></td>
    <td width="33%"><img src="reports/figures/fig14_imputation_and_meter_crosscheck.png" alt="Fig. 14 Meter Cross-Check and Imputation" width="100%" /><br /><sub><b>Fig. 14.</b> Inverter-vs-shunt cross-check (<code>r=0.999619</code>) and empirical proof against zero-filling gaps.</sub></td>
    <td width="33%"><img src="reports/figures/fig17_india_nasa_power_context.png" alt="Fig. 17 NIST vs NASA POWER Bengaluru" width="100%" /><br /><sub><b>Fig. 17.</b> External-validity contrast: NIST pyranometer vs NASA POWER 2024 hourly Bengaluru irradiance.</sub></td>
  </tr>
</table>

---

## Uncertainty-Aware Forecasting (RTX 5060)

- **Hardware verified at runtime:** `NVIDIA GeForce RTX 5060 Laptop GPU` (`8,151 MiB` VRAM, driver `621.47`, `torch 2.11.0+cu128`, `cuda:0`), peak GRU training VRAM **`305.6 MB`**.
- **Causal features:** Past-only lags (`1, 5, 15...`), rolling stats, cyclical time-of-day/day-of-week encodings, historical weather/irradiance, and quality flags (verified by automated perturbation leakage unit test).
- **Calibration:** Split-conformal residual quantiles estimated strictly on `calibration` (`nominal 90%` coverage) per horizon `h+1..h+15`, with physical PV clipping. Model selection uses `validation` overall `1..15 min` RMSE **only** (never tuned on `locked_test`).

### Forecast Results (Table 1)

*Locked-test forecasting performance across horizons (NIST NZERTF Year 2, `×0.04` scaled; `*` = validation winner).*

| Target | Model | ValRMSE (W) | TestMAE (W) | TestRMSE (W) | h1RMSE | h5RMSE | h15RMSE | PICP90 | MPIW (W) |
|--------|-------|-------------|-------------|--------------|--------|--------|---------|--------|----------|
| `pv_w` | persistence | 21.23 | 6.12 | 23.54 | 15.12 | 21.40 | 28.24 | 93.6% | 26.85 |
| `pv_w` | ridge | 19.43 | 8.68 | 21.65 | 13.87 | 19.84 | 25.65 | 93.8% | 36.28 |
| `pv_w` | hgb | 18.89 | 6.96 | 21.80 | 15.71 | 20.55 | 24.76 | 94.4% | 39.47 |
| **`pv_w*`** | **gru** | **18.50** | 7.50 | **21.48** | 15.39 | 19.84 | 24.83 | 93.4% | 35.15 |
| `load_w` | persistence | 29.42 | 19.35 | 41.02 | 19.18 | 37.25 | 47.81 | 79.8% | 70.62 |
| `load_w` | ridge | 26.28 | 20.17 | 33.38 | 18.12 | 32.03 | 37.05 | 84.0% | 61.93 |
| `load_w` | hgb | 20.79 | 15.67 | 27.51 | 15.92 | 26.81 | 30.73 | 81.5% | 47.01 |
| **`load_w*`** | **gru** | **20.45** | **15.30** | 28.19 | 17.29 | 27.19 | 31.43 | 84.1% | 48.73 |
| `net_demand_w` | persistence | 36.44 | 23.88 | 47.61 | 24.43 | 43.14 | 55.98 | 87.1% | 102.62 |
| `net_demand_w` | ridge | 33.27 | 24.35 | 40.12 | 22.86 | 37.93 | 45.55 | 89.9% | 102.91 |
| `net_demand_w` | hgb | 29.52 | 20.73 | 36.12 | 22.08 | 33.97 | 41.12 | 90.4% | 89.10 |
| **`net_demand_w*`** | **gru** | **29.00** | 21.13 | 37.48 | 23.45 | 35.43 | 42.63 | 89.6% | 90.28 |

> **Honest Interpretation:** GRU achieved the lowest **validation** RMSE on all three targets (selection criterion), beating Persistence on locked test RMSE by **−8.8%** (PV), **−31.3%** (Load), and **−21.3%** (Net Demand). On `locked_test`, `hgb` narrowly beat `gru` on Load RMSE (`27.51` vs `28.19 W`) and Net Demand RMSE (`36.12` vs `37.48 W`). Winter heating seasonal shift (`train` Feb–Sep vs `test` Dec–Feb) caused Load PICP under-coverage (`81.5%–84.1%` vs `90%` nominal) — reported transparently without post-hoc test tuning.

<table>
  <tr>
    <td width="50%"><img src="reports/figures/fig03_forecast_pv_90ci.png" alt="Fig. 3 PV Forecast with 90% CI" width="100%" /><br /><sub><b>Fig. 3.</b> Locked-test PV actual vs GRU forecast with 90% split-conformal intervals.</sub></td>
    <td width="50%"><img src="reports/figures/fig04_forecast_load_90ci.png" alt="Fig. 4 Load Forecast with 90% CI" width="100%" /><br /><sub><b>Fig. 4.</b> Locked-test whole-building load vs GRU forecast with 90% intervals (winter peaks).</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/figures/fig05_gru_training_curves.png" alt="Fig. 5 GRU Training Curves" width="100%" /><br /><sub><b>Fig. 5.</b> Actual RTX 5060 PyTorch GRU training/validation loss curves & early stopping.</sub></td>
    <td width="50%"><img src="reports/figures/fig12_horizon_error_and_calibration.png" alt="Fig. 12 Horizon Error and Calibration" width="100%" /><br /><sub><b>Fig. 12.</b> RMSE and empirical 90% interval coverage (PICP) across 1-, 5-, and 15-min horizons.</sub></td>
  </tr>
</table>

---

## Smart-Grid Control, Locked Replay & Sensitivity Sweep

Every controller replays the **exact same** input traces, initial SOC (`50%`, `250 Wh`), battery bounds (`75–425 Wh`, `±400 W`), and directional efficiencies (`η_charge = η_discharge = 0.95`).

### 14-Day Paired Locked-Test (Table 2)

*500 Wh, `±400 W`, `100 W/min` ramp assumption (`mean ± SD` where shown).*

| Controller | Days | CumRampExc (W) | Viol/day | WorstRamp (W) | Throughput (Wh) | Term ΔE (Wh) | Latency (ms) |
|------------|------|----------------|----------|---------------|-----------------|--------------|--------------|
| `no_battery` | 14 | 1034.47 ± 1158.78 | 14.21 | 191.77 | 0.0 | 0.0 | 0.063 |
| `reactive_ramp` | 14 | **0.0 ± 0.0** | **0.0** | 94.15 | 15.09 | −1.94 | 0.067 |
| `fixed_reserve` | 14 | **0.0 ± 0.0** | **0.0** | 94.15 | 15.09 | −1.94 | 0.074 |
| `forecast_aware` | 14 | 0.1 ± 0.11 | 15.93 | 94.16 | 22.63 | −0.01 | 1.072 |
| `adaptive_reserve` | 14 | **0.0 ± 0.0** | **0.0** | **72.2** | 248.61 | −67.72 | 0.823 |

> **Honest Trade-Off:** `adaptive_reserve` cuts worst single-step ramp from `94.15 W/min` to **`72.2 W/min`** (`−23.3%` vs `reactive_ramp`/`fixed_reserve`, `−62.4%` vs `no_battery`), at the cost of significantly higher cycling throughput (`248.61` vs `15.09 Wh/day`) and lower terminal energy (`−67.72 Wh`). Meanwhile, `forecast_aware` incurs tiny optimizer tolerance violations (`0.1 W` cumulative) — proving why terminal energy, cycling wear, and smoothness must all be reported together.

<table>
  <tr>
    <td width="50%"><img src="reports/figures/fig06_battery_energy_reserves.png" alt="Fig. 6 Battery SOC vs Hard & Reserve Limits" width="100%" /><br /><sub><b>Fig. 6.</b> Battery SOC/energy vs hard SOC limits (15%–85%) and adaptive reserve bounds (Day 0).</sub></td>
    <td width="50%"><img src="reports/figures/fig07_requested_vs_applied_battery.png" alt="Fig. 7 Requested vs Applied Battery Power" width="100%" /><br /><sub><b>Fig. 7.</b> Controller <code>requested_b_w</code> vs independent plant <code>applied_b_w</code> (Day 0).</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/figures/fig08_controller_cloud_comparison.png" alt="Fig. 8 Cloud Ramp Synthetic Comparison" width="100%" /><br /><sub><b>Fig. 8.</b> <i>Synthetic scenario</i> (<code>cloud_ramp</code>, seed=100): identical-trace multi-controller overlay.</sub></td>
    <td width="50%"><img src="reports/figures/fig09_daily_paired_and_tradeoff.png" alt="Fig. 9 Daily Paired & Trade-Off" width="100%" /><br /><sub><b>Fig. 9.</b> 14-day locked-test paired distributions & ramp-smoothness vs battery-throughput trade-off.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/figures/fig15_ramp_sensitivity_sweep.png" alt="Fig. 15 90-Run Ramp Sensitivity Sweep" width="100%" /><br /><sub><b>Fig. 15.</b> 90-run sensitivity sweep (<code>R = 20..150 W/min</code> across locked-test days 0, 4, 9).</sub></td>
    <td width="50%"><img src="reports/figures/fig18_demand_spike_and_outage_overlay.png" alt="Fig. 18 Demand Spike & Outage Overlay" width="100%" /><br /><sub><b>Fig. 18.</b> <i>Synthetic stress scenarios</i>: unexpected demand spike & 90-min simulated islanded outage.</sub></td>
  </tr>
</table>

### 90-Run Ramp Sensitivity Sweep (Table 4)

<details>
<summary><b>Click to expand full 30-row sensitivity table (<code>R = 20, 35, 50, 75, 100, 150 W/min</code> × 5 controllers × 3 locked-test days)</b></summary>

<br />

| R (W/min) | Controller | MeanExc (W) | MeanViol | MeanWorst (W) | MeanThroughput (Wh) | MeanConflicts |
|-----------|------------|-------------|----------|---------------|---------------------|---------------|
| 20 | `adaptive_reserve` | 0.00 | 0.00 | 20.00 | 224.51 | 0.00 |
| 20 | `fixed_reserve` | 0.00 | 0.00 | 20.00 | 75.75 | 0.00 |
| 20 | `forecast_aware` | 4.53 | 141.33 | 20.34 | 98.21 | 0.00 |
| 20 | `no_battery` | 2866.86 | 102.00 | 163.65 | 0.00 | 0.00 |
| 20 | `reactive_ramp` | 0.00 | 0.00 | 20.00 | 75.75 | 0.00 |
| 35 | `adaptive_reserve` | 0.00 | 0.00 | 35.00 | 217.14 | 0.00 |
| 35 | `fixed_reserve` | 0.00 | 0.00 | 35.00 | 35.82 | 0.00 |
| 35 | `forecast_aware` | 0.95 | 64.33 | 35.15 | 50.59 | 0.00 |
| 35 | `no_battery` | 1741.61 | 58.67 | 163.65 | 0.00 | 0.00 |
| 35 | `reactive_ramp` | 0.00 | 0.00 | 35.00 | 35.82 | 0.00 |
| 50 | `adaptive_reserve` | 0.00 | 0.00 | 50.00 | 215.22 | 0.00 |
| 50 | `fixed_reserve` | 0.00 | 0.00 | 50.00 | 20.97 | 0.00 |
| 50 | `forecast_aware` | 0.22 | 29.00 | 50.03 | 28.95 | 0.00 |
| 50 | `no_battery` | 1122.55 | 28.67 | 163.65 | 0.00 | 0.00 |
| 50 | `reactive_ramp` | 0.00 | 0.00 | 50.00 | 20.97 | 0.00 |
| 75 | `adaptive_reserve` | 0.00 | 0.00 | **59.50** | 214.25 | 0.00 |
| 75 | `fixed_reserve` | 0.00 | 0.00 | 74.15 | 10.51 | 0.00 |
| 75 | `forecast_aware` | 0.09 | 12.33 | 74.17 | 15.94 | 0.00 |
| 75 | `no_battery` | 650.58 | 10.67 | 163.65 | 0.00 | 0.00 |
| 75 | `reactive_ramp` | 0.00 | 0.00 | 74.15 | 10.51 | 0.00 |
| 100 | `adaptive_reserve` | 0.00 | 0.00 | **67.83** | 213.94 | 0.00 |
| 100 | `fixed_reserve` | 0.00 | 0.00 | 90.82 | 6.41 | 0.00 |
| 100 | `forecast_aware` | 0.05 | 8.00 | 90.82 | 10.45 | 0.00 |
| 100 | `no_battery` | 445.68 | 6.67 | 163.65 | 0.00 | 0.00 |
| 100 | `reactive_ramp` | 0.00 | 0.00 | 90.82 | 6.41 | 0.00 |
| 150 | `adaptive_reserve` | 0.00 | 0.00 | **77.33** | 213.69 | 0.00 |
| 150 | `fixed_reserve` | 0.00 | 0.00 | 111.94 | 3.12 | 0.00 |
| 150 | `forecast_aware` | 0.02 | 2.67 | 111.95 | 5.52 | 0.00 |
| 150 | `no_battery` | 231.32 | 3.00 | 163.65 | 0.00 | 0.00 |
| 150 | `reactive_ramp` | 0.00 | 0.00 | 111.94 | 3.12 | 0.00 |

*(Raw exports: [`reports/final/tables/table4_ramp_sensitivity_sweep.{csv,md,tex}`](reports/final/tables/))*

</details>

*Inconclusive ablations retained honestly:* On mild winter days (`R = 25–100 W/min`), `ordered` vs `iid` error-block sampling and `reserve_check` ON/OFF produced identical battery trajectories because SOC never approached reserve limits (`reserve_conflicts = 0`).

---

## Demand Response, Fault Tolerance & Multi-Agent Coordination

### Fault-Injection Evaluation (Table 3)

*Hidden ground-truth labels withheld from detector; includes unsupervised `IsolationForest` ablation.*

| Run / Detector | Checks On | Recall | False-Alarm Rate (FAR) | Precision | Mean Recovery Steps |
|----------------|-----------|--------|------------------------|-----------|---------------------|
| `fault_fault_missing_pv_chkON` | `True` | **1.0000** | **0.0000** | **1.0000** | 0.0 |
| `fault_fault_missing_pv_chkOFF` | `False` | 0.0000 | 0.0000 | `None` | 0.0 |
| `fault_fault_bias_stuck_stale_chkON` | `True` | **0.7805** | **0.0000** | **1.0000** | 0.0 |
| `fault_fault_bias_stuck_stale_chkOFF` | `False` | 0.0000 | 0.0000 | `None` | 0.0 |
| `fault_genuine_cloud_vs_fault_chkON` | `True` | `None` | **0.0000** | `None` | `None` |
| `fault_genuine_cloud_vs_fault_chkOFF` | `False` | `None` | 0.0000 | `None` | `None` |
| `IsolationForest_ablation` | N/A | 0.0000 | 0.0528 | 0.0000 | 0.0 |

*(Asymmetric upward-spike MAD checking preserves genuine rapid downward cloud ramps with `0%` false alarms, whereas naive unsupervised `IsolationForest` achieved `0%` recall and `5.28%` FAR.)*

### Predictive Deficit & Illustrative Demand Response (`pump_01`)

| Scenario (Illustrative Synthetic) | Policy | Required (Wh) | Shifted (Wh) | Completed | Missed Deadlines | Unserved Flex (Wh) | Active Window |
|-----------------------------------|--------|---------------|--------------|-----------|------------------|--------------------|---------------|
| `flexible_pump_beneficial` (`pump_01`, 30 W) | `immediate` / `predictive` | 60.0 | **56.0** | `1/1` | `0` | `0.0` | steps `40–271` (deadline `400`) |
| `flexible_pump_no_benefit` (`pump_tight_01`, 30 W) | `immediate` / `predictive` | 60.0 | **0.0** | `1/1` | `0` | `0.0` | steps `30–149` (deadline `150`) |

### Centralized vs Coordinated Multi-Agent Benchmark (1,440 steps, Day 0)

| Mode | PV Energy (Wh) | Load (Wh) | Grid Import / Export (Wh) | Throughput (Wh) | Worst Ramp (W) | Max Balance Err (W) | Mean Latency (ms) | p95 Latency (ms) |
|------|----------------|-----------|---------------------------|-----------------|----------------|---------------------|-------------------|------------------|
| `centralized` | 1292.315 | 908.946 | 647.4405 / 1134.5467 | 207.8114 | 50.3037 | **`0.0`** | **0.4089** | **0.5891** |
| `coordinated` | 1292.315 | 908.946 | 647.4405 / 1134.5467 | 207.8114 | 50.3037 | **`0.0`** | 0.8409 | 1.1291 |

> Typed in-process coordination preserves **bit-exact** physics and control outputs (`0.0 W` balance error) with `+0.432 ms` mean overhead (`+0.540 ms` p95), adding explicit schema/step-mismatch/timeout safety contracts.

<table>
  <tr>
    <td width="50%"><img src="reports/figures/fig10_fault_detection_recovery.png" alt="Fig. 10 Fault Injection, Detection & Recovery" width="100%" /><br /><sub><b>Fig. 10.</b> <i>Synthetic fault injection</i>: missing PV, bias/stuck/stale detection, degraded mode & recovery.</sub></td>
    <td width="50%"><img src="reports/figures/fig11_demand_response_comparison.png" alt="Fig. 11 Demand Response Comparison" width="100%" /><br /><sub><b>Fig. 11.</b> <i>Illustrative DR</i>: flexible <code>pump_01</code> load shifting vs tight-window no-benefit control.</sub></td>
  </tr>
</table>

---

## Patent Draft Drawings & Publication Evidence

Ready-to-use IEEE/conference assets are catalogued in [reports/final/PATENT_AND_PUBLICATION_PACKAGE.md](reports/final/PATENT_AND_PUBLICATION_PACKAGE.md), including **19** 300-DPI PNG figures ([`reports/figures/`](reports/figures/)) and **4** multi-format tables (`CSV`, `Markdown`, IEEE `LaTeX` in [`reports/final/tables/`](reports/final/tables/)).

<table>
  <tr>
    <td width="34%"><img src="reports/figures/fig13_patent_system_block_diagram.png" alt="Fig. 13 Patent Draft FIG. 1 Block Diagram" width="100%" /><br /><sub><b>Fig. 13 (Draft FIG. 1).</b> Monochrome patent-style system block diagram with reference numerals <code>100–190</code>.</sub></td>
    <td width="33%"><img src="reports/figures/fig16_patent_adaptive_reserve_flowchart.png" alt="Fig. 16 Patent Draft FIG. 2 Flowchart" width="100%" /><br /><sub><b>Fig. 16 (Draft FIG. 2).</b> Monochrome method flowchart for ordered error-block adaptive reserve control (<code>S201–S208</code>).</sub></td>
    <td width="33%"><img src="reports/figures/fig19_esp32_hil_and_isolation_diagram.png" alt="Fig. 19 ESP32 HIL & Isolation Diagram" width="100%" /><br /><sub><b>Fig. 19.</b> Optional ESP32 HIL & galvanic low-voltage DC isolation boundary (mains strictly prohibited).</sub></td>
  </tr>
</table>

> **Legal Notice:** This repository is **not legal advice**. Forecasting, conformal prediction, MPC, anomaly rules, and multi-agent systems are individually established prior art (`[1]–[15]`). Formal prior-art search, novelty evaluation, and patent-attorney review are required before any patent filing.

### Editable Microsoft Word Deliverables
- **[SolarSymphony_Academic_Report.docx](reports/final/SolarSymphony_Academic_Report.docx)** (`3.98 MB`) — Chapters 1–11, Appendices A–F, front matter, nomenclature, equations, 18 embedded figures, 18 tables, verified IEEE citations `[1]–[15]`.
- **[SolarSymphony_Hardware_Integration_Guide.docx](reports/final/SolarSymphony_Hardware_Integration_Guide.docx)** (`0.39 MB`) — Isolation architecture (`Fig. 19`), wire protocol, failure matrix, test plan, indicative component categories, editable supervisor sign-off sheet.

---

## WebGL Operations Console (10 Screens)

Built with **React 18 · TypeScript · Vite · Tailwind CSS · Three.js / React Three Fiber · Recharts · Lucide Icons · Framer Motion**, connected live to FastAPI (`127.0.0.1:8000`) with **zero mock data**.

- **Theme & Glass UI:** **Light mode by default** with a clean Light ↔ Dark toggle, using curated day/night background artwork (`frontend/public/bg-light.jpg` / `bg-dark.jpg`) behind translucent frosted-glass sidebar/header/panels.
- **Interactive 3D Scene + 2D Fallback:** Rooftop solar PV, building load, LiFePO₄ battery SOC indicator, central `BUS` hub, and simulated utility grid pole with directional flow particles strictly matching `B > 0` discharge and `G > 0` import — plus an automatic/manual **2D SVG fallback**, `Motion On/Off` (`prefers-reduced-motion`), keyboard focus rings, and explicit disconnected/stale states.

| # | Screen | Connected Real Data & Controls |
|---|--------|--------------------------------|
| **1** | **Command Centre** | Active mode badge (`HISTORICAL REPLAY` / `SYNTHETIC` / `SIMULATED PLANT`), PV/load/net/SOC/grid KPIs, interactive 3D scene, recent power balance chart, decision reason & ramp exceedance |
| **2** | **Live Energy Scene** | Full-bleed interactive 3D / 2D microgrid with clickable asset inspection (PV, load, battery, bus, grid) & playback scrubber |
| **3** | **Forecast Studio** | Locked-test PV / load / net-demand actual vs predicted (`h+1`, `h+5`, `h+15`), 90% split-conformal bands, horizon RMSE/MAE/PICP/MPIW |
| **4** | **Energy Control** | `requested_b_w` vs `applied_b_w`, battery SOC vs hard/reserve bands, grid ramp limits, decision-reason timeline |
| **5** | **Simulator / Twin** | Launch real replay or seeded synthetic runs, pause/resume/stop, speed & step controls, initial SOC & operating assumptions |
| **6** | **Deficit & DR** | Deficit timeline, flexible task queue (`pump_01`), deadlines, shifted Wh & one-click switcher to DR demo runs |
| **7** | **Fault Monitor** | Channel freshness/quality, fault injection flags, degraded fallback status, hysteresis recovery & one-click switcher to fault runs |
| **8** | **Experiments** | 14-day paired controller metrics, ablations, ramp sensitivity sweep & gallery of 300-DPI generated figures |
| **9** | **Data & Models** | NIST NZERTF Y2 provenance/checksum/audit results, dataset dictionary, selected models & live GRU training curves |
| **10** | **System / Hardware** | Local API/CUDA health, `pyserial` status, explicit `ESP32 HIL: Offline (Not Validated)` indicator & safety boundary |

---

## Local REST, SSE & WebSocket API

Default localhost-only bind: **`http://127.0.0.1:8000`** · Schema version: **`v=1`** · Full spec: [docs/API.md](docs/API.md).

| Method | Endpoint | Purpose | Codes |
|--------|----------|---------|-------|
| `GET` | `/health` | Service health, active runs, CUDA & ESP32 status, runtime versions | `200` |
| `GET` | `/scenarios` | Seeded synthetic scenario definitions | `200` |
| `GET` | `/datasets` | Local dataset manifests & `audit_report.json` | `200` |
| `GET` | `/models` | `models/registry.json` & GRU training JSONL curves | `200` |
| `GET` | `/models/preview/{target}?limit=360` | Locked-test actual vs predicted (`h+1, h+5, h+15`) + 90% CI | `200`, `404`, `422` |
| `GET` | `/experiments` | Experiment suite summary, daily CSV rows, figure list | `200` |
| `GET` | `/figures/{filename}` | Serve generated PNG figure (path-traversal protected) | `200`, `404`, `422` |
| `GET` | `/runs?limit=250` | List simulation/replay runs from SQLite metadata index | `200` |
| `POST` | `/runs` | Create & launch run asynchronously (`RunCreateRequest`) | `200`, `409`, `422` |
| `GET` | `/runs/{id}` | Run status, progress, pause flag, latest step, manifest | `200`, `404` |
| `GET` | `/runs/{id}/series?offset=0&limit=1440` | Per-step CSV telemetry rows | `200`, `404` |
| `GET` | `/runs/{id}/metrics` | Metrics JSON + fault/scheduler/agent event logs | `200`, `404`, `409` |
| `POST` | `/runs/{id}/stop` · `/pause` · `/resume` | Runtime lifecycle controls | `200`, `404`, `409` |
| `POST` | `/runs/{id}/scenario` | Runtime action (`{"action":"pause"\|"resume"\|"stop"}`) | `200`, `404`, `409`, `422` |
| `GET` | `/runs/{id}/events` | Server-Sent Events (SSE) live step stream | `200` |
| `WS` | `/runs/{id}/ws` | WebSocket live step stream | `101` |

```json
// ObservationMessage (src/microgrid/contracts.py, extra="forbid")
{"v":1,"run_id":"demo","step":42,"time_utc":"2025-06-01T10:00:00Z","pv_w":420.0,"load_w":610.0,"battery_wh":240.0,"previous_grid_w":190.0,"quality":"valid"}

// ControlRequestMessage
{"v":1,"run_id":"demo","step":42,"requested_b_w":120.0,"reason":"ramp_limit","status":"ok","units":"W"}
```

---

## Optional ESP32 / Low-Voltage HIL Integration

> **CRITICAL SAFETY BOUNDARY:** Never connect to AC utility mains (120 V / 230 V), building panels, or grid-tied inverters. Any future demonstrator must be **low-voltage DC, fused, current-limited, galvanically isolated**, with a BMS-protected battery and supervisor-signed schematics. Connecting an ESP32 to the Python simulator constitutes **HIL**, NOT a validated physical digital twin.

- **Adapter:** [`src/microgrid/transport/serial_adapter.py`](src/microgrid/transport/serial_adapter.py) (`ESP32SerialAdapter`) — lazy-imports `pyserial`, validates `SerialControlResponse` (`extra="forbid"`, `v==1`, matching `run_id` & `step`, finite values within `±max_abs_power_w`, `500 ms` timeout default). Any failure triggers a safe **`0.0 W`** fallback and logs the fault reason.
- **Firmware Template:** [`firmware/esp32/main/main.c`](firmware/esp32/main/main.c) (ESP-IDF C + `cJSON`, **uncompiled/untested**). Matches `decide_reactive_ramp()` with expected `float32` vs `float64` parity `|B_esp32 - B_python| <= 0.05 W`.
- **Protocol (`115200 baud, 8N1`, newline-delimited JSON):**
  ```json
  // Host -> ESP32
  {"v":1,"run_id":"hil_01","step":42,"time_utc":"2026-12-21T10:00:00+00:00","pv_w":100.0,"load_w":300.0,"battery_wh":250.0,"previous_grid_w":150.0,"ramp_limit_w":100.0,"units":"W,Wh"}
  // ESP32 -> Host
  {"v":1,"run_id":"hil_01","step":42,"battery_w":50.000,"reason":"ramp_limit","status":"ok"}
  ```
- See **[docs/HARDWARE_INTEGRATION.md](docs/HARDWARE_INTEGRATION.md)** and **[SolarSymphony_Hardware_Integration_Guide.docx](reports/final/SolarSymphony_Hardware_Integration_Guide.docx)** for build/flash commands, failure matrix, indicative component categories, and sign-off sheet.

---

## Quick Start (Windows PowerShell)

> On Linux/macOS, substitute `.venv/bin/python` for `.\.venv\Scripts\python.exe`.

### 1. Clone & Set Up Environment
```powershell
git clone https://github.com/Aadersh2996/SolarSymphony---Smart-Microgrid-Console.git
cd SolarSymphony---Smart-Microgrid-Console

python -m venv --system-site-packages .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
# Optional extras:
#   .\.venv\Scripts\python.exe -m pip install -e ".[dl]"      # PyTorch
#   .\.venv\Scripts\python.exe -m pip install -e ".[serial]"  # pyserial for optional ESP32

npm --prefix frontend install
Copy-Item .env.example .env
```

### 2. Inspect Hardware & Run Verification Tests
```powershell
.\.venv\Scripts\python.exe -m microgrid.cli hardware
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m ruff check src tests
.\.venv\Scripts\python.exe -m ruff format --check src tests
npm --prefix frontend run typecheck
npm --prefix frontend run build
```

### 3. Download & Prepare Datasets (raw files stay outside Git)
```powershell
.\.venv\Scripts\python.exe -m microgrid.cli data download --config configs/data.yaml
.\.venv\Scripts\python.exe -m microgrid.cli data download-weather --config configs/data.yaml
.\.venv\Scripts\python.exe -m microgrid.cli data inspect --config configs/data.yaml
.\.venv\Scripts\python.exe -m microgrid.cli data prepare --config configs/data.yaml
```

### 4. Train Forecasting Ladder & Evaluate on Locked Test
```powershell
.\.venv\Scripts\python.exe -m microgrid.cli train --config configs/forecast.yaml --device auto
.\.venv\Scripts\python.exe -m microgrid.cli evaluate-forecast --config configs/forecast.yaml --split test
```

### 5. Run Replay, Comparison Suite & Regenerate Figures / Word Report
```powershell
.\.venv\Scripts\python.exe -m microgrid.cli replay --config configs/run.yaml --overwrite
.\.venv\Scripts\python.exe -m microgrid.cli compare --config configs/scenarios.yaml
.\.venv\Scripts\python.exe -m microgrid.cli report
```

### 6. Launch Live Backend & WebGL Dashboard
```powershell
# Terminal 1 — FastAPI backend (http://127.0.0.1:8000)
.\.venv\Scripts\python.exe -m microgrid.cli serve --host 127.0.0.1 --port 8000

# Terminal 2 — React / Three.js console (http://127.0.0.1:5173)
npm --prefix frontend run dev
```

*(Quick smoke run works offline immediately using `tests/fixtures/sample_minute.csv` — no raw download needed to run `pytest`.)*

---

## Verification & Quality Gates

- **`pytest -q`** — `20/20` passed (sign convention, hand-calculated `200 W` discharge = `−3.5088 Wh`, empty/full SOC clamping, infeasible ramp-band flagging, causal perturbation leakage check, DR scheduler `pump_01`, fault/cloud-drop validation, multi-agent mismatch/timeout rejection, FastAPI REST validation with auto-cleaning smoke run, `ESP32SerialAdapter` protocol tests).
- **`ruff check src tests`** & **`ruff format --check src tests`** — clean.
- **`npm --prefix frontend run typecheck`** & **`npm --prefix frontend run build`** — `0` errors (`tsc -b && vite build`).
- **Energy conservation:** `max_energy_balance_error_w = 0.0 W` across evaluated replays.
- **Reproducibility:** Every run writes config, seed, UTC timestamps, data SHA-256, split, controller, and metrics atomically into `reports/runs/<run_id>/` + SQLite `experiments/runs.db`.

---

## Repository Map & Deliverables

```text
SolarSymphony/
├── AGENTS.md                           # Binding mathematical & engineering conventions
├── LICENSE                             # MIT License
├── pyproject.toml                      # Dependencies, scripts & Ruff/pytest config
├── .env.example                        # Localhost API & disconnected ESP32 defaults
├── configs/                            # data, forecast, plant, control, scenarios, run YAML
├── src/microgrid/
│   ├── cli.py                          # Full CLI (`hardware`, `data`, `train`, `replay`, `compare`, `report`, `serve`)
│   ├── config.py · contracts.py        # YAML loaders & strict Pydantic v2 contracts
│   ├── data/                           # NIST downloader, NASA POWER, audit & parquet builder
│   ├── forecast/                       # Causal features, Persistence/Ridge/HGB/GRU + conformal calibration
│   ├── plant/                          # Decoupled deterministic simulator + 11 seeded scenarios
│   ├── control/                        # 5 dispatch controllers + adaptive reserve library
│   ├── scheduling/                     # Deficit detection & window-feasible flexible-load scheduler
│   ├── faults/                         # Deterministic validator, hysteresis recovery, IF ablation
│   ├── agents/                         # Typed in-process Forecast/Battery/Load agents & Coordinator
│   ├── metrics/ · experiments/         # Energy/DR/fault metrics, SQLite store & suite runner
│   ├── transport/serial_adapter.py     # Disconnected-by-default ESP32 NDJSON serial bridge
│   ├── api/app.py                      # Localhost FastAPI REST + SSE + WebSocket server
│   └── reporting/                      # 300-DPI figures, publication bundle, Academic & Hardware DOCX builders
├── frontend/                           # React 18 / TS / Vite / Tailwind / Three.js 10-screen console
│   ├── public/bg-{light,dark}.jpg      # Day/night background artwork (tracked)
│   └── src/                            # app, components, features (10 pages), scene (3D+2D), services, styles
├── firmware/esp32/                     # Uncompiled ESP-IDF C template (`main/main.c`, `CMakeLists.txt`)
├── reports/
│   ├── figures/                        # 19 tracked 300-DPI PNG figures (`fig01`..`fig19`)
│   └── final/                          # Academic & Hardware `.docx`, Patent Package, `tables/` (CSV/MD/LaTeX)
├── docs/                               # Plan, decisions, architecture, data dictionary, API, safety, guide, research log
└── tests/                              # Offline synthetic fixture, unit & integration test suites
```

*Kept outside Git (per [`.gitignore`](.gitignore)):* `.venv/`, `frontend/node_modules/`, `frontend/dist/`, `data/raw/` (~1.15 GiB NIST CSVs), `data/processed/*.parquet`, `data/synthetic/*.csv|*.parquet`, model binaries (`*.pt`, `*.joblib`, etc.), `experiments/runs.db`, `experiments/logs/*.log`, and `reports/runs/`.

---

## Verified Limitations & Roadmap

1. **No physical hardware validation yet:** `firmware/esp32/main/main.c` is uncompiled/untested; all control metrics are simulated.
2. **Geography / climate external validity:** NIST NZERTF is a temperate U.S. residential house (2015–2016). Local sub-metered Indian campus/building data is required before claiming campus-scale deployment performance.
3. **Seasonal shift under-coverage:** `train` spans Feb–Sep while `locked_test` spans winter (Dec–Feb), producing elevated winter Load RMSE and `81.5%–84.1%` PICP vs `90%` nominal.
4. **Adaptive-reserve cycling trade-off:** Cuts worst ramp by `~20%–31%` (`R = 75–150 W/min`) while increasing throughput (`214–249 Wh/day` vs `3–21 Wh/day`) — tune `smoothing_strength` against battery degradation cost.
5. **Inconclusive ablations retained:** `ordered` vs `iid` error blocks and `reserve_check` ON/OFF matched at `R = 25–100 W/min` because mild winter SOC avoided reserve bounds (`reserve_conflicts = 0`).
6. **Future optional extensions:** Local Indian dataset validation · Online/seasonal conformal recalibration · Compiled ESP32 HIL parity test (`≤ 0.05 W`) · Optional wind generation, tariffs, or constrained RL (strictly behind independent plant safety bounds) · Headless Playwright browser screenshot CI.

---

## Verified References

Verified DOIs and official portals from [docs/RESEARCH_LOG.md](docs/RESEARCH_LOG.md) (verified `2026-12-21`):

1. A. H. Fanney *et al.*, "Net-zero and beyond! Design and performance of NIST's net-zero energy residential test facility," *Energy and Buildings*, vol. 101, pp. 95–109, 2015. DOI: `10.1016/j.enbuild.2015.05.002`
2. NIST, *NZERTF Year 2 Data Portal* (2015–2016). https://pages.nist.gov/netzero/data.html
3. D. Yang *et al.*, "History and trends in solar irradiance and PV power forecasting," *Solar Energy*, vol. 168, pp. 60–101, 2018. DOI: `10.1016/j.solener.2017.11.023`
4. K. Cho *et al.*, "Learning phrase representations using RNN encoder–decoder," *EMNLP*, pp. 1724–1734, 2014. DOI: `10.3115/v1/D14-1179`
5. T. Gneiting and A. E. Raftery, "Strictly proper scoring rules, prediction, and estimation," *JASA*, vol. 102, no. 477, pp. 359–378, 2007. DOI: `10.1080/016214506000001437`
6. Y. Romano, E. Patterson, and E. J. Candès, "Conformalized quantile regression," *NeurIPS*, vol. 32, pp. 3538–3548, 2019.
7. A. N. Angelopoulos and S. Bates, "Conformal prediction: A gentle introduction," *Found. Trends Mach. Learn.*, vol. 16, no. 4, pp. 494–591, 2023. DOI: `10.1561/2200000101`
8. A. Parisio, E. Rikos, and L. Glielmo, "A model predictive control approach to microgrid operation optimization," *IEEE TCST*, vol. 22, no. 5, pp. 1813–1827, 2014. DOI: `10.1109/TCST.2013.2295737`
9. F. T. Liu, K. M. Ting, and Z.-H. Zhou, "Isolation forest," *IEEE ICDM*, pp. 413–422, 2008. DOI: `10.1109/ICDM.2008.17`
10. W. Kritzinger *et al.*, "Digital Twin in manufacturing: A categorical literature review," *IFAC-PapersOnLine*, vol. 51, no. 11, pp. 1016–1022, 2018. DOI: `10.1016/j.ifacol.2018.08.474`
11. C. Bergmeir and J. M. Benítez, "On the use of cross-validation for time series predictor evaluation," *Information Sciences*, vol. 191, pp. 192–213, 2012. DOI: `10.1016/j.ins.2011.12.028`
12. D. Avgoloupis *et al.*, "Residential energy dataset with EVs, PV and tariff variability in Ireland," *Scientific Data*, 2026. DOI: `10.1038/s41597-026-07186-3`
13. NASA LaRC, *POWER Project* (2024). https://power.larc.nasa.gov/
14. U.S. DOE / NREL, *PVDAQ via OEDI Data Lake* (2026). DOI: `10.25984/1846021`
15. United Nations, *2030 Agenda — SDGs 7, 9, 11, 12, 13* (2015). https://sdgs.un.org/goals *(potential framing only; no unmeasured impact claims).*

---

## Documentation Index & License

| Document | Purpose |
|----------|---------|
| [AGENTS.md](AGENTS.md) | Engineering conventions, binding math, architectural boundaries |
| [docs/PLAN.md](docs/PLAN.md) | Milestone plan & live completion status |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Module boundaries & end-to-end data flow |
| [docs/DATA_DICTIONARY.md](docs/DATA_DICTIONARY.md) | Candidate dataset matrix, channels, scaling, splits & caveats |
| [docs/API.md](docs/API.md) | REST/SSE/WS endpoints & Pydantic v2 JSON schemas |
| [docs/EXPERIMENT_PROTOCOL.md](docs/EXPERIMENT_PROTOCOL.md) | Chronological splits, metrics, scenarios & ablations |
| [docs/HARDWARE_INTEGRATION.md](docs/HARDWARE_INTEGRATION.md) | ESP32 USB-serial protocol, isolation & flash guide |
| [docs/SAFETY.md](docs/SAFETY.md) | Electrical, software security & honesty boundaries |
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | Dashboard operator walkthrough |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Architecture & convention decision log |
| [docs/RESEARCH_LOG.md](docs/RESEARCH_LOG.md) | Verified literature & DOI matrix |
| [docs/ASSET_ATTRIBUTION.md](docs/ASSET_ATTRIBUTION.md) | Assets, background images & attribution |
| [reports/final/PATENT_AND_PUBLICATION_PACKAGE.md](reports/final/PATENT_AND_PUBLICATION_PACKAGE.md) | Conference/patent evidence & mapping |

Released under the **[MIT License](LICENSE)**. Primary dataset credit: NIST NZERTF Year 2 (`Fanney et al., 2015`, public domain); secondary irradiance context: NASA POWER (2024).
