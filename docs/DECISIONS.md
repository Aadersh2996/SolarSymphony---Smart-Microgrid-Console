# Engineering Decisions

Short record of key design choices for SolarSymphony.

| ID | Topic | Decision | Why |
|----|-------|----------|-----|
| D-001 | Battery sign convention | `N = load - pv`; `B > 0` discharge, `B < 0` charge; `G = N - B` (`G > 0` import) | Kept identical across simulator, API, UI, firmware template, and report |
| D-002 | Efficiency convention | `eta_charge = 0.95`, `eta_discharge = 0.95` directional (`0.9025` round-trip) | Matches the discrete energy update equation without conflating one-way and round-trip loss |
| D-003 | Default grid ramp limit | `100 W/min`, configurable | Treated as a simulation assumption and swept across `20–150 W/min` |
| D-004 | Primary dataset | NIST NZERTF Year 2 (`2015-data-files`, 1-min, Feb 2015–Jan 2016) | Fewer outages than Year 1, matched PV + load + pyranometer channels, public domain |
| D-005 | Python environment | `.venv` with `--system-site-packages` | Reuses preinstalled PyTorch CUDA wheel without re-downloading ~2.5 GB |
| D-006 | Tree baseline | `scikit-learn` `HistGradientBoostingRegressor` (squared & quantile) | Fast CPU baseline with native quantile loss and no extra heavy dependencies |
| D-007 | Neural baseline | Compact 2-layer PyTorch GRU on RTX 5060 (`cuda:0`) | Compared directly against simpler baselines; selection uses validation RMSE only |
| D-008 | Forecast horizon | 1-min steps, predicting `t+1..t+15` (reporting 1, 5, and 15 min) | Keeps sampling interval distinct from forecast horizon |
| D-009 | Local storage | SQLite (`experiments/runs.db`) + CSV/Parquet/JSON under `reports/runs/` | Zero external database setup; easy to inspect and reproduce |
| D-010 | Frontend stack | Vite, React 18, TypeScript, Tailwind, Three.js (`@react-three/fiber`), Recharts | Responsive local SPA with interactive 3D view and 2D fallback |
| D-011 | Operating mode labels | `REPLAY`, `SCENARIO`, `HIL`, `PHYSICAL` | Avoids presenting simulator output as physical hardware telemetry |
| D-012 | Multi-agent layout | In-process typed modules (`ForecastAgent`, `BatteryAgent`, `LoadAgent`, `Coordinator`) | Keeps coordination testable without unnecessary broker overhead |
| D-013 | Hardware safety | ESP32 serial adapter offline by default; C firmware is template only | No board connected; avoids unsafe load actuation claims |
| D-014 | Tariff / cost | Disabled by default (`tariff.enabled: false`) | Avoids hard-coding assumed electricity rates |
| D-015 | Citations | Only DOIs and official portals checked against primary sources | Keeps the academic report references clean and traceable |
