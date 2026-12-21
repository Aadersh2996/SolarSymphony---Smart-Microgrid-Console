# Local REST & Streaming API (`docs/API.md`)

**Default Bind:** `http://127.0.0.1:8000` (localhost only; do not expose publicly without authorization) · **Schema Version:** `v=1`

## Endpoints
| Method | Path | Purpose | Error Codes |
|--------|------|---------|-------------|
| `GET` | `/health` | Service health, active runs, CUDA status, ESP32 status, runtime versions | — |
| `GET` | `/scenarios` | List available seeded synthetic scenarios | — |
| `GET` | `/datasets` | Local dataset manifests & `audit_report.json` | — |
| `GET` | `/models` | `models/registry.json` & GRU training JSONL curves | — |
| `GET` | `/models/preview/{target}?limit=360` | Locked-test actual vs predicted (h+1, h+5, h+15) with 90% CI | 404, 422 |
| `GET` | `/experiments` | Experiment suite summary, daily CSV rows, generated figures list | — |
| `GET` | `/figures/{filename}` | Serve generated PNG figure (path-traversal protected) | 404, 422 |
| `GET` | `/runs?limit=60` | List simulation/replay runs from SQLite metadata index | — |
| `POST` | `/runs` | Create & launch run asynchronously (`RunCreateRequest`) | 409 (exists/concurrency), 422 |
| `GET` | `/runs/{id}` | Run status, progress, pause flag, latest step, manifest | 404 |
| `GET` | `/runs/{id}/series?offset=0&limit=1440` | Per-step CSV telemetry rows | 404 |
| `GET` | `/runs/{id}/metrics` | Computed metrics JSON & fault/scheduler/agent events | 404, 409 (in progress) |
| `POST` | `/runs/{id}/stop` | Stop active run gracefully after current step | 404, 409 |
| `POST` | `/runs/{id}/pause` / `/resume` | Pause or resume active run | 404, 409 |
| `POST` | `/runs/{id}/scenario` | Safe runtime action (`{"action":"pause"\|"resume"\|"stop"}`) | 404, 409, 422 |
| `GET` | `/runs/{id}/events` | Server-Sent Events (SSE) live step stream | — |
| `WS` | `/runs/{id}/ws` | WebSocket live step stream | — |

## Core Contracts (`src/microgrid/contracts.py`)
All control messages set `extra="forbid"`, require finite numbers, non-negative `pv_w`/`load_w`/`battery_wh`, UTC ISO 8601 timestamps, and `lower_w[i] <= point_w[i] <= upper_w[i]`.

```json
// ObservationMessage
{"v":1,"run_id":"demo","step":42,"time_utc":"2025-06-01T10:00:00Z","pv_w":420.0,"load_w":610.0,"battery_wh":240.0,"previous_grid_w":190.0,"quality":"valid"}

// ControlRequestMessage
{"v":1,"run_id":"demo","step":42,"requested_b_w":120.0,"reason":"ramp_limit","status":"ok","units":"W"}
```
