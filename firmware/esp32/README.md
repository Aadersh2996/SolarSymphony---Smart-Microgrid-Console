# ESP32 Optional HIL Firmware (Template Only)

**Status:** Source template only — **not compiled or physically validated** because no ESP32 board or low-voltage demonstrator was attached in this environment.

## Safety Boundary
- Strictly for a **low-voltage, fused, isolated DC demonstrator**.
- **Never** connect to utility mains or building electrical circuits.
- Hardware control remains **disabled/disconnected by default**.
- This firmware computes a reference reactive ramp-limited dispatch command using the exact same binding sign convention as `src/microgrid/plant/simulator.py` and `src/microgrid/control/__init__.py`.

## Protocol (newline-delimited JSON, 115200 baud)
Host → ESP32:
```json
{"v":1,"run_id":"hil_01","step":42,"pv_w":100,"load_w":300,"battery_wh":250,"previous_grid_w":150,"ramp_limit_w":100}
```
ESP32 → Host:
```json
{"v":1,"run_id":"hil_01","step":42,"battery_w":50.000,"reason":"ramp_limit","status":"ok"}
```

## Flashing (when hardware & ESP-IDF are installed)
```powershell
cd firmware/esp32
idf.py set-target esp32
idf.py build
idf.py -p COM3 flash monitor
```
Verify command agreement with Python reference on a fixed trace before any physical sensor or load experiment.
