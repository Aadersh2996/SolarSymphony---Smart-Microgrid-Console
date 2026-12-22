<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="frontend/public/bg-dark.jpg" />
  <source media="(prefers-color-scheme: light)" srcset="frontend/public/bg-light.jpg" />
  <img alt="SolarSymphony" src="frontend/public/bg-light.jpg" width="100%" />
</picture>

# SolarSymphony

**Renewable Energy Forecasting & Smart Grid Balancing**  
*Uncertainty-aware forecasting, predictive energy management, and coordinated control for a building-scale solar microgrid.*

![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)
![PyTorch](https://img.shields.io/badge/PyTorch-2.11%20%7C%20CUDA%2012.8-EE4C2C?logo=pytorch&logoColor=white)
![React](https://img.shields.io/badge/React%2018-TypeScript%20%7C%20Three.js-61DAFB?logo=react&logoColor=black)
![FastAPI](https://img.shields.io/badge/FastAPI-127.0.0.1-009688?logo=fastapi&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-slate)

</div>

SolarSymphony is a local-first Python and React/Three.js platform for forecasting solar PV generation and building load, balancing power with a battery and simulated grid link, scheduling flexible loads around projected deficits, handling sensor faults, and inspecting every step through a web dashboard.

Grid exchange (`G_t`) is **simulated in software**; simulator runs are not presented as a validated physical digital twin. The ESP32 serial adapter and C firmware template (`firmware/esp32/`) stay disconnected by default and have not been compiled or tested on physical hardware.

---

## Live Dashboard Screenshots

Captured directly from the running app at `http://127.0.0.1:5173` backed by FastAPI at `http://127.0.0.1:8000` (light mode default; dark mode also included in the UI).

<table>
  <tr>
    <td width="50%"><img src="reports/screenshots/01_command_centre.jpg" alt="Command Centre" width="100%" /><br /><sub><b>Command Centre</b> — <code>cmp_day00_adaptive_reserve</code> at step 403 (PV 279.0 W, Load 24.9 W, Net −254.1 W, SOC 36.6%, Grid −231.3 W export, NOMINAL).</sub></td>
    <td width="50%"><img src="reports/screenshots/02_live_energy_scene.jpg" alt="Live Energy Scene" width="100%" /><br /><sub><b>Live Energy Scene</b> — 3D microgrid with rooftop PV selected (279.03 W, Fc h+1 258.9 [244.6, 273.2] W, <code>gru_pv_w_v1</code>) and 2D fallback button.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/screenshots/03_forecast_pv_5min.jpg" alt="Forecast Studio PV" width="100%" /><br /><sub><b>Forecast Studio (<code>pv_w</code>, +5 min)</b> — Locked-test slice with 90% split-conformal band (tooltip 15:00: actual 212.63 W vs predicted 213.93 W).</sub></td>
    <td width="50%"><img src="reports/screenshots/04_forecast_load_5min.jpg" alt="Forecast Studio Load" width="100%" /><br /><sub><b>Forecast Studio (<code>load_w</code>, +5 min)</b> — Whole-building load forecast (tooltip 16:14: actual 24.57 W, predicted 20.29 W, CI 0–44.38 W).</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/screenshots/05_forecast_net_demand_5min.jpg" alt="Forecast Studio Net Demand" width="100%" /><br /><sub><b>Forecast Studio (<code>net_demand_w</code>, +5 min)</b> — Direct net-demand model (tooltip 15:29: actual −190.78 W, predicted −198.45 W).</sub></td>
    <td width="50%"><img src="reports/screenshots/06_energy_control.jpg" alt="Energy Control" width="100%" /><br /><sub><b>Energy Control</b> — Requested vs applied <code>B_t</code>, SOC vs 15%–85% limits, grid ramp trace, 0.0 W exceedance, 207.81 Wh throughput, and step audit log.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/screenshots/07_simulator_twin.jpg" alt="Simulator / Twin" width="100%" /><br /><sub><b>Simulator / Twin</b> — Timeline playback scrubber (step 403/1439) and reproducible run launcher with mode, controller, seed, SOC, and ramp limit.</sub></td>
    <td width="50%"><img src="reports/screenshots/08_deficit_demand_response.jpg" alt="Deficit & DR" width="100%" /><br /><sub><b>Deficit &amp; DR</b> — <code>dr_demo_flexible_pump_beneficial</code> (<code>pump_01</code> 30 W / 60 Wh completed, 0 missed deadlines, 20.5 Wh shifted, 1.27 Wh unserved critical load).</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/screenshots/09_fault_monitor.jpg" alt="Fault Monitor" width="100%" /><br /><sub><b>Fault Monitor</b> — <code>dr_demo_flexible_pump_beneficial</code> showing validation flag windows, 0 degraded steps, and 0.00% FAR (switch run dropdown to a <code>fault_*</code> run for fault-injection scenarios).</sub></td>
    <td width="50%"><img src="reports/screenshots/10_experiments.jpg" alt="Experiments" width="100%" /><br /><sub><b>Experiments</b> — 14-day locked-test comparison charts, daily summary table, adaptive-reserve ablations, and centralized vs coordinated agent latencies.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/screenshots/11_data_and_models.jpg" alt="Data & Models" width="100%" /><br /><sub><b>Data &amp; Models</b> — NIST NZERTF Year 2 audit (525,597 rows, 4320 min max gap, <code>r=0.999619</code>, ×0.04 scale), manifests, and RTX 5060 GRU models.</sub></td>
    <td width="50%"><img src="reports/screenshots/12_system_hardware.jpg" alt="System / Hardware" width="100%" /><br /><sub><b>System / Hardware</b> — Backend status (<code>ONLINE</code>, Python 3.10.11, RTX 5060 CUDA 12.8), disconnected ESP32 HIL warning, and NDJSON wire contract.</sub></td>
  </tr>
</table>

---

## What It Includes

- **Forecasting (`src/microgrid/forecast/`)** — 1-minute causal pipeline predicting `t+1..t+15` (reporting 1, 5, and 15 min) with Persistence, Ridge, `HistGradientBoostingRegressor` (point + quantile), and a 2-layer PyTorch GRU trained on an RTX 5060 Laptop GPU (`cuda:0`, 305.6 MB peak VRAM). Uncertainty intervals use split-conformal calibration (`nominal 90%`) on a held-out calibration split.
- **Control & Dispatch (`src/microgrid/control/`)** — Five comparable controllers on identical traces: `no_battery`, `reactive_ramp`, `fixed_reserve`, `forecast_aware` (15-step L-BFGS-B planner), and `adaptive_reserve` (ordered `(600 × 15)` calibration error-block replay).
- **Plant Simulator (`src/microgrid/plant/`)** — Independent deterministic step function enforcing battery SOC bounds, power limits, directional efficiencies, and grid-ramp intersections, keeping `requested_b_w` separate from `applied_b_w`. Supports `replay`, 11 seeded `scenario` traces, `hil` (template), and `physical` (disconnected).
- **In-Process Agents (`src/microgrid/agents/`)** — Typed Pydantic v2 (`extra="forbid"`) `ForecastAgent`, `BatteryAgent`, `LoadAgent`, and `Coordinator` checking `v`, `run_id`, `step`, timestamps, and timeouts.
- **Deficit & Demand Response (`src/microgrid/scheduling/`)** — Shortfall estimation and deadline-aware scheduling for flexible tasks (illustrative `pump_01`: 30 W / 60 Wh), plus a tight-window control case with no shifting benefit.
- **Fault Validation (`src/microgrid/faults/`)** — Schema, freshness, physical range, non-zero stuck-sensor, asymmetric upward-spike MAD rule (preserves genuine downward cloud drops), and battery residual checks with `n=5` hysteresis recovery. Includes an `IsolationForest` comparison.
- **Local API & UI (`src/microgrid/api/`, `frontend/`)** — FastAPI on `127.0.0.1:8000` (REST, SSE, WebSocket, SQLite run index) and a 10-screen React 18 / TypeScript / Three.js / Recharts frontend with a 2D SVG fallback and reduced-motion toggle.
- **Reports & Figures (`reports/`)** — 19 publication/patent figures (300 DPI), 4 exported tables (`.csv`, `.md`, `.tex`), and two editable Word documents (`SolarSymphony_Academic_Report.docx`, `SolarSymphony_Hardware_Integration_Guide.docx`).

---

## Architecture

`plant` never imports `control`, `forecast`, `agents`, or `api`. All core modules run from the CLI or `pytest` without a browser or ESP32.

```mermaid
flowchart LR
    D["NIST NZERTF Y2 / Scenarios\n1-min UTC"] --> Q["Fault & Quality Gate\nSchema, Freshness, Stuck,\nAsymmetric MAD, Bias"]
    Q --> F["Forecast Agent\nPersistence / Ridge / HGB / GRU\n90% Split-Conformal CI"]
    F --> R["Error-Block Reserve Library\n600 x 15 Calib Blocks"]
    Q --> L["Load & Deficit Agent\nShortfall + Flexible Tasks"]
    Q --> B["Battery Agent\nFeasible Limits + Reserves"]
    F --> C["Coordinator\nPydantic v2 (v, run_id, step)"]
    R --> C
    L --> C
    B --> C
    C --> P["Plant Simulator\nEnforces Bounds & Ramp\nB_requested vs B_applied"]
    P --> S["FastAPI + SQLite\n127.0.0.1:8000 · REST/SSE/WS"]
    S --> UI["React + Three.js Console\n127.0.0.1:5173"]
    C -. "Optional Disconnected\n115200 baud NDJSON" .-> H["ESP32 Template\nNot Tested on Hardware"]
```

<p align="center">
  <img src="reports/figures/fig01_system_architecture.png" alt="System architecture" width="94%" />
</p>

---

## Mathematical Convention

The same sign convention is used across the simulator, API schemas, dashboard charts, 3D particle animations, tests, reports, and ESP32 C template:

- Power in `W`, energy in `Wh`, `dt_h = step_seconds / 3600` (`60 s` default → `1/60 h`). After validation, `pv_w >= 0` and `load_w >= 0`.
- **Net demand:** $N_t = \text{load}_{w,t} - \text{pv}_{w,t}$
- **Battery power:** $B_t > 0$ discharges into the bus; $B_t < 0$ charges from the bus.
- **Grid power:** $G_t = N_t - B_t$ ($G_t > 0$ import, $G_t < 0$ export).
- **Battery energy update** (directional efficiencies, round-trip `0.95 × 0.95 = 0.9025`, not `0.95`):

$$E_{t+1} = E_t - \frac{\max(B_t, 0)\,\Delta t_h}{\eta_{\text{discharge}}} + \max(-B_t, 0)\,\Delta t_h\,\eta_{\text{charge}}$$

- **Feasibility & ramp clamping:** The plant independently clips `B_requested` to `[-B_max_chg, B_max_dis]` using `E_min = C * SOC_min`, `E_max = C * SOC_max`, and intersects with `[N_t - (G_{t-1} + R), N_t - (G_{t-1} - R)]`. When the intersection is empty, it picks the closest feasible value and logs an unavoidable ramp violation.
- **Hand check:** Discharging `200 W` for `1 min` at `eta_discharge = 0.95` drops stored energy by `200 × (1/60) / 0.95 ≈ 3.5088 Wh`. With `N = 600 W`, grid import is `G = 400 W`.
- **Default assumptions (`configs/plant.yaml`):** `500 Wh`, SOC `15%–85%` (`75–425 Wh`), `±400 W`, `eta_charge = eta_discharge = 0.95`, initial SOC `50%`, grid ramp limit `100 W/min` (swept across `20–150 W/min`).

---

## Dataset & Audit

Raw downloads live outside Git under `data/raw/` with SHA-256 manifests in `data/manifests/`. See [docs/DATA_DICTIONARY.md](docs/DATA_DICTIONARY.md) for column mappings.

| Dataset | Source / DOI | Resolution & Span | Status | Purpose | Caveats |
|---------|-------------|-------------------|--------|---------|---------|
| **NIST NZERTF Year 2** | [pages.nist.gov/netzero/data.html](https://pages.nist.gov/netzero/data.html) (Public Domain) | 1-min, `2015-02-01` → `2016-02-01` (`525,597` rows) | Downloaded (~1.15 GiB, 6 CSVs) | Core PV + load + weather forecasting & replay | U.S. temperate test house, not an Indian campus |
| **NASA POWER (Bengaluru)** | [power.larc.nasa.gov](https://power.larc.nasa.gov/) | Hourly, 2024 (`12.9716°N, 77.5946°E`) | Downloaded (JSON) | External irradiance context | Gridded satellite/reanalysis, not a local sensor |
| **NREL PVDAQ** | DOI `10.25984/1846021` | Typically 15-min | Not downloaded | Optional PV cross-site reference | No matched building load; V3 API retired |
| **Dingle Peninsula** | DOI `10.1038/s41597-026-07186-3` (CC BY 4.0) | 30-min | Not downloaded | Conceptual EV/battery DR context | Too coarse for 1-min forecasting |

Highlights from the NIST Year 2 audit (`nist_nzertf_y2_minute.parquet`, `sha256: e81f337c8f35c84eb713f4513b4f10e386a8441abcb631c4e2b8f670e1f277d5`):
- Raw series preserved intact (`pv_w_raw` max `10,284.3 W`, `load_w_raw` max `14,367.0 W`); scaled uniformly by `×0.04` for the `500 Wh` rig (`pv_max = 411.4 W`, `load_mean = 57.8 W`).
- Inverter vs redundant shunt PV cross-check (`n = 515,771`): Pearson `r = 0.999619`, MAE `31.86 W`.
- Excluded 2 PV inverter feed-in legs (`Elec_PowerPV1of2`/`PV2of2`) and 21 DAQ instrumentation channels from load; filtered documented HVAC glitch (`-17,087 W`) and clamped 148 negative inverter standby readings to `0 W`.
- Missingness: `1.005%` PV, `1.709%` load, 7 gaps `≥ 60 min` (longest `4,323 min` in Oct 2015). Masked checks on training rows showed zero-filling gives PV MAE `1,808.6 W` vs `149.9 W` linear (Load `1,542.4 W` vs `173.1 W` linear). Linear interpolation (`≤ 3 min`) is used only for feature continuity; imputed target rows are excluded from scoring.
- Chronological split (no shuffling, boundary windows excluded): `train` 60% (Feb–Sep 2015), `calibration` 15%, `validation` 10%, `locked_test` 15% (Dec 8, 2015 – Feb 1, 2016).

<table>
  <tr>
    <td width="34%"><img src="reports/figures/fig02_data_audit_monthly.png" alt="Monthly audit" width="100%" /><br /><sub><b>Fig. 2.</b> Monthly PV/load profiles &amp; outage audit.</sub></td>
    <td width="33%"><img src="reports/figures/fig14_imputation_and_meter_crosscheck.png" alt="Meter cross-check" width="100%" /><br /><sub><b>Fig. 14.</b> Meter cross-check &amp; imputation comparison.</sub></td>
    <td width="33%"><img src="reports/figures/fig17_india_nasa_power_context.png" alt="NASA POWER context" width="100%" /><br /><sub><b>Fig. 17.</b> NIST pyranometer vs NASA POWER Bengaluru 2024.</sub></td>
  </tr>
</table>

---

## Results

### Forecasting Ladder — Locked Test (Table 1)

Trained on `NVIDIA GeForce RTX 5060 Laptop GPU` (`8,151 MiB` VRAM, `torch 2.11.0+cu128`, peak GRU VRAM `305.6 MB`). Model selection uses validation `1..15 min` RMSE only (`*` = validation winner).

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

GRU cuts test RMSE vs Persistence by 8.8% (PV), 31.3% (load), and 21.3% (net demand). On the locked test set itself, `hgb` slightly outperformed `gru` on load RMSE (`27.51` vs `28.19 W`) and net-demand RMSE (`36.12` vs `37.48 W`). Because `locked_test` falls in winter (Dec–Feb) while training runs Feb–Sep, load intervals under-cover (`81.5%–84.1%` vs `90%` nominal).

<table>
  <tr>
    <td width="50%"><img src="reports/figures/fig03_forecast_pv_90ci.png" alt="PV forecast" width="100%" /><br /><sub><b>Fig. 3.</b> Locked-test PV forecast with 90% intervals.</sub></td>
    <td width="50%"><img src="reports/figures/fig04_forecast_load_90ci.png" alt="Load forecast" width="100%" /><br /><sub><b>Fig. 4.</b> Locked-test load forecast with 90% intervals.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/figures/fig05_gru_training_curves.png" alt="GRU curves" width="100%" /><br /><sub><b>Fig. 5.</b> GRU training and validation curves (RTX 5060).</sub></td>
    <td width="50%"><img src="reports/figures/fig12_horizon_error_and_calibration.png" alt="Horizon metrics" width="100%" /><br /><sub><b>Fig. 12.</b> RMSE and PICP at 1, 5, and 15 min.</sub></td>
  </tr>
</table>

### 14-Day Paired Controller Replay (Table 2)

`500 Wh`, `±400 W`, `100 W/min` ramp limit, initial SOC `50%`.

| Controller | Days | CumRampExc (W) | Viol/day | WorstRamp (W) | Throughput (Wh) | Term ΔE (Wh) | Latency (ms) |
|------------|------|----------------|----------|---------------|-----------------|--------------|--------------|
| `no_battery` | 14 | 1034.47 ± 1158.78 | 14.21 | 191.77 | 0.0 | 0.0 | 0.063 |
| `reactive_ramp` | 14 | 0.0 ± 0.0 | 0.0 | 94.15 | 15.09 | −1.94 | 0.067 |
| `fixed_reserve` | 14 | 0.0 ± 0.0 | 0.0 | 94.15 | 15.09 | −1.94 | 0.074 |
| `forecast_aware` | 14 | 0.1 ± 0.11 | 15.93 | 94.16 | 22.63 | −0.01 | 1.072 |
| `adaptive_reserve` | 14 | 0.0 ± 0.0 | 0.0 | 72.2 | 248.61 | −67.72 | 0.823 |

`adaptive_reserve` trims the worst single-step ramp from `94.15 W/min` to `72.2 W/min`, but drives much higher cycling (`248.61` vs `15.09 Wh/day`) and ends `67.72 Wh` lower. Across `R = 25–100 W/min` on mild winter days, `ordered` vs `iid` error blocks and `reserve_check` ON/OFF gave identical trajectories (`reserve_conflicts = 0`).

<table>
  <tr>
    <td width="50%"><img src="reports/figures/fig06_battery_energy_reserves.png" alt="Battery energy" width="100%" /><br /><sub><b>Fig. 6.</b> Battery SOC vs hard limits and reserve bands.</sub></td>
    <td width="50%"><img src="reports/figures/fig07_requested_vs_applied_battery.png" alt="Req vs applied" width="100%" /><br /><sub><b>Fig. 7.</b> Requested vs plant-applied battery power.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/figures/fig08_controller_cloud_comparison.png" alt="Cloud ramp" width="100%" /><br /><sub><b>Fig. 8.</b> Synthetic <code>cloud_ramp</code> multi-controller overlay.</sub></td>
    <td width="50%"><img src="reports/figures/fig09_daily_paired_and_tradeoff.png" alt="Paired trade-off" width="100%" /><br /><sub><b>Fig. 9.</b> 14-day paired distributions and ramp vs throughput.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/figures/fig15_ramp_sensitivity_sweep.png" alt="Sensitivity sweep" width="100%" /><br /><sub><b>Fig. 15.</b> 90-run ramp sensitivity sweep (<code>R = 20..150 W/min</code>).</sub></td>
    <td width="50%"><img src="reports/figures/fig18_demand_spike_and_outage_overlay.png" alt="Spike and outage" width="100%" /><br /><sub><b>Fig. 18.</b> Synthetic demand spike &amp; 90-min outage.</sub></td>
  </tr>
</table>

<details>
<summary><b>Full 90-run ramp sensitivity sweep (Table 4, 30 rows)</b></summary>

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
| 75 | `adaptive_reserve` | 0.00 | 0.00 | 59.50 | 214.25 | 0.00 |
| 75 | `fixed_reserve` | 0.00 | 0.00 | 74.15 | 10.51 | 0.00 |
| 75 | `forecast_aware` | 0.09 | 12.33 | 74.17 | 15.94 | 0.00 |
| 75 | `no_battery` | 650.58 | 10.67 | 163.65 | 0.00 | 0.00 |
| 75 | `reactive_ramp` | 0.00 | 0.00 | 74.15 | 10.51 | 0.00 |
| 100 | `adaptive_reserve` | 0.00 | 0.00 | 67.83 | 213.94 | 0.00 |
| 100 | `fixed_reserve` | 0.00 | 0.00 | 90.82 | 6.41 | 0.00 |
| 100 | `forecast_aware` | 0.05 | 8.00 | 90.82 | 10.45 | 0.00 |
| 100 | `no_battery` | 445.68 | 6.67 | 163.65 | 0.00 | 0.00 |
| 100 | `reactive_ramp` | 0.00 | 0.00 | 90.82 | 6.41 | 0.00 |
| 150 | `adaptive_reserve` | 0.00 | 0.00 | 77.33 | 213.69 | 0.00 |
| 150 | `fixed_reserve` | 0.00 | 0.00 | 111.94 | 3.12 | 0.00 |
| 150 | `forecast_aware` | 0.02 | 2.67 | 111.95 | 5.52 | 0.00 |
| 150 | `no_battery` | 231.32 | 3.00 | 163.65 | 0.00 | 0.00 |
| 150 | `reactive_ramp` | 0.00 | 0.00 | 111.94 | 3.12 | 0.00 |

</details>

### Fault Tolerance, Demand Response & Multi-Agent Parity (Table 3)

| Run / Detector | Checks On | Recall | FAR | Precision | Mean Recovery Steps |
|----------------|-----------|--------|-----|-----------|---------------------|
| `fault_fault_missing_pv_chkON` | `True` | 1.0000 | 0.0000 | 1.0000 | 0.0 |
| `fault_fault_missing_pv_chkOFF` | `False` | 0.0000 | 0.0000 | `None` | 0.0 |
| `fault_fault_bias_stuck_stale_chkON` | `True` | 0.7805 | 0.0000 | 1.0000 | 0.0 |
| `fault_fault_bias_stuck_stale_chkOFF` | `False` | 0.0000 | 0.0000 | `None` | 0.0 |
| `fault_genuine_cloud_vs_fault_chkON` | `True` | `None` | 0.0000 | `None` | `None` |
| `fault_genuine_cloud_vs_fault_chkOFF` | `False` | `None` | 0.0000 | `None` | `None` |
| `IsolationForest_ablation` | N/A | 0.0000 | 0.0528 | 0.0000 | 0.0 |

- **Demand response suite (`experiments/manifests/experiment_suite_summary.json`):** `flexible_pump_beneficial` (`pump_01`, illustrative 30 W / 60 Wh) shifted `56.0 Wh` (`1/1` completed, `0` missed deadlines); `flexible_pump_no_benefit` shifted `0.0 Wh`. *(Note: the separate interactive run shown in screenshot 8 shifted `20.5 Wh`.)*
- **Centralized vs coordinated agents (Day 0, 1,440 steps):** identical dispatch, `0.0 W` balance error, `207.8114 Wh` throughput; mean latency `0.4089 ms` (centralized) vs `0.8409 ms` (coordinated); p95 `0.5891 ms` vs `1.1291 ms`.

<table>
  <tr>
    <td width="50%"><img src="reports/figures/fig10_fault_detection_recovery.png" alt="Fault detection" width="100%" /><br /><sub><b>Fig. 10.</b> Synthetic fault injection, detection &amp; recovery.</sub></td>
    <td width="50%"><img src="reports/figures/fig11_demand_response_comparison.png" alt="DR comparison" width="100%" /><br /><sub><b>Fig. 11.</b> Illustrative <code>pump_01</code> shifting vs no-benefit case.</sub></td>
  </tr>
</table>

---

## Patent Drawings, Reports & Tables

Exported tables (`CSV`, `Markdown`, IEEE `LaTeX`) live in [`reports/final/tables/`](reports/final/tables/), full mapping notes in [reports/final/PATENT_AND_PUBLICATION_PACKAGE.md](reports/final/PATENT_AND_PUBLICATION_PACKAGE.md), and editable Word documents at:
- [SolarSymphony_Academic_Report.docx](reports/final/SolarSymphony_Academic_Report.docx) (`3.98 MB`)
- [SolarSymphony_Hardware_Integration_Guide.docx](reports/final/SolarSymphony_Hardware_Integration_Guide.docx) (`0.39 MB`)

<table>
  <tr>
    <td width="34%"><img src="reports/figures/fig13_patent_system_block_diagram.png" alt="Patent block diagram" width="100%" /><br /><sub><b>Fig. 13.</b> System block diagram (<code>100–190</code>).</sub></td>
    <td width="33%"><img src="reports/figures/fig16_patent_adaptive_reserve_flowchart.png" alt="Patent flowchart" width="100%" /><br /><sub><b>Fig. 16.</b> Adaptive-reserve flowchart (<code>S201–S208</code>).</sub></td>
    <td width="33%"><img src="reports/figures/fig19_esp32_hil_and_isolation_diagram.png" alt="ESP32 isolation diagram" width="100%" /><br /><sub><b>Fig. 19.</b> ESP32 HIL &amp; DC isolation boundary.</sub></td>
  </tr>
</table>

*These drawings are technical documentation, not legal advice; formal prior-art review is required before any filing.*

---

## Quick Start (Windows PowerShell)

```powershell
git clone https://github.com/Aadersh2996/SolarSymphony---Smart-Microgrid-Console.git
cd SolarSymphony---Smart-Microgrid-Console

python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev,dl]"
npm --prefix frontend install
Copy-Item .env.example .env

# Download & prepare data (one-time; raw files stay outside Git)
.\.venv\Scripts\python.exe -m microgrid.cli data download --config configs/data.yaml
.\.venv\Scripts\python.exe -m microgrid.cli data download-weather --config configs/data.yaml
.\.venv\Scripts\python.exe -m microgrid.cli data prepare --config configs/data.yaml

# Train models and run experiments
.\.venv\Scripts\python.exe -m microgrid.cli train --config configs/forecast.yaml --device auto
.\.venv\Scripts\python.exe -m microgrid.cli compare --config configs/scenarios.yaml

# Run backend (Terminal 1) and frontend (Terminal 2)
.\.venv\Scripts\python.exe -m microgrid.cli serve --host 127.0.0.1 --port 8000
npm --prefix frontend run dev
```

Open `http://127.0.0.1:5173`. On macOS/Linux, replace `.\.venv\Scripts\python.exe` with `.venv/bin/python` and `Copy-Item` with `cp`.

Useful checks:
```powershell
.\.venv\Scripts\python.exe -m microgrid.cli hardware
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m ruff check src tests
.\.venv\Scripts\python.exe -m ruff format --check src tests
npm --prefix frontend run typecheck
npm --prefix frontend run build
```

Other CLI commands: `data inspect`, `evaluate-forecast --split test`, `replay --config configs/run.yaml --overwrite`, `report`.

---

## API & Optional ESP32 HIL

Localhost-only FastAPI server (`http://127.0.0.1:8000`, schema `v=1`; full spec in [docs/API.md](docs/API.md)):
`GET /health`, `/scenarios`, `/datasets`, `/models`, `/models/preview/{target}`, `/experiments`, `/figures/{filename}`, `/runs`, `/runs/{id}`, `/runs/{id}/series`, `/runs/{id}/metrics`, `POST /runs`, `/runs/{id}/stop`, `/pause`, `/resume`, `/scenario`, plus `GET /runs/{id}/events` (SSE) and `WS /runs/{id}/ws`.

```json
{"v":1,"run_id":"hil_01","step":42,"time_utc":"2026-12-21T10:00:00+00:00","pv_w":100.0,"load_w":300.0,"battery_wh":250.0,"previous_grid_w":150.0,"ramp_limit_w":100.0,"units":"W,Wh"}
{"v":1,"run_id":"hil_01","step":42,"battery_w":50.000,"reason":"ramp_limit","status":"ok"}
```

Optional ESP32 USB-serial bridge (`src/microgrid/transport/serial_adapter.py`) defaults to disconnected (`SOLARSYMPHONY_ESP32_PORT=`), validates schema/`v`/`run_id`/`step`/range, and falls back to `0.0 W` on error or timeout (`500 ms`). Never connect to AC utility mains; see [docs/HARDWARE_INTEGRATION.md](docs/HARDWARE_INTEGRATION.md).

---

## Repository Layout

```text
configs/                YAML configs (data, forecast, plant, control, scenarios, run)
data/manifests/         Dataset checksums and inspection metadata (raw data ignored)
docs/                   Architecture, API, data dictionary, safety, hardware, decisions, guide
experiments/manifests/  Suite summaries, daily CSVs, ramp sweep & ablations
firmware/esp32/         Uncompiled ESP-IDF C template (low-voltage HIL only)
frontend/               React 18, TypeScript, Vite, Tailwind, Three.js, Recharts console
reports/
  figures/              19 generated 300-DPI PNG figures
  screenshots/          12 live dashboard captures
  final/                Word reports, publication notes, CSV/MD/LaTeX tables
src/microgrid/          Python package (data, forecast, plant, control, agents, faults, scheduling, api, reporting)
tests/                  Unit/integration tests and offline CSV fixture
```

---

## Limitations

- ESP32 firmware (`firmware/esp32/main/main.c`) is uncompiled and has not been validated on hardware.
- NIST NZERTF is a temperate U.S. residential house (2015–2016); local Indian campus data is needed before field claims.
- Winter `locked_test` seasonal shift causes load interval under-coverage (`81.5%–84.1%` vs `90%`).
- `adaptive_reserve` cuts worst ramp substantially at higher battery throughput; tune `smoothing_strength` per battery wear cost.

---

## References

1. A. H. Fanney *et al.*, "Net-zero and beyond! Design and performance of NIST's net-zero energy residential test facility," *Energy and Buildings*, 101:95–109, 2015. DOI: `10.1016/j.enbuild.2015.05.002`
2. NIST, *NZERTF Year 2 Data Portal*, 2015–2016. https://pages.nist.gov/netzero/data.html
3. D. Yang *et al.*, "History and trends in solar irradiance and PV power forecasting," *Solar Energy*, 168:60–101, 2018. DOI: `10.1016/j.solener.2017.11.023`
4. K. Cho *et al.*, "Learning phrase representations using RNN encoder–decoder," *EMNLP*, pp. 1724–1734, 2014. DOI: `10.3115/v1/D14-1179`
5. T. Gneiting and A. E. Raftery, "Strictly proper scoring rules, prediction, and estimation," *JASA*, 102(477):359–378, 2007. DOI: `10.1080/016214506000001437`
6. Y. Romano, E. Patterson, and E. J. Candès, "Conformalized quantile regression," *NeurIPS*, 32:3538–3548, 2019.
7. A. N. Angelopoulos and S. Bates, "Conformal prediction: A gentle introduction," *Found. Trends Mach. Learn.*, 16(4):494–591, 2023. DOI: `10.1561/2200000101`
8. A. Parisio, E. Rikos, and L. Glielmo, "A model predictive control approach to microgrid operation optimization," *IEEE TCST*, 22(5):1813–1827, 2014. DOI: `10.1109/TCST.2013.2295737`
9. F. T. Liu, K. M. Ting, and Z.-H. Zhou, "Isolation forest," *IEEE ICDM*, pp. 413–422, 2008. DOI: `10.1109/ICDM.2008.17`
10. W. Kritzinger *et al.*, "Digital Twin in manufacturing: A categorical literature review," *IFAC-PapersOnLine*, 51(11):1016–1022, 2018. DOI: `10.1016/j.ifacol.2018.08.474`
11. C. Bergmeir and J. M. Benítez, "On the use of cross-validation for time series predictor evaluation," *Information Sciences*, 191:192–213, 2012. DOI: `10.1016/j.ins.2011.12.028`
12. D. Avgoloupis *et al.*, "Residential energy dataset with EVs, PV and tariff variability in Ireland," *Scientific Data*, 2026. DOI: `10.1038/s41597-026-07186-3`
13. NASA LaRC, *POWER Project*, 2024. https://power.larc.nasa.gov/
14. U.S. DOE / NREL, *PVDAQ via OEDI Data Lake*, 2026. DOI: `10.25984/1846021`
15. United Nations, *2030 Agenda — SDGs 7, 9, 11, 12, 13*, 2015. https://sdgs.un.org/goals

---

## Docs & License

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/DATA_DICTIONARY.md](docs/DATA_DICTIONARY.md) · [docs/API.md](docs/API.md) · [docs/EXPERIMENT_PROTOCOL.md](docs/EXPERIMENT_PROTOCOL.md)
- [docs/HARDWARE_INTEGRATION.md](docs/HARDWARE_INTEGRATION.md) · [docs/SAFETY.md](docs/SAFETY.md) · [docs/USER_GUIDE.md](docs/USER_GUIDE.md) · [docs/DECISIONS.md](docs/DECISIONS.md) · [docs/RESEARCH_LOG.md](docs/RESEARCH_LOG.md) · [docs/ASSET_ATTRIBUTION.md](docs/ASSET_ATTRIBUTION.md)

[MIT License](LICENSE). Primary data: NIST NZERTF Year 2 (public domain); irradiance context: NASA POWER (2024).
