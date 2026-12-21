# ESP32 & Low-Voltage Hardware Integration Specification (`docs/HARDWARE_INTEGRATION.md`)

**Status:** Software serial adapter implemented & unit-tested · ESP-IDF C firmware supplied as template only (**uncompiled**) · Physical low-voltage demonstrator **NOT built or physically validated**.  
**Editable Word Deliverable:** [SolarSymphony_Hardware_Integration_Guide.docx](../reports/final/SolarSymphony_Hardware_Integration_Guide.docx)

---

## 1. Safety & Isolation Boundary (Mandatory)
- **Utility Mains Prohibition:** This demonstrator must **never** connect to AC utility mains (e.g., 230 V / 120 V), building distribution panels, or grid-tied inverters. Simulated grid exchange (`G_t`) exists **solely in software**.
- **Low-Voltage DC Only:** Any future bench rig must operate as a **low-voltage DC, fused, current-limited, galvanically isolated** demonstrator with a **protected battery (BMS / protection PCB)** and a compatible charge controller.
- **No Automated Load Actuation:** The software repository ships with `SOLARSYMPHONY_ESP32_PORT=` empty (disconnected by default). Do not energize relays, switch physical loads, or perform electrical work without supervisor-reviewed schematics, component ratings, fuse sizing, and a signed pre-energization checklist.
- **Digital-Twin Qualification:** Connecting an ESP32 to the Python simulator via USB serial constitutes **Hardware-in-the-Loop (`hil`)**, NOT a validated physical digital twin.

## 2. Three Integration Modes
| Mode | Data Source | Controller Host | Actuation | Current Status |
|------|-------------|-----------------|-----------|----------------|
| **`hil`** | Simulated Python plant (`steps.csv` / NIST replay / synthetic) | ESP32 (`firmware/esp32/main/main.c`) over USB UART | None (commands applied to simulated plant) | Protocol implemented; **not tested on real ESP32** |
| **`physical` (read-only telemetry)** | Isolated low-voltage PV/battery sensors (e.g., DC voltage/current sensor) | Laptop / dashboard (display only) | None (read-only) | **Planned / not yet connected** |
| **Closed-loop physical DC rig** | Physical sensors + protected DC loads | Independently protected controller | Low-voltage DC load switch (supervisor-approved) | **Out of scope for v1** |

## 3. Existing Code & Firmware Artifacts
- **Host Serial Adapter:** [src/microgrid/transport/serial_adapter.py](../src/microgrid/transport/serial_adapter.py) (`ESP32SerialAdapter`)
  - Lazy-imports `pyserial` (optional extra: `pip install -e ".[serial]"`).
  - Enforces strict Pydantic v2 `SerialControlResponse` (`extra="forbid"`, finite values, range bound `±max_abs_power_w`).
  - Rejects malformed JSON, schema errors, wrong `v`, mismatched `run_id`, stale `step`, and timeouts → applies conservative **`0.0 W` zero-battery fallback** and logs the fault event.
- **ESP32 Firmware Template:** [firmware/esp32/main/main.c](../firmware/esp32/main/main.c) (ESP-IDF C + `cJSON`, FreeRTOS)
  - Uses the **exact binding sign convention** (`N = load - pv`, `B > 0` discharge, `B < 0` charge, `G = N - B`, `η_charge = η_discharge = 0.95`, `500 Wh`, SOC `15%–85%`, `±400 W`, `dt_h = 1/60 h`).
  - Implements deterministic reactive ramp-limited control matching `decide_reactive_ramp()`.
  - Note: Uses 32-bit `float` (`float32`), while Python uses 64-bit `float` (`float64`); expected numerical parity tolerance on identical inputs is `|B_esp32 - B_python| <= 0.05 W`.
- **Protocol Unit Tests:** `test_serial_adapter_protocol_validation` in [tests/integration/test_api_and_e2e.py](../tests/integration/test_api_and_e2e.py) (verifies valid line, stale step, malformed JSON, out-of-range power, and unknown extra field rejection).

## 4. USB-Serial Wire Protocol (`115200 baud, 8N1`, Newline-Delimited JSON)
One JSON object per line terminated with `\n` (`buf[512]` receive buffer in `main.c`).

