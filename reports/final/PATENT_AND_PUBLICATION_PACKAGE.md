# SolarSymphony — Conference Publication & Patent Technical Evidence Package

> **Important Honesty & Legal Notice:** All numerical values, figures, and tables in this package are generated **exclusively** from real public-domain NIST NZERTF Year 2 data (`sha256=e81f337c8f35c84e`), real NASA POWER 2024 gridded context data, actual RTX 5060 PyTorch GRU / Ridge / HGB training runs, and deterministic simulation logs saved in `reports/runs/` and `experiments/manifests/`. Nothing is mocked or fabricated. **This document is NOT legal advice**; patentability and conference acceptance remain uncertain and require formal prior-art search, novelty evaluation, and patent-attorney review.

## 1. Publication Figures (`reports/figures/`, 300 DPI PNG)

| Figure | File | Type / Provenance | Paper / Patent Role |
|--------|------|-------------------|---------------------|
| Fig. 1 | `fig01_system_architecture.png` | Architecture schematic (implemented code) | System overview (Paper Sec. III) |
| Fig. 2 | `fig02_data_audit_monthly.png` | **Real historical data** (NIST NZERTF Y2, 525,597 rows) | Dataset characterization & outage audit |
| Fig. 3 | `fig03_forecast_pv_90ci.png` | **Real locked-test predictions** (GRU, RTX 5060) | PV accuracy & 90% split-conformal bands |
| Fig. 4 | `fig04_forecast_load_90ci.png` | **Real locked-test predictions** (GRU, RTX 5060) | Whole-building load + winter peak tracking |
| Fig. 5 | `fig05_gru_training_curves.png` | **Real training logs** (`gru_*_training.jsonl`) | Convergence, early stopping & seasonal shift |
| Fig. 6 | `fig06_battery_energy_reserves.png` | **Simulated plant** on real locked-test Day 0 | Battery SOC vs hard limits & reserve bounds |
| Fig. 7 | `fig07_requested_vs_applied_battery.png` | **Simulated plant** on real locked-test Day 0 | Independent plant constraint enforcement |
| Fig. 8 | `fig08_controller_cloud_comparison.png` | **Synthetic scenario** (`cloud_ramp`, seed=100) | Identical-trace multi-controller event overlay |
| Fig. 9 | `fig09_daily_paired_and_tradeoff.png` | **Simulated replay** (14 locked-test days) | Paired boxplots & ramp-vs-throughput trade-off |
| Fig. 10 | `fig10_fault_detection_recovery.png` | **Synthetic fault injection** (hidden truth) | Fault detection, degraded mode & recovery |
| Fig. 11 | `fig11_demand_response_comparison.png` | **Synthetic illustrative DR** (`pump_01`) | Flexible load shifting + no-benefit control |
| Fig. 12 | `fig12_horizon_error_and_calibration.png` | **Real locked-test metrics** (~75k issue times) | RMSE & PICP vs horizon (1, 5, 15 min) |
| **Fig. 13** | **`fig13_patent_system_block_diagram.png`** | **Monochrome Patent Draft Drawing (`100–190`)** | **Draft FIG. 1 for patent specification** |
| Fig. 14 | `fig14_imputation_and_meter_crosscheck.png` | **Real NIST audit** (`n=515,771` cross-check) | Data integrity & why zero-fill is invalid |
| Fig. 15 | `fig15_ramp_sensitivity_sweep.png` | **Real sensitivity sweep** (`R = 20..150 W/min`, 90 runs) | Assumption sensitivity & worst-ramp trade-off |
| **Fig. 16** | **`fig16_patent_adaptive_reserve_flowchart.png`** | **Monochrome Patent Draft Flowchart (`S201–S208`)** | **Draft FIG. 2 method flowchart for patent** |
| Fig. 17 | `fig17_india_nasa_power_context.png` | **Real NIST pyranometer vs NASA POWER 2024 Bengaluru** | External-validity / Indian-campus motivation |
| Fig. 18 | `fig18_demand_spike_and_outage_overlay.png` | **Synthetic stress scenarios** (spike & 90-min outage) | Extreme-event resilience & SOC floor clamping |

