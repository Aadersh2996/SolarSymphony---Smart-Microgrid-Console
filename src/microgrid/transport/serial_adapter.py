"""Newline-delimited JSON USB serial adapter for optional ESP32 HIL experiments.

Safety & isolation rules (Handbook Ch. 11/20, Prompt §16):
  - Disconnected / offline by default. Never actuates physical loads automatically.
  - Lazy-imports `pyserial` so core software runs cleanly when `pyserial` is not installed.
  - Rejects malformed, wrong-version, wrong-run, wrong-step, stale, non-finite, or out-of-range
    responses. Applies conservative zero-battery fallback on timeout.
"""

from __future__ import annotations

import contextlib
import json
import math
import time
from datetime import datetime, timezone
from typing import Any

from pydantic import ValidationError

from microgrid.contracts import ControlRequestMessage, SerialControlResponse


class ESP32SerialAdapter:
    """Host-side serial protocol handler for optional ESP32 HIL control."""

    def __init__(
        self,
        port: str | None = None,
        baudrate: int = 115200,
        timeout_ms: int = 500,
        max_abs_power_w: float = 400.0,
    ) -> None:
        self.port = port
        self.baudrate = baudrate
        self.timeout_ms = timeout_ms
        self.max_abs_power_w = max_abs_power_w
        self._conn: Any = None
        self.connected: bool = False
        self.last_error: str | None = None
        self.events: list[dict[str, Any]] = []

    @staticmethod
    def pyserial_available() -> bool:
        try:
            import serial  # noqa: F401

            return True
        except ImportError:
            return False

    def status(self) -> dict[str, Any]:
        return {
            "connected": self.connected,
            "port": self.port,
            "baudrate": self.baudrate,
            "timeout_ms": self.timeout_ms,
            "pyserial_installed": self.pyserial_available(),
            "hardware_validation_status": "not_physically_validated",
            "safety_note": (
                "Offline/disconnected by default. Low-voltage isolated demonstrator only; "
                "no connection to utility mains or automated load actuation."
            ),
            "last_error": self.last_error,
        }

    def connect(self) -> bool:
        if not self.port:
            self.last_error = "No serial port configured."
            return False
        try:
            import serial

            self._conn = serial.Serial(
                port=self.port,
                baudrate=self.baudrate,
                timeout=self.timeout_ms / 1000.0,
            )
            self.connected = True
            self.last_error = None
            return True
        except Exception as exc:
            self.connected = False
            self.last_error = f"{type(exc).__name__}: {exc}"
            return False

    def disconnect(self) -> None:
        if self._conn is not None:
            with contextlib.suppress(Exception):
                self._conn.close()
        self._conn = None
        self.connected = False

    def parse_and_validate_line(
        self,
        raw_line: str,
        *,
        expected_run_id: str,
        expected_step: int,
        expected_version: int = 1,
    ) -> ControlRequestMessage:
        """Validate a single newline-delimited JSON line against strict HIL contract."""
        try:
            payload = json.loads(raw_line.strip())
        except json.JSONDecodeError as exc:
            self.events.append(
                {"step": expected_step, "event": "malformed_json", "detail": str(exc)}
            )
            return ControlRequestMessage(
                v=expected_version,
                run_id=expected_run_id,
                step=expected_step,
                requested_b_w=0.0,
                reason="serial_malformed_json_fallback",
                status="error",
            )

        try:
            resp = SerialControlResponse.model_validate(payload)
        except ValidationError as exc:
            self.events.append(
                {"step": expected_step, "event": "schema_rejected", "detail": str(exc)}
            )
            return ControlRequestMessage(
                v=expected_version,
                run_id=expected_run_id,
                step=expected_step,
                requested_b_w=0.0,
                reason="serial_schema_rejected_fallback",
                status="error",
            )

        if resp.v != expected_version:
            return ControlRequestMessage(
                v=expected_version,
                run_id=expected_run_id,
                step=expected_step,
                requested_b_w=0.0,
                reason=f"serial_version_mismatch_{resp.v}",
                status="error",
            )
        if resp.run_id is not None and resp.run_id != expected_run_id:
            return ControlRequestMessage(
                v=expected_version,
                run_id=expected_run_id,
                step=expected_step,
                requested_b_w=0.0,
                reason="serial_run_id_mismatch",
                status="error",
            )
        if resp.step != expected_step:
            return ControlRequestMessage(
                v=expected_version,
                run_id=expected_run_id,
                step=expected_step,
                requested_b_w=0.0,
                reason=f"serial_stale_step_{resp.step}",
                status="error",
            )
        if not math.isfinite(resp.battery_w) or abs(resp.battery_w) > self.max_abs_power_w + 1e-6:
            return ControlRequestMessage(
                v=expected_version,
                run_id=expected_run_id,
                step=expected_step,
                requested_b_w=0.0,
                reason="serial_out_of_range_battery_w",
                status="error",
            )

        return ControlRequestMessage(
            v=expected_version,
            run_id=expected_run_id,
            step=expected_step,
            requested_b_w=float(resp.battery_w),
            reason=f"esp32:{resp.reason}",
            status=resp.status if resp.status in ("ok", "degraded", "fallback", "error") else "ok",
        )

    def exchange_step(
        self,
        *,
        run_id: str,
        step: int,
        pv_w: float,
        load_w: float,
        battery_wh: float,
        previous_grid_w: float,
        ramp_limit_w_per_min: float,
    ) -> ControlRequestMessage:
        """Send one state JSON line to ESP32 and read validated command line (fallback 0 W on timeout)."""
        if not self.connected or self._conn is None:
            return ControlRequestMessage(
                v=1,
                run_id=run_id,
                step=step,
                requested_b_w=0.0,
                reason="serial_disconnected_fallback",
                status="timeout",
            )

        msg = {
            "v": 1,
            "run_id": run_id,
            "step": step,
            "time_utc": datetime.now(timezone.utc).isoformat(),
            "pv_w": round(float(pv_w), 3),
            "load_w": round(float(load_w), 3),
            "battery_wh": round(float(battery_wh), 3),
            "previous_grid_w": round(float(previous_grid_w), 3),
            "ramp_limit_w": round(float(ramp_limit_w_per_min), 3),
            "units": "W,Wh",
        }
        line_out = (json.dumps(msg, separators=(",", ":")) + "\n").encode("utf-8")
        t0 = time.perf_counter()
        try:
            self._conn.write(line_out)
            self._conn.flush()
            raw = self._conn.readline().decode("utf-8", errors="replace")
        except Exception as exc:
            self.last_error = f"{type(exc).__name__}: {exc}"
            self.events.append(
                {"step": step, "event": "serial_io_error", "detail": self.last_error}
            )
            return ControlRequestMessage(
                v=1,
                run_id=run_id,
                step=step,
                requested_b_w=0.0,
                reason="serial_io_error_fallback",
                status="timeout",
            )

        if not raw.strip():
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            self.events.append(
                {"step": step, "event": "serial_timeout", "elapsed_ms": round(elapsed_ms, 1)}
            )
            return ControlRequestMessage(
                v=1,
                run_id=run_id,
                step=step,
                requested_b_w=0.0,
                reason="serial_timeout_fallback",
                status="timeout",
            )
        return self.parse_and_validate_line(raw, expected_run_id=run_id, expected_step=step)