**Host → ESP32 (`src/microgrid/transport/serial_adapter.py`):**
```json
{"v":1,"run_id":"hil_01","step":42,"time_utc":"2026-12-21T10:00:00+00:00","pv_w":100.0,"load_w":300.0,"battery_wh":250.0,"previous_grid_w":150.0,"ramp_limit_w":100.0,"units":"W,Wh"}
```

**ESP32 → Host (`SerialControlResponse`):**
```json
{"v":1,"run_id":"hil_01","step":42,"battery_w":50.000,"reason":"ramp_limit","status":"ok"}
```

| Failure Condition | Host Action (`ESP32SerialAdapter`) | Logged Reason / Status |
|---|---|---|
| Port unconfigured / disconnected | `requested_b_w = 0.0 W` | `serial_disconnected_fallback` / `timeout` |
| Read timeout (`> 500 ms` default) | `requested_b_w = 0.0 W` | `serial_timeout_fallback` / `timeout` |
| Malformed JSON | `requested_b_w = 0.0 W` | `serial_malformed_json_fallback` / `error` |
| Schema violation / extra field | `requested_b_w = 0.0 W` | `serial_schema_rejected_fallback` / `error` |
| Version mismatch (`v != 1`) | `requested_b_w = 0.0 W` | `serial_version_mismatch_<v>` / `error` |
| Wrong `run_id` | `requested_b_w = 0.0 W` | `serial_run_id_mismatch` / `error` |
| Stale/wrong `step` | `requested_b_w = 0.0 W` | `serial_stale_step_<step>` / `error` |
| `\|battery_w\| > max_abs_power_w` or non-finite | `requested_b_w = 0.0 W` | `serial_out_of_range_battery_w` / `error` |

## 5. Build, Flash & HIL Verification Procedure (When Board Available)
1. Install optional Python serial extra:
   ```powershell
   .\.venv\Scripts\python.exe -m pip install pyserial
   ```
2. Build & flash ESP32 with ESP-IDF (replace `COM3` with actual port in Device Manager):
   ```powershell
   cd firmware\esp32
   idf.py set-target esp32
   idf.py build
   idf.py -p COM3 flash monitor
   ```
3. Close `idf.py monitor` so the COM port is free, then verify Python-vs-ESP32 command parity across a fixed trace (checks `|B_esp32 - B_python| <= 0.05 W`, reason match, timeout fallback on unplug, and stale-step rejection).
4. Configure `.env` locally (never commit `.env`):
   ```env
   SOLARSYMPHONY_ESP32_PORT=COM3
   SOLARSYMPHONY_ESP32_BAUD=115200
   SOLARSYMPHONY_ESP32_TIMEOUT_MS=500
   ```
5. Confirm `GET /health` reports `esp32.pyserial_installed: true` and verify hardware status remains visually separated from simulated plant data on the **System / Hardware** dashboard tab.

## 6. Indicative Hardware Architecture Categories (No Unverified Ratings/Prices)
Exact ratings, fuse values, conductor gauges, and schematic approval **must** be specified in a supervisor-signed electrical bench plan:
- Microcontroller: ESP32 development board with USB-UART interface
- Low-voltage solar source: small isolated DC PV panel (or current-limited bench DC supply for repeatable indoor testing)
- Charge management: charge controller compatible with panel Voc/Isc and battery chemistry
- Energy storage: protected low-voltage DC battery pack with integrated BMS (over-voltage, under-voltage, over-current, thermal cutoff)
- Sensing (for future `physical` read-only mode): appropriately rated DC voltage/current sensor modules on isolated low-voltage bus (e.g., I2C shunt sensor matching chosen bus voltage/current range)
- Protection & switching: appropriately rated inline DC fuse(s), physical disconnect switch, polarity protection, and optional low-voltage DC load switch (no mains relays)
- Local readout (optional): small I2C OLED displaying measured panel power and battery voltage (note: accurate SOC % requires a coulomb-counting monitor or validated estimator, not raw open-circuit voltage alone)

See [SolarSymphony_Hardware_Integration_Guide.docx](../reports/final/SolarSymphony_Hardware_Integration_Guide.docx) for the full formatted document, isolation architecture diagram, test matrix, and editable supervisor sign-off sheet.
