# AGENTS.md — SolarSymphony Engineering Conventions

## Product & Academic Identity
- **Product name:** SolarSymphony
- **Official academic title:** Renewable Energy Forecasting & Smart Grid Balancing
- **Subtitle:** Uncertainty-Aware Forecasting, Predictive Energy Management, and Coordinated Control for a Building-Scale Solar Microgrid

## Binding Mathematical Convention (DO NOT CHANGE)
- Power: watts (`W`). Energy: watt-hours (`Wh`). Step length: `step_seconds` (`60` default), `dt_h = step_seconds / 3600`.
- `pv_w >= 0`, `load_w >= 0` after validation.
- Net demand: `N_t = load_w_t - pv_w_t`.
- Battery power `B_t`: **positive = discharging into the system**, **negative = charging from the system**.
- Grid power: `G_t = N_t - B_t` (**positive = grid import**, **negative = grid export**).
- Energy update:
  `E_{t+1} = E_t - max(B_t, 0) * dt_h / eta_discharge + max(-B_t, 0) * dt_h * eta_charge`
- Note: `eta_charge = 0.95` and `eta_discharge = 0.95` are **directional** efficiencies (round-trip = `0.9025`, NOT `0.95`).
- Keep `requested_b_w` separate from `applied_b_w`. The plant independently enforces physical constraints.
- Hand-check: `200 W` discharge for `1 min` at `eta_discharge = 0.95` decreases `E` by `200 * (1/60) / 0.95 ≈ 3.5088 Wh`. With `N = 600 W`, `G = 400 W`.

## Architectural Boundaries
- `plant` is independent from `control`, `forecast`, `agents`, and `api`.
- `control` is independent from `dashboard` and `transport`.
- `forecast` uses only information available at issue time `t`. No future leakage. No shuffling time series.
- Clearly separate operating modes: `replay` (historical trace), `scenario` (synthetic/modified with seed), `hil` (ESP32 serial, simulated plant), `physical` (real sensor telemetry, disconnected by default).
- Never label simulator-only operation as a validated physical digital twin.
- Never silently replace missing data with zero. Never fabricate metrics, accuracy values, hardware results, or citations.
- Never commit raw datasets, model weights, secrets, or large generated artefacts.

## Security & Hardware Safety
- API binds to `127.0.0.1` by default.
- Hardware control stays disconnected/disabled by default. Never actuate physical loads or touch utility mains.
- Validate all external data and inter-agent/serial messages (`v`, `run_id`, `step`, finite values, range bounds).

## Verification Commands
```powershell
python -m pytest -q
python -m ruff check src tests
python -m ruff format --check src tests
```
CLI entry points:
```powershell
python -m microgrid.cli --help
```
