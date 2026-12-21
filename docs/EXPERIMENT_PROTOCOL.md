# Experiment Protocol (`docs/EXPERIMENT_PROTOCOL.md`)

## 1. Chronological Split Policy (Leakage-Safe)
All time series are split chronologically with zero shuffling and zero boundary-crossing feature/target windows:
- **Training (`train`):** Model fitting, feature standardization/encoding (scalers fit on `train` only).
- **Calibration (`calibration`):** Estimation of split-conformal absolute residual quantiles (per horizon `h = 1..15`, nominal `90%`) and construction of the ordered forecast-error block library for `adaptive_reserve`.
- **Validation (`validation`):** Hyperparameter selection, model ladder choice, and `fixed_reserve` margin tuning.
- **Locked Test (`locked_test`):** Frozen final evaluation only. No hyperparameter or reserve tuning permitted on `locked_test`.

## 2. Identical-Trace Controller Comparison
Every controller policy receives the exact same:
- Historical/scenario trace (`pv_w`, `load_w`, timestamps, optional fault injections)
- Initial battery energy (`initial_soc = 0.50` -> `250.0 Wh` default)
- Plant parameters (`capacity_wh = 500`, `min_soc = 0.15`, `max_soc = 0.85`, `max_charge_w = 400`, `max_discharge_w = 400`, `eta_charge = 0.95`, `eta_discharge = 0.95`, `ramp_limit_w_per_min = 100`)
- Random seed and forecast stream (where applicable)

Policies compared:
1. `no_battery` — `B_requested = 0 W` every step (untreated grid exchange baseline).
2. `reactive_ramp` — immediate net demand ramp-limited dispatch.
3. `fixed_reserve` — ramp-limited dispatch preserving validation-tuned fixed discharge reserve and charge headroom margins.
4. `forecast_aware` — 15-step rolling horizon constrained optimization using point/interval forecasts.
5. `adaptive_reserve` — rolling horizon dispatch using calibration ordered forecast-error blocks replayed with the ramp limiter to estimate directional discharge reserve & charge headroom (configured percentile, e.g., 90th).

## 3. Required Ablations
1. Point forecast vs uncertainty-aware intervals.
2. Fixed reserve vs adaptive reserve.
3. Ordered calibration error blocks vs IID randomly sampled residuals (tests temporal autocorrelation).
4. Adaptive-reserve optional-smoothing reserve check enabled vs disabled.
5. With vs without predictive flexible-load scheduling (including a no-benefit window scenario).
6. With vs without fault-aware validation/fallback (including genuine cloud ramp vs sensor fault).
7. Centralized controller vs typed multi-agent coordinator (decision parity, latency, unavailable-agent fallback).

## 4. Metrics Reported
- **Forecast:** MAE (W), RMSE (W), PICP (empirical 90% coverage), MPIW (mean interval width, W), Pinball Loss (where quantile models run), broken down by target (`pv_w`, `load_w`, optional `net_demand_w`) and horizon (`1`, `5`, `15` min plus mean `1..15`).
- **Energy/Control:** Unmet demand (Wh), critical-load interruption count/Wh, grid import/export energy (Wh), cumulative ramp exceedance (W), ramp violation count, worst single-step ramp (W/min), curtailment (Wh), battery throughput (`sum |B_applied| * dt_h`, Wh), terminal battery energy `E_T` and delta `E_T - E_0` (Wh) (to guard against terminal-depletion gaming), requested-vs-applied delta (MAE/max W), constraint violations, reserve conflicts, mean/p95 decision latency (ms).
- **Demand Response:** Shifted energy (Wh), task completion rate, deadline misses, task delay (min), unserved flexible energy (Wh), critical interruptions.
- **Fault Tolerance:** True detection rate/recall, false-alarm rate (explicitly tested on genuine cloud PV ramp), mean time to detection (steps), recovery time (steps), fallback step fraction, energy impact.
- **Statistical Reporting:** Paired daily differences across all evaluated held-out days, reporting mean, SD, median, IQR, bootstrap/t 95% CI when `n_days >= 5`, and explicit reporting of adverse or inconclusive cases.

## 5. Tariff Policy
No electricity tariff is invented. Financial cost metrics are emitted only if `tariff.enabled: true` is explicitly configured with documented source rates.

## 6. Reproducibility Checklist
Every run saves atomically (temp dir -> rename) to `reports/runs/<run_id>/`:
- `manifest.json` (run ID, mode, seed, UTC timestamps, data manifest + SHA-256 checksum, split, git revision, runtime/package versions, GPU/CPU device, resolved YAML config, controller, model version/hash, CLI command)
- `steps.csv` (and optional `steps.parquet`)
- `metrics.json`
- `events.json` (faults, task schedules, agent rejections)
- Logged inside `experiments/runs.db` SQLite index.
