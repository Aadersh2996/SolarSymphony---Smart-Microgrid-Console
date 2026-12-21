# Safety, Security & Operating Boundaries (`docs/SAFETY.md`)

## Electrical / Hardware Safety
- Physical experimentation is **optional** and **strictly outside automated software execution**.
- The ESP32 serial adapter in `src/microgrid/transport/serial_adapter.py` and template firmware in `firmware/esp32/` remain **disconnected/disabled by default**.
- Any future physical demonstrator **must**:
  1. Be **low-voltage DC**, **fused**, **current-limited**, and **galvanically isolated from utility mains** and building circuits.
  2. Use appropriately rated voltage/current sensors, protected battery (with BMS), charge controller, and supervisor-reviewed wiring schematics.
  3. Complete Python-vs-ESP32 fixed-trace tolerance checks before connecting sensors or electronic loads.
- Never deploy unvalidated ML/RL policies to physical hardware.

## Software Security & Privacy
- Development API binds to `127.0.0.1:8000` (localhost only).
- Raw datasets and web requests are validated strictly (finite checks, physical range bounds, path-traversal protection on `/figures/{filename}`, `extra="forbid"` on control messages).
- No secrets, API keys, or cloud services are required or stored in Git.
- Git commits exclude raw downloads, model binaries, SQLite databases, and generated large run artefacts.
- All runs refuse silent overwriting unless explicitly passed `--overwrite` via CLI.

## Scientific & Honesty Boundaries
- Simulator-only results are **never** described as validated physical digital-twin measurements.
- Synthetic scenarios and illustrative tasks (`pump_01`) are explicitly labelled synthetic/illustrative.
- External validity caveat: NIST NZERTF (Gaithersburg, MD, USA) differs in climate, building type, and load profile from an Indian campus microgrid.
