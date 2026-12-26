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
![Tests](https://img.shields.io/badge/pytest-39%20passed-2ea44f)
![License](https://img.shields.io/badge/License-MIT-slate)

<!-- After publishing on Zenodo, uncomment and replace XXXXXXX with your minted DOI:
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.XXXXXXX.svg)](https://doi.org/10.5281/zenodo.XXXXXXX)
-->

</div>

SolarSymphony is a local-first Python and React/Three.js platform for short-horizon PV and building-load forecasting (`1–15 min` at 1-minute resolution), battery dispatch under grid ramp limits, deficit-aware flexible load scheduling, sensor fault validation, and matched-budget controller benchmarking.

Grid exchange (`G_t`) is **simulated in software**. Simulator runs are not presented as a validated physical digital twin. The optional ESP32 serial adapter and ESP-IDF C template (`firmware/esp32/`) remain disconnected by default and have not been compiled or tested on physical hardware.

---

## Dashboard Views

Captures taken directly from the live dark-mode console at `http://127.0.0.1:5173` backed by FastAPI at `http://127.0.0.1:8000` (`cmp_day00_adaptive_reserve` causal NIST replay at step `403`, `dr_demo_flexible_pump_beneficial` for DR/fault views, and the 14-day Conference Lab run). Light mode and a 4-tab plain-English `Presenter` dashboard are also built into the same UI.

<table>
  <tr>
    <td width="50%"><img src="reports/screenshots/01_command_centre_nature.jpg" alt="Command Centre Nature" width="100%" /><br /><sub><b>Command Centre (<code>NATURE</code>)</b> — <code>cmp_day00_adaptive_reserve</code>, step 403 (PV 279.0 W, GHI 774 W/m², Load 24.9 W, Net −254.1 W, SOC 41.0%, Grid −227.8 W export).</sub></td>
    <td width="50%"><img src="reports/screenshots/02_command_centre_city.jpg" alt="Command Centre City" width="100%" /><br /><sub><b>Command Centre (<code>CITY</code>)</b> — solar farm, substation, LiFePO₄ BESS containers, catenary distribution, and urban load district.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/screenshots/03_command_centre_flow.jpg" alt="Command Centre Flow" width="100%" /><br /><sub><b>Command Centre (<code>FLOW</code>)</b> — animated SVG power-flow diagram obeying <code>N = Load − PV</code>, <code>G = N − B</code>.</sub></td>
    <td width="50%"><img src="reports/screenshots/04_environment_drawer.jpg" alt="Environment Drawer" width="100%" /><br /><sub><b>Environment &amp; Weather Drawer</b> — Chennai defaults, weather presets, Visual Preview toggle, battery/grid/load controls, and stream delay.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/screenshots/05_environment_and_parameters.jpg" alt="Environment & Parameters" width="100%" /><br /><sub><b>Environment Controls &amp; Parameters</b> — full-width inputs above collapsible Input and Output telemetry tables.</sub></td>
    <td width="50%"><img src="reports/screenshots/06_live_energy_scene.jpg" alt="Live Energy Scene" width="100%" /><br /><sub><b>Live Energy Scene</b> — infrastructure camera presets and Asset Telemetry Inspector (PV 279.03 W, GHI 774.0 W/m², Fc h+1 258.9 [244.6, 273.2] W, <code>gru_pv_w_v1</code>).</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/screenshots/07_simulator_twin.jpg" alt="Simulator / Twin" width="100%" /><br /><sub><b>Simulator / Twin</b> — reproducible launcher with <code>scenario_risk</code>, causal <code>regime</code> error-block mode, optional throughput budget, and playback scrubber.</sub></td>
    <td width="50%"><img src="reports/screenshots/08_forecast_studio.jpg" alt="Forecast Studio" width="100%" /><br /><sub><b>Forecast Studio (<code>pv_w</code>, +5 min)</b> — locked-test curve with 90% split-conformal band, horizon error bars, and full model ladder comparison table.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/screenshots/09_energy_control_power_weather.jpg" alt="Energy Control Power & Weather" width="100%" /><br /><sub><b>Energy Control (Power &amp; Weather)</b> — terminal SOC gauge, PV generation, load, observed NIST irradiance, and explicit <code>Unavailable</code> cloud cover.</sub></td>
    <td width="50%"><img src="reports/screenshots/10_energy_control_dispatch_soc.jpg" alt="Energy Control Dispatch & SOC" width="100%" /><br /><sub><b>Energy Control (Dispatch &amp; SOC)</b> — net demand, simulated grid exchange, requested vs applied battery dispatch, and SOC bounds.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/screenshots/11_energy_control_energy_ramp.jpg" alt="Energy Control Energy & Ramp" width="100%" /><br /><sub><b>Energy Control (Energy, Ramp &amp; Audit)</b> — battery energy &amp; reserve band, cumulative Wh integral, 1-min grid ramp trace, and step decision audit log.</sub></td>
    <td width="50%"><img src="reports/screenshots/12_deficit_demand_response.jpg" alt="Deficit & Demand Response" width="100%" /><br /><sub><b>Deficit &amp; DR</b> — <code>dr_demo_flexible_pump_beneficial</code> (<code>pump_01</code> 30 W / 60 Wh completed, 0 missed deadlines, 9.5 Wh shifted, 0.43 Wh unserved critical load).</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/screenshots/13_fault_monitor.jpg" alt="Fault Monitor" width="100%" /><br /><sub><b>Fault Monitor</b> — <code>dr_demo_flexible_pump_beneficial</code> validation flags, 0 degraded steps, 0.00% false-alarm rate, and hysteresis recovery timeline.</sub></td>
    <td width="50%"><img src="reports/screenshots/14_experiments.jpg" alt="Experiments" width="100%" /><br /><sub><b>Experiments</b> — 14-day locked-test comparison bars, daily summary table, ablations, and centralized vs coordinated agent latencies.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/screenshots/15_conference_lab_scorecard.jpg" alt="Conference Lab Scorecard" width="100%" /><br /><sub><b>Conference Lab — Scorecard</b> — 14-day matched-budget KPIs (50 W/min, 150 Wh/d, 0 violations, P95 2.57 ms) and honest Go/Revise evaluation matrix.</sub></td>
    <td width="50%"><img src="reports/screenshots/16_conference_lab_mechanism.jpg" alt="Conference Lab Mechanism" width="100%" /><br /><sub><b>Conference Lab — Mechanism Inspector</b> — candidate first-action composite score &amp; exact CVaR curve, Pareto frontier, and paired day-block bootstrap deltas.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/screenshots/17_conference_lab_leaderboard.jpg" alt="Conference Lab Leaderboard" width="100%" /><br /><sub><b>Conference Lab — Leaderboard &amp; Sweeps</b> — 10-policy paired leaderboard, multi-seed temporal ablations, and interactive <code>1C</code> capacity/ramp/SOC/degradation sweeps.</sub></td>
    <td width="50%"><img src="reports/screenshots/18_conference_lab_audit.jpg" alt="Conference Lab Audit" width="100%" /><br /><sub><b>Conference Lab — Milestone 1 Audit</b> — SHA-256 checksums, physics hand-check (ΔE = 3.508772 Wh, G = 400 W), and near-limit reserve-gate verification.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/screenshots/19_data_and_models.jpg" alt="Data & Models" width="100%" /><br /><sub><b>Data &amp; Models</b> — NIST NZERTF Year 2 audit (525,597 rows, 4,320 min max gap, <code>r=0.999619</code>, ×0.04 scale), causal SHA-256, and RTX 5060 GRU registry.</sub></td>
    <td width="50%"><img src="reports/screenshots/20_system_hardware.jpg" alt="System / Hardware" width="100%" /><br /><sub><b>System / Hardware</b> — <code>ONLINE</code> FastAPI runtime (Python 3.10.11, RTX 5060 CUDA 12.8), disconnected ESP32 warning, and NDJSON wire contract.</sub></td>
  </tr>
</table>

---

## What It Includes

- **Causal Forecasting (`src/microgrid/forecast/`)** — 1-minute pipeline predicting `t+1..t+15` (reporting 1, 5, and 15 min) with Persistence, Ridge, `HistGradientBoostingRegressor`, and a 2-layer PyTorch GRU trained on an RTX 5060 Laptop GPU (`cuda:0`, `305.6 MB` peak VRAM). Split-conformal intervals target `90%` nominal coverage on a chronological calibration split. Calibration residual blocks (`600 × 15`) are inner-joined on exact UTC issue timestamps and partitioned into three causal issue-time regimes (`night_calm`, `day_steady`, `ramp_volatile`).
- **Control & Dispatch (`src/microgrid/control/`)** — Seven controllers evaluated on identical traces: `no_battery`, `reactive_ramp`, `fixed_reserve`, `forecast_aware` (15-step `L-BFGS-B` optimizer), `forecast_smoothing` (gate-off smoothing baseline), `adaptive_reserve` (error-block reserve replay), and `scenario_risk` (vectorized receding-horizon exact Rockafellar-Uryasev `CVaR` rollout with budget-dual scarcity scoring and `ordered`, `regime`, `permuted`, `iid`, and `zero_error` modes).
- **Plant Simulator (`src/microgrid/plant/`)** — Independent deterministic step function enforcing SOC bounds, power limits, directional efficiencies, grid-mode islanding/caps, and ramp intersections, keeping `requested_b_w` separate from `applied_b_w`. Supports `replay`, 11 seeded `scenario` traces, `hil` (template), and `physical` (disconnected).
- **In-Process Agents (`src/microgrid/agents/`)** — Typed Pydantic v2 (`extra="forbid"`) `ForecastAgent`, `BatteryAgent`, `LoadAgent`, and `Coordinator` checking `v`, `run_id`, `step`, timestamps, budget/terminal targets, and timeouts.
- **Deficit & Demand Response (`src/microgrid/scheduling/`)** — Forecast shortfall detection and deadline-aware scheduling for flexible tasks (illustrative `pump_01`: `30 W / 60 Wh`), paired with a tight-window no-benefit control.
- **Fault Validation (`src/microgrid/faults/`)** — Schema, freshness, physical range, non-zero stuck-sensor, asymmetric upward-spike MAD rule (preserving genuine downward cloud drops), and battery residual checks with `n=5` hysteresis recovery, plus an `IsolationForest` comparison.
- **API & Web Console (`src/microgrid/api/`, `frontend/`)** — FastAPI on `127.0.0.1:8000` (REST, SSE, WebSocket, SQLite run index) and a React 18 / TypeScript / Three.js / Recharts frontend with dark-mode default, light-mode parity, `NATURE | CITY | FLOW` views, Conference Lab (`#validation`), and a 4-tab plain-English `Presenter` mode.
- **Reports & Archiving (`reports/`, `.zenodo.json`, `CITATION.cff`)** — 19 publication/patent figures, 7 conference validation figures, exported CSV/MD/LaTeX tables, `SolarSymphony_Academic_Report.docx`, `SolarSymphony_Conference_Validation_Addendum.docx`, `SolarSymphony_Hardware_Integration_Guide.docx`, and ready-to-publish Zenodo/CFF metadata.

---

## Architecture

`plant` never imports `control`, `forecast`, `agents`, or `api`. Every core module runs from the CLI or `pytest` without a browser or ESP32.

```mermaid
flowchart LR
    D["NIST NZERTF Y2 / Scenarios\n1-min UTC (causal ffill)"] --> Q["Fault & Quality Gate\nSchema, Freshness, Stuck,\nAsymmetric MAD, Bias"]
    Q --> F["Forecast Agent\nPersistence / Ridge / HGB / GRU\n90% Split-Conformal CI"]
    F --> R["Causal Error-Block Library\n600 x 15 Unconditional +\nnight_calm / day_steady / ramp_volatile"]
    Q --> L["Load & Deficit Agent\nShortfall + Flexible Tasks"]
    Q --> B["Battery Agent\nFeasible Limits + Reserves"]
    F --> C["Coordinator\nPydantic v2 (v, run_id, step)"]
    R --> C
    L --> C
    B --> C
    C --> P["Plant Simulator\nEnforces Bounds & Ramp\nB_requested vs B_applied"]
    P --> S["FastAPI + SQLite\n127.0.0.1:8000 · REST/SSE/WS"]
    S --> UI["React + Three.js Console\n127.0.0.1:5173 · Console / Lab / Presenter"]
    C -. "Optional Disconnected\n115200 baud NDJSON" .-> H["ESP32 Template\nNot Tested on Hardware"]
```

<p align="center">
  <img src="reports/figures/fig01_system_architecture.png" alt="System architecture" width="94%" />
</p>

---

## Mathematical Convention

One sign convention is shared across the simulator, controllers, API schemas, dashboard charts, 3D flow animations, tests, reports, and ESP32 C template:

- Power in `W`, energy in `Wh`, `dt_h = step_seconds / 3600` (`60 s` default → `1/60 h`). After validation, `pv_w >= 0` and `load_w >= 0`.
- **Net demand:** $N_t = \text{load}_{w,t} - \text{pv}_{w,t}$
- **Battery power:** $B_t > 0$ discharges into the bus; $B_t < 0$ charges from the bus.
- **Grid power:** $G_t = N_t - B_t$ ($G_t > 0$ import, $G_t < 0$ export).
- **Battery energy update** (directional efficiencies, round-trip `0.95 × 0.95 = 0.9025`):

$$E_{t+1} = E_t - \frac{\max(B_t, 0)\,\Delta t_h}{\eta_{\text{discharge}}} + \max(-B_t, 0)\,\Delta t_h\,\eta_{\text{charge}}$$

- **Feasibility & ramp clamping:** The plant independently clips `B_requested` to `[-B_max_chg, B_max_dis]` using `E_min = C * SOC_min`, `E_max = C * SOC_max`, and intersects with `[N_t - (G_{t-1} + R), N_t - (G_{t-1} - R)]`. When the intersection is empty, it selects the closest feasible action and records an unavoidable ramp exceedance.
- **Hand check:** Discharging `200 W` for `60 s` at `eta_discharge = 0.95` reduces stored energy by `200 × (1/60) / 0.95 ≈ 3.5088 Wh`. With `N = 600 W`, grid import is `G = 400 W`.
- **Defaults (`configs/plant.yaml`):** `500 Wh`, SOC `15%–85%` (`75–425 Wh`), `±400 W`, `eta_charge = eta_discharge = 0.95`, initial SOC `50%`, grid ramp limit `100 W/min` (validation suite evaluates `50 W/min`, `25 W/min`, and `100 W/min`).

---

## Dataset & Audit

Raw downloads remain outside Git under `data/raw/` with SHA-256 manifests in `data/manifests/`. See [docs/DATA_DICTIONARY.md](docs/DATA_DICTIONARY.md) for column mappings.

| Dataset | Source / DOI | Resolution & Span | Status | Purpose | Caveats |
|---------|-------------|-------------------|--------|---------|---------|
| **NIST NZERTF Year 2** | [pages.nist.gov/netzero/data.html](https://pages.nist.gov/netzero/data.html) (Public Domain) | 1-min, `2015-02-01` → `2016-02-01` (`525,597` rows) | Downloaded (~1.15 GiB, 6 CSVs) | Core PV + load + weather forecasting & replay | U.S. temperate test house, not an Indian campus |
| **NASA POWER (Chennai)** | [power.larc.nasa.gov](https://power.larc.nasa.gov/) | Hourly, 2024 (`13.0827°N, 80.2707°E`) | Downloaded (JSON) | External irradiance context | Gridded satellite/reanalysis, not a local sensor |
| **NREL PVDAQ** | DOI `10.25984/1846021` | Typically 15-min | Not downloaded | Optional PV cross-site reference | No matched building load; V3 API retired |
| **Dingle Peninsula** | DOI `10.1038/s41597-026-07186-3` (CC BY 4.0) | 30-min | Not downloaded | Conceptual EV/battery DR context | Too coarse for 1-min forecasting |

Highlights from the causal NIST Year 2 audit (`nist_nzertf_y2_minute.parquet`, `sha256: 1ed350d6a7b4e15357ca83fed0adea50f057906b7e29c400ed0335810429a5dd`):
- Uniform `×0.04` scaling for the `500 Wh` rig; raw columns preserved intact.
- Inverter vs redundant shunt PV cross-check (`n = 515,771`): Pearson `r = 0.999619`, MAE `31.86 W`, RMSE `80.28 W`.
- Excluded 2 PV inverter feed-in legs (`Elec_PowerPV1of2`/`PV2of2`) and 21 DAQ instrumentation channels from building load.
- Longest missing gap: `4,320 min`. **Strictly causal forward-fill** (`ffill`) replaces earlier linear interpolation so future readings never enter issue-time features; imputed rows remain flagged and excluded from evaluation scoring.
- Chronological split (no shuffling, boundary windows excluded): `train` 60% (Feb–Sep 2015), `calibration` 15%, `validation` 10%, `locked_test` 15% (Dec 8, 2015 – Feb 1, 2016).
- Causal regime-conditioned calibration residual libraries (`models/calibration_error_regimes.npz`, `source_models: pv=gru,load=gru`, exact UTC issue-timestamp inner join):
  - `night_calm` (`600 × 15`): mean `|err| = 7.33 W`, P95 `22.95 W`
  - `day_steady` (`600 × 15`): mean `|err| = 21.52 W`, P95 `79.14 W`
  - `ramp_volatile` (`600 × 15`): mean `|err| = 28.06 W`, P95 `109.68 W`
  - unconditional (`600 × 15`): mean `|err| = 18.67 W`, P95 `79.56 W`

<table>
  <tr>
    <td width="34%"><img src="reports/figures/fig02_data_audit_monthly.png" alt="Monthly audit" width="100%" /><br /><sub><b>Fig. 2.</b> Monthly PV/load profiles &amp; outage audit.</sub></td>
    <td width="33%"><img src="reports/figures/fig14_imputation_and_meter_crosscheck.png" alt="Meter cross-check" width="100%" /><br /><sub><b>Fig. 14.</b> Meter cross-check &amp; imputation comparison.</sub></td>
    <td width="33%"><img src="reports/figures/fig17_india_nasa_power_context.png" alt="NASA POWER context" width="100%" /><br /><sub><b>Fig. 17.</b> NIST pyranometer vs NASA POWER Chennai 2024.</sub></td>
  </tr>
</table>

---

## Results (Causal Pipeline)

### Forecasting Ladder — Locked Test (Table 1)

Trained on `NVIDIA GeForce RTX 5060 Laptop GPU` (`torch 2.11.0+cu128`, peak GRU VRAM `305.6 MB`). Model selection uses validation `1..15 min` RMSE only (`*` = validation winner).

| Target | Model | ValRMSE (W) | TestMAE (W) | TestRMSE (W) | h1RMSE | h5RMSE | h15RMSE | PICP90 | MPIW (W) |
|--------|-------|-------------|-------------|--------------|--------|--------|---------|--------|----------|
| `pv_w` | persistence | 21.23 | 6.12 | 23.54 | 15.12 | 21.40 | 28.24 | 93.6% | 26.85 |
| `pv_w` | ridge | 19.43 | 8.68 | 21.64 | 13.87 | 19.84 | 25.65 | 93.8% | 36.28 |
| `pv_w` | hgb | 19.17 | 7.16 | 21.95 | 15.78 | 20.82 | 24.87 | 94.4% | 40.03 |
| **`pv_w*`** | **gru** | **18.50** | 7.50 | **21.48** | 15.39 | 19.84 | 24.83 | 93.4% | 35.16 |
| `load_w` | persistence | 29.42 | 19.35 | 41.03 | 19.21 | 37.25 | 47.80 | 79.8% | 70.63 |
| `load_w` | ridge | 26.29 | 20.17 | 33.39 | 18.15 | 32.03 | 37.05 | 84.0% | 61.94 |
| `load_w` | hgb | 20.76 | 15.61 | 27.52 | 15.97 | 26.74 | 30.71 | 81.7% | 47.01 |
| **`load_w*`** | **gru** | **20.35** | **15.08** | 27.81 | 17.10 | 26.72 | 31.24 | 83.4% | 46.45 |
| `net_demand_w` | persistence | 36.44 | 23.88 | 47.61 | 24.45 | 43.15 | 55.98 | 87.1% | 102.64 |
| `net_demand_w` | ridge | 33.27 | 24.36 | 40.12 | 22.88 | 37.92 | 45.55 | 89.9% | 102.93 |
| `net_demand_w` | hgb | 29.27 | 20.70 | 36.07 | 22.29 | 33.88 | 41.56 | 90.5% | 89.32 |
| **`net_demand_w*`** | **gru** | **28.99** | 21.11 | 37.47 | 23.47 | 35.43 | 42.61 | 89.7% | 90.33 |

On the winter locked test set, `hgb` narrowly beats `gru` on load RMSE (`27.52` vs `27.81 W`) and net-demand RMSE (`36.07` vs `37.47 W`), while seasonal shift from Feb–Sep training to Dec–Feb testing leaves load intervals under-covering (`81.7%–83.4%` vs `90%` nominal).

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

### 14-Day Paired Controller Replay — Default `100 W/min` (Table 2)

| Controller | Days | CumRampExc (W) | Viol/day | WorstRamp (W) | Throughput (Wh) | Term ΔE (Wh) | Latency (ms) |
|------------|------|----------------|----------|---------------|-----------------|--------------|--------------|
| `no_battery` | 14 | 1034.47 ± 1158.78 | 14.21 | 191.78 | 0.0 | 0.0 | 0.063 |
| `reactive_ramp` | 14 | 0.0 ± 0.0 | 0.0 | 94.17 | 15.09 | −1.94 | 0.068 |
| `fixed_reserve` | 14 | 0.0 ± 0.0 | 0.0 | 94.17 | 15.09 | −1.94 | 0.076 |
| `forecast_aware` | 14 | 0.1 ± 0.11 | 16.29 | 94.18 | 22.63 | −0.01 | 1.098 |
| `adaptive_reserve` | 14 | 0.0 ± 0.0 | 0.0 | 66.53 | 240.69 | −7.71 | 0.827 |

At `100 W/min`, `reactive_ramp` already reaches `0.0 W` exceedance with `15.09 Wh/day`. `adaptive_reserve` lowers the worst single-step ramp from `94.17` to `66.53 W/min`, at roughly `16×` the battery cycling (`240.69 Wh/day`).

---

## Conference Validation & Honest Findings

`python -m microgrid.cli validate --days 14 --ramp-limit 50 --budget-wh 150` evaluates all 10 policies under identical traces, shared hard throughput caps, day-block bootstrap 95% CIs (`n_boot = 2,000`), multi-seed permutation ablations, and robustness sweeps. Outputs reside in [`experiments/validation/`](experiments/validation/) and [`reports/validation/figures/`](reports/validation/figures/).

**14-day locked test (`50 W/min`, `150 Wh/d` hard cap):**

| Controller | Mean Exc ± SD (W) | Worst Ramp (W) | Mean TP (Wh) | Term \|ΔE\| (Wh) | Shifts | Budget Hits | P95 ms |
|------------|-------------------|----------------|--------------|------------------|--------|-------------|--------|
| `no_battery` | 2139.66 ± 2154.52 | 191.78 | 0.00 | 0.00 | 0 | 0 | 0.00 |
| `reactive_ramp` | 0.00 ± 0.00 | 50.00 | 38.81 | 5.63 | 0 | 0 | 0.01 |
| `fixed_reserve` | 0.00 ± 0.00 | 50.00 | 38.81 | 5.63 | 0 | 0 | 0.01 |
| `forecast_aware` | 0.37 ± 0.36 | 50.04 | 56.58 | 0.03 | 0 | 0 | 7.68 |
| `forecast_smoothing` | 787.38 ± 1034.49 | 150.14 | 142.02 | 32.52 | 0 | 10,119 | 0.05 |
| `adaptive_reserve` | 787.38 ± 1034.49 | 150.14 | 142.02 | 32.52 | 0 | 10,119 | 0.83 |
| `scenario_risk_ordered` | 0.00 ± 0.00 | 50.00 | 38.41 | 5.14 | 26 | 0 | 2.57 |
| **`scenario_risk_regime`** | **0.00 ± 0.00** | **50.00** | **38.31** | **4.95** | 36 | 0 | 2.89 |
| `scenario_risk_permuted` | 0.00 ± 0.00 | 50.00 | 38.40 | 5.14 | 25 | 0 | 1.95 |
| `scenario_risk_zero_error` | 0.00 ± 0.00 | 50.00 | 38.51 | 5.28 | 23 | 0 | 1.09 |

**Tight `50 Wh/d` budget (7 locked days, `50 W/min`):**

| Controller | Mean Exc (W/d) | Worst Ramp (W) | Mean TP (Wh/d) |
|------------|----------------|----------------|----------------|
| `reactive_ramp` | 51.14 | 70.88 | 20.07 |
| `forecast_smoothing` / `adaptive_reserve` | 933.33 | 183.44 | 48.32 |
| `scenario_risk_ordered` | 59.71 | 75.25 | 21.74 |
| `scenario_risk_regime` | 68.87 | 70.88 | 20.36 |
| `scenario_risk_permuted` | 33.66 | 61.87 | 20.04 |
| `scenario_risk_zero_error` | 43.03 | 70.88 | 19.94 |

**Summary of what survived evaluation (automated Go/Revise scorecard):**
- **PASS:** `0` physical power/energy violations across `140` episodes; `scenario_risk` shifts feasible decisions (`26` ordered / `36` regime steps); beats gate-off `forecast_smoothing` (`0.00` vs `787.38 W`); real-time latency (`median 1.16 ms`, `P95 2.57–2.89 ms`).
- **REVISE / FAIL / INCONCLUSIVE (reported candidly):** At `50 W/min, 150 Wh/d`, `reactive_ramp`, `ordered`, `regime`, `permuted`, and `zero_error` all hit the `0.00 W` lower bound. Under a tight `50 Wh/d` budget, `regime` conditioning reduced throughput (`20.36` vs `21.74 Wh`) and worst ramp (`70.88` vs `75.25 W`) relative to unconditional `ordered`, but heavier `ramp_volatile` tails (`P95 = 109.68 W` vs `79.56 W`) increased cumulative exceedance (`68.87` vs `59.71 W`), while `permuted` (`33.66 W`) and `zero_error` (`43.03 W`) beat `reactive_ramp` (`51.14 W`).
- **Synthetic `cloud_ramp` `1C` capacity sweep (`25 W/min`, `60 Wh` cap):** At `250 / 500 / 1000 Wh`, `scenario_risk_ordered` reduced worst ramp from `160.87 W` (`reactive_ramp`) to `89.65 W` (`−44%`) and `scenario_risk_regime` to `110.60 W` (`−31%`) while consuming less battery throughput (`55.82` / `56.81 Wh` vs `60.00 Wh`).

<table>
  <tr>
    <td width="50%"><img src="reports/validation/figures/val_fig04_mechanism_view.png" alt="Mechanism curve" width="100%" /><br /><sub><b>Val Fig. 4.</b> Candidate action score &amp; exact CVaR curve.</sub></td>
    <td width="50%"><img src="reports/validation/figures/val_fig05_budget_tradeoff.png" alt="Budget frontier" width="100%" /><br /><sub><b>Val Fig. 5.</b> Matched-budget trade-off frontier.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="reports/validation/figures/val_fig06_ablation_ci.png" alt="Bootstrap CIs" width="100%" /><br /><sub><b>Val Fig. 6.</b> Paired day-block bootstrap 95% CIs.</sub></td>
    <td width="50%"><img src="reports/validation/figures/val_fig07_robustness.png" alt="Robustness sweeps" width="100%" /><br /><sub><b>Val Fig. 7.</b> <code>1C</code> capacity and ramp-limit sweeps.</sub></td>
  </tr>
</table>

---

## Fault Tolerance, Demand Response & Multi-Agent Parity

| Run / Detector | Checks On | Recall | FAR | Precision | Mean Recovery Steps |
|----------------|-----------|--------|-----|-----------|---------------------|
| `fault_fault_missing_pv_chkON` | `True` | 1.0000 | 0.0000 | 1.0000 | 0.0 |
| `fault_fault_missing_pv_chkOFF` | `False` | 0.0000 | 0.0000 | `None` | 0.0 |
| `fault_fault_bias_stuck_stale_chkON` | `True` | 0.7805 | 0.0000 | 1.0000 | 0.0 |
| `fault_fault_bias_stuck_stale_chkOFF` | `False` | 0.0000 | 0.0000 | `None` | 0.0 |
| `fault_genuine_cloud_vs_fault_chkON` | `True` | `None` | 0.0000 | `None` | `None` |
| `fault_genuine_cloud_vs_fault_chkOFF` | `False` | `None` | 0.0000 | `None` | `None` |
| `IsolationForest_ablation` | N/A | 0.0000 | 0.0528 | 0.0000 | 0.0 |

- **Demand response (`experiments/manifests/experiment_suite_summary.json`):** `flexible_pump_beneficial` (`pump_01`, illustrative `30 W / 60 Wh`) shifted `56.0 Wh` (`1/1` completed, `0` missed deadlines); `flexible_pump_no_benefit` shifted `0.0 Wh`.
- **Centralized vs coordinated agents (Day 0, 1,440 steps, `100 W/min`):** identical dispatch, `0.0 W` balance error, `190.3243 Wh` throughput, `39.3359 W` worst ramp; mean latency `0.3976 ms` (centralized) vs `0.8171 ms` (coordinated), p95 `0.5612 ms` vs `1.1104 ms`.

<details>
<summary><b>Ramp sensitivity sweep (Table 4, <code>R = 20..75 W/min</code>, 60 runs)</b></summary>

| R (W/min) | Controller | MeanExc (W) | MeanViol | MeanWorst (W) | MeanThroughput (Wh) | MeanConflicts |
|-----------|------------|-------------|----------|---------------|---------------------|---------------|
| 20 | `adaptive_reserve` | 0.00 | 0.00 | 20.00 | 221.85 | 0.00 |
| 20 | `fixed_reserve` | 0.00 | 0.00 | 20.00 | 76.10 | 0.00 |
| 20 | `forecast_aware` | 3.63 | 141.00 | 20.31 | 97.45 | 0.00 |
| 20 | `no_battery` | 2885.34 | 102.00 | 163.72 | 0.00 | 0.00 |
| 20 | `reactive_ramp` | 0.00 | 0.00 | 20.00 | 76.10 | 0.00 |
| 35 | `adaptive_reserve` | 0.00 | 0.00 | 35.00 | 215.40 | 0.00 |
| 35 | `fixed_reserve` | 0.00 | 0.00 | 35.00 | 36.03 | 0.00 |
| 35 | `forecast_aware` | 0.61 | 61.00 | 35.11 | 49.05 | 0.00 |
| 35 | `no_battery` | 1754.16 | 59.00 | 163.72 | 0.00 | 0.00 |
| 35 | `reactive_ramp` | 0.00 | 0.00 | 35.00 | 36.03 | 0.00 |
| 50 | `adaptive_reserve` | 0.00 | 0.00 | 45.50 | 213.67 | 0.00 |
| 50 | `fixed_reserve` | 0.00 | 0.00 | 50.00 | 21.09 | 0.00 |
| 50 | `forecast_aware` | 0.22 | 30.00 | 50.04 | 28.44 | 0.00 |
| 50 | `no_battery` | 1130.10 | 29.00 | 163.72 | 0.00 | 0.00 |
| 50 | `reactive_ramp` | 0.00 | 0.00 | 50.00 | 21.09 | 0.00 |
| 75 | `adaptive_reserve` | 0.00 | 0.00 | 53.83 | 212.79 | 0.00 |
| 75 | `fixed_reserve` | 0.00 | 0.00 | 74.22 | 10.51 | 0.00 |
| 75 | `forecast_aware` | 0.09 | 12.33 | 74.23 | 16.06 | 0.00 |
| 75 | `no_battery` | 650.58 | 10.67 | 163.72 | 0.00 | 0.00 |
| 75 | `reactive_ramp` | 0.00 | 0.00 | 74.22 | 10.51 | 0.00 |

</details>

<table>
  <tr>
    <td width="50%"><img src="reports/figures/fig10_fault_detection_recovery.png" alt="Fault detection" width="100%" /><br /><sub><b>Fig. 10.</b> Synthetic fault injection, detection &amp; recovery.</sub></td>
    <td width="50%"><img src="reports/figures/fig11_demand_response_comparison.png" alt="DR comparison" width="100%" /><br /><sub><b>Fig. 11.</b> Illustrative <code>pump_01</code> shifting vs no-benefit case.</sub></td>
  </tr>
</table>

---

## Reports, Tables & Technical Diagrams

Exported tables (`CSV`, `Markdown`, IEEE `LaTeX`) live in [`reports/final/tables/`](reports/final/tables/). Editable Word deliverables:
- [SolarSymphony_Academic_Report.docx](reports/final/SolarSymphony_Academic_Report.docx)
- [SolarSymphony_Conference_Validation_Addendum.docx](reports/final/SolarSymphony_Conference_Validation_Addendum.docx)
- [SolarSymphony_Hardware_Integration_Guide.docx](reports/final/SolarSymphony_Hardware_Integration_Guide.docx)
- [PATENT_AND_PUBLICATION_PACKAGE.md](reports/final/PATENT_AND_PUBLICATION_PACKAGE.md)

<table>
  <tr>
    <td width="34%"><img src="reports/figures/fig13_patent_system_block_diagram.png" alt="System block diagram" width="100%" /><br /><sub><b>Fig. 13.</b> System block diagram (<code>100–190</code>).</sub></td>
    <td width="33%"><img src="reports/figures/fig16_patent_adaptive_reserve_flowchart.png" alt="Adaptive reserve flowchart" width="100%" /><br /><sub><b>Fig. 16.</b> Adaptive-reserve flowchart (<code>S201–S208</code>).</sub></td>
    <td width="33%"><img src="reports/figures/fig19_esp32_hil_and_isolation_diagram.png" alt="ESP32 isolation diagram" width="100%" /><br /><sub><b>Fig. 19.</b> ESP32 HIL &amp; DC isolation boundary.</sub></td>
  </tr>
</table>

*These diagrams are technical documentation, not legal advice; formal prior-art and institutional IP review is required before any filing.*

---

## Quick Start (Windows PowerShell)

```powershell
git clone https://github.com/Aadersh2996/SolarSymphony---Smart-Microgrid-Console.git
cd SolarSymphony---Smart-Microgrid-Console

python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev,dl]"
npm --prefix frontend install
Copy-Item .env.example .env

# Download & prepare NIST NZERTF Y2 causally (one-time; raw CSVs stay outside Git)
.\.venv\Scripts\python.exe -m microgrid.cli data download --config configs/data.yaml
.\.venv\Scripts\python.exe -m microgrid.cli data download-weather --config configs/data.yaml
.\.venv\Scripts\python.exe -m microgrid.cli data prepare --config configs/data.yaml

# Train models, run comparisons, validation harness, and Word reports
.\.venv\Scripts\python.exe -m microgrid.cli train --config configs/forecast.yaml --device auto
.\.venv\Scripts\python.exe -m microgrid.cli compare --config configs/scenarios.yaml
.\.venv\Scripts\python.exe -m microgrid.cli validate --days 14 --ramp-limit 50 --budget-wh 150
.\.venv\Scripts\python.exe -m microgrid.cli report

# Start backend (Terminal 1) and frontend (Terminal 2)
.\.venv\Scripts\python.exe -m microgrid.cli serve --host 127.0.0.1 --port 8000
npm --prefix frontend run dev
```

Open `http://127.0.0.1:5173`. Click **Presenter** in the top bar for the 4-tab plain-English demo view, or open `#validation` for the Conference Lab. On macOS/Linux, replace `.\.venv\Scripts\python.exe` with `.venv/bin/python` and `Copy-Item` with `cp`.

Verification commands:
```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m ruff check src tests
.\.venv\Scripts\python.exe -m ruff format --check src tests
npm --prefix frontend run typecheck
npm --prefix frontend run build
```

---

## API & Optional ESP32 HIL

Localhost-only FastAPI server (`http://127.0.0.1:8000`, schema `v=1`; full spec in [docs/API.md](docs/API.md)):
`GET /health`, `/scenarios`, `/datasets`, `/models`, `/models/preview/{target}`, `/experiments`, `/figures/{filename}`, `/validation`, `/validation/figures/{filename}`, `/runs`, `/runs/{id}`, `/runs/{id}/series`, `/runs/{id}/metrics`, `POST /runs`, `/runs/{id}/stop`, `/pause`, `/resume`, `/scenario`, `/validation/run`, plus `GET /runs/{id}/events` (SSE) and `WS /runs/{id}/ws`.

Optional ESP32 USB-serial bridge (`src/microgrid/transport/serial_adapter.py`) defaults to disconnected (`SOLARSYMPHONY_ESP32_PORT=`), validates `v`/`run_id`/`step`/bounds, and falls back to `0.0 W` on error or timeout (`500 ms`). Never connect to AC utility mains; see [docs/HARDWARE_INTEGRATION.md](docs/HARDWARE_INTEGRATION.md).

---

## Repository Layout

```text
.zenodo.json            Zenodo software archive metadata
CITATION.cff            GitHub citation metadata (CFF 1.2.0)
configs/                YAML configs (data, forecast, plant, control, scenarios, run)
data/manifests/         Dataset checksums and inspection metadata (raw CSVs ignored)
docs/                   Architecture, API, data dictionary, safety, hardware, decisions, guide
experiments/
  manifests/            Suite summaries, daily CSVs, ramp sweep & ablations
  validation/           Conference validation summary, daily results, mechanism traces
firmware/esp32/         Uncompiled ESP-IDF C template (low-voltage HIL only)
frontend/               React 18, TypeScript, Vite, Tailwind, Three.js, Recharts console
reports/
  figures/              19 publication/patent figures
  validation/figures/   7 conference validation figures
  screenshots/          20 live dashboard captures
  final/                Word reports (academic, validation addendum, hardware guide) & tables
src/microgrid/          Python package (data, forecast, plant, control, agents, faults, scheduling, api, reporting)
tests/                  39 unit & integration tests + offline CSV fixture
```

---

## Limitations

- ESP32 firmware (`firmware/esp32/main/main.c`) is uncompiled and has not been validated on hardware.
- NIST NZERTF is a temperate U.S. residential house (2015–2016); local campus sub-metered data is needed before site-specific field claims.
- Seasonal shift from Feb–Sep training to Dec–Feb locked testing leaves load intervals slightly under-covered (`81.7%–83.4%` vs `90%`).
- Under mild `50 W/min, 150 Wh/d` winter traces, `reactive_ramp` ties `scenario_risk` at `0.00 W` exceedance; tighter budgets and steeper ramps expose the variance-vs-cycling trade-off documented in the addendum.

---

## Authors, Citation & Archiving

**Department of Electronics and Communication Engineering (B.Tech - ECE)**  
Vel Tech Rangarajan Dr. Sagunthala R&D Institute of Science and Technology

| # | Name | Role |
|---|------|------|
| 1 | Sarguru Marudanayagam Manickamoorthy | Author |
| 2 | Tarun K | Co-author |
| 3 | N U PHERARIVALAN | Co-author |
| 4 | Dr. T. Vaishnavi | Author (Faculty) |

Machine-readable archive and citation metadata live in [.zenodo.json](.zenodo.json) and [CITATION.cff](CITATION.cff).

```bibtex
@software{manickamoorthy_2026_solarsymphony,
  author    = {Manickamoorthy, Sarguru Marudanayagam and K, Tarun and PHERARIVALAN, N U and Vaishnavi, Dr. T.},
  title     = {SolarSymphony: Renewable Energy Forecasting \& Smart Grid Balancing},
  year      = {2026},
  version   = {1.0.0},
  license   = {MIT},
  publisher = {Zenodo},
  url       = {https://github.com/Aadersh2996/SolarSymphony---Smart-Microgrid-Console}
}
```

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