## 2. Ready-to-Paste Publication Tables (`reports/final/tables/`)
Each table is exported in **CSV**, **Markdown (`.md`)**, and **IEEE-ready LaTeX (`.tex`)**:
- `table1_forecast_ladder_test.{csv,md,tex}` — Persistence, Ridge, HGB, GRU across `pv_w`, `load_w`, `net_demand_w` (`h+1`, `h+5`, `h+15`, PICP 90%, MPIW)
- `table2_controller_14day_locked_test.{csv,md,tex}` — 14-day paired locked-test summary (mean ± SD, throughput, terminal ΔE, latency)
- `table3_fault_tolerance_matrix.{csv,md,tex}` — Fault-injection recall, FAR, precision, recovery time, genuine cloud-drop control, Isolation Forest ablation
- `table4_ramp_sensitivity_sweep.{csv,md,tex}` — 90-run sensitivity sweep across `R = 20, 35, 50, 75, 100, 150 W/min`

## 3. Patent Draft Technical Embodiment Mapping (Reference Numerals)
- **System Boundary `100`** (`fig13`): One-building solar-first microgrid software control system.
- **`110` Ingestion / `112`**: Synchronized 1-minute UTC streams (historical replay, synthetic scenario, or future sensor input).
- **`120` Fault & Quality Gate / `122`**: Deterministic validation (schema, monotonic timestamp freshness, physical range, stuck-sensor non-zero detector, asymmetric upward-spike MAD rule preserving genuine downward cloud drops, battery physics residual consistency) with configurable consecutive-valid hysteresis recovery (`n=5`).
- **`130` Multi-Horizon Forecasting / `132`**: Causal lag/rolling/cyclical/weather feature pipeline predicting `t+1..t+15` with split-conformal calibration bounds (`lower <= point <= upper`) and physical PV clipping.
- **`140` Ordered Error-Block Reserve Library / `142`**: Timestamp-aligned calibration forecast-error blocks `(600 × 15)` replayed through the ramp limiter to derive directional discharge reserve `R_dis(p)` and charge headroom `R_ch(p)`.
- **`150` Deficit & Flexible-Load Scheduler / `152`**: Window-feasible deadline-aware task deferral using point and adverse-interval net-demand trajectories.
- **`160` Typed-Contract Coordinator / `162`**: Enforces `v`, `run_id`, `step`, timestamp freshness, and timeout fallbacks across in-process agents.
- **`170` Independent Plant Constraint Enforcer / `172`, `174`**: Decoupled physical bounds enforcer returning `B_applied` separately from `B_requested` with explicit unavoidable ramp-violation flagging.
- **`180` Audit & Operator Interface**: Localhost FastAPI + SQLite + SHA-256 manifests + WebGL/2D console.
- **`190` Optional Isolated HIL Adapter**: Disconnected-by-default newline-JSON serial bridge (**not physically validated**).

## 4. Honest Limitations & Prior-Art Caveats to Disclose in Submission
1. **No physical hardware validation:** ESP32 firmware template is uncompiled/untested on physical boards; all control metrics are simulated.
2. **Geographic / climate mismatch:** NIST NZERTF is a single temperate U.S. residential house (2015–2016); local Indian campus sub-metered validation is required before field claims.
3. **Seasonal split shift:** `train` spans Feb–Sep while `locked_test` spans winter (Dec–Feb), producing elevated Load error and slight conformal under-coverage (~81–84% vs 90% nominal).
4. **Adaptive-reserve cycling trade-off:** At `smoothing_strength=0.65`, worst single-step ramp improves by 19.7–30.9% (`R=75–150 W/min`), but daily battery throughput jumps from `6–21 Wh/d` to `214–249 Wh/d` — a classic smoothness-vs-wear trade-off that must be tuned per battery cost.
5. **Prior art:** Forecasting, conformal prediction, MPC, anomaly rules, and multi-agent coordination are established individually (see IEEE References `[1]–[15]`). Any patent claim must focus narrowly on verified, novel technical mechanisms discovered via formal prior-art search (not assumed novel).
6. **Inconclusive ablations retained:** On mild winter days (`R=25–100 W/min`), `ordered` vs `iid` error blocks and `reserve_check` ON/OFF yielded identical battery trajectories because SOC never approached reserve limits (`reserve_conflicts=0`).
