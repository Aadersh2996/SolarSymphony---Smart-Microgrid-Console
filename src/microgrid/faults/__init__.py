"""Fault injection, deterministic validation, rolling anomaly checks, and hysteresis recovery.

Important: Injected ground-truth fault labels are kept strictly outside detector inputs.
"""

from __future__ import annotations

import math
from collections import deque
from datetime import datetime, timedelta
from typing import Any

import numpy as np
import pandas as pd

from microgrid.config import FaultConfig, PlantConfig
from microgrid.contracts import FaultReport, QualityStatus


def inject_faults(
    df: pd.DataFrame,
    faults: list[dict[str, Any]],
    *,
    battery_true_wh_hint: float | None = None,
) -> tuple[pd.DataFrame, np.ndarray]:
    """Apply fault injections to a copy of a trace WITHOUT passing labels into detector logic.

    Returns (corrupted_df, truth_is_fault_bool_array).
    """
    out = df.copy()
    n = len(out)
    truth_is_fault = np.zeros(n, dtype=bool)
    out["injected_timestamp_utc"] = out["timestamp_utc"]
    out["injected_pv_w"] = out["pv_w"].astype(float)
    out["injected_load_w"] = out["load_w"].astype(float)
    out["injected_battery_bias_wh"] = 0.0
    out["injected_fault_type"] = "none"

    for f in faults:
        ftype = str(f.get("type", ""))
        s = max(0, int(f.get("start", 0)))
        dur = max(1, int(f.get("duration", 1)))
        e = min(n, s + dur)
        if e <= s:
            continue
        truth_is_fault[s:e] = True
        out.loc[out.index[s:e], "injected_fault_type"] = ftype

        if ftype == "missing_pv":
            out.loc[out.index[s:e], "injected_pv_w"] = np.nan
        elif ftype == "missing_load":
            out.loc[out.index[s:e], "injected_load_w"] = np.nan
        elif ftype == "stuck_pv":
            ref_idx = max(0, s - 1)
            stuck_val = float(out["injected_pv_w"].iloc[ref_idx])
            out.loc[out.index[s:e], "injected_pv_w"] = stuck_val
        elif ftype == "spike_pv":
            out.loc[out.index[s:e], "injected_pv_w"] = float(f.get("spike_w", 4500.0))
        elif ftype == "battery_bias":
            out.loc[out.index[s:e], "injected_battery_bias_wh"] = float(f.get("offset_wh", 95.0))
        elif ftype == "stale_timestamp":
            lag_s = int(f.get("lag_seconds", 600))
            out.loc[out.index[s:e], "injected_timestamp_utc"] = out.loc[
                out.index[s:e], "timestamp_utc"
            ] - timedelta(seconds=lag_s)
        elif ftype == "agent_timeout":
            pass  # Handled in simulation loop when querying agent

    return out, truth_is_fault


class FaultQualityMonitor:
    """Stateful deterministic measurement validator with hysteresis recovery.

    Checks:
      1. Timestamp ordering, duplicates, and freshness relative to expected clock.
      2. Finite values & physically plausible PV / Load / Battery bounds.
      3. Stuck sensor detection (constant non-zero PV during active window).
      4. Rolling MAD/z-score spike check (conservative threshold to avoid flagging
         genuine cloud drops as sensor faults!).
      5. Battery measurement consistency against prior plant energy physics.
    """

    def __init__(self, fault_cfg: FaultConfig, plant_cfg: PlantConfig) -> None:
        self.cfg = fault_cfg
        self.plant_cfg = plant_cfg
        self._pv_hist: deque[float] = deque(maxlen=fault_cfg.rolling_window_steps)
        self._load_hist: deque[float] = deque(maxlen=fault_cfg.rolling_window_steps)
        self._last_ts: datetime | None = None
        self._last_step: int | None = None
        self._stuck_pv_count: int = 0
        self._last_pv_val: float | None = None
        self._degraded: bool = False
        self._recovery_streak: int = 0
        self._last_expected_battery_wh: float | None = None
        self.events: list[dict[str, Any]] = []

    def reset(self) -> None:
        self._pv_hist.clear()
        self._load_hist.clear()
        self._last_ts = None
        self._last_step = None
        self._stuck_pv_count = 0
        self._last_pv_val = None
        self._degraded = False
        self._recovery_streak = 0
        self._last_expected_battery_wh = None
        self.events.clear()

    def record_expected_battery_wh(self, e_after_wh: float) -> None:
        self._last_expected_battery_wh = float(e_after_wh)

    def validate(
        self,
        *,
        run_id: str,
        step: int,
        observed_time_utc: datetime,
        expected_time_utc: datetime,
        pv_w: float | None,
        load_w: float | None,
        battery_wh: float | None,
        enabled: bool = True,
    ) -> FaultReport:
        flags: list[str] = []
        ch_q: dict[str, QualityStatus] = {
            "pv_w": "valid",
            "load_w": "valid",
            "battery_wh": "valid",
            "clock": "valid",
        }

        if not enabled:
            return FaultReport(
                run_id=run_id,
                step=step,
                timestamp_utc=expected_time_utc,
                overall_quality="valid",
                degraded_mode=False,
                fault_flags=[],
                channel_quality=ch_q,
                recovery_streak=self.cfg.recovery_consecutive_valid,
                recovery_target=self.cfg.recovery_consecutive_valid,
                fallback_recommended=False,
                fallback_reason=None,
            )

        # 1. Timestamp / ordering / freshness checks
        staleness_s = (expected_time_utc - observed_time_utc).total_seconds()
        if staleness_s > self.cfg.max_staleness_seconds:
            flags.append("stale_timestamp")
            ch_q["clock"] = "stale"
        if self._last_ts is not None and observed_time_utc <= self._last_ts:
            flags.append("out_of_order_or_duplicate_timestamp")
            ch_q["clock"] = "stale"
        if self._last_step is not None and step <= self._last_step:
            flags.append("duplicate_or_stale_step")
            ch_q["clock"] = "stale"

        # 2. PV checks
        pv_ok = True
        if pv_w is None or not math.isfinite(float(pv_w)):
            flags.append("missing_or_nonfinite_pv")
            ch_q["pv_w"] = "missing"
            pv_ok = False
        else:
            pvv = float(pv_w)
            pv_hi = max(self.cfg.max_ramp_pv_w_per_min * 2.0, 2000.0)
            if pvv < 0.0 or pvv > pv_hi:
                flags.append("implausible_pv_range")
                ch_q["pv_w"] = "invalid"
                pv_ok = False
            else:
                # Stuck non-zero sensor check (nighttime 0 W is completely normal!)
                if (
                    pvv > 5.0
                    and self._last_pv_val is not None
                    and abs(pvv - self._last_pv_val) < 1e-6
                ):
                    self._stuck_pv_count += 1
                    if self._stuck_pv_count >= self.cfg.stuck_repeat_limit:
                        flags.append("stuck_pv_sensor")
                        ch_q["pv_w"] = "invalid"
                        pv_ok = False
                else:
                    self._stuck_pv_count = 0

                # Spike check (high upward spike only — rapid downward cloud drops are genuine!)
                if len(self._pv_hist) >= 10 and pv_ok:
                    arr = np.asarray(self._pv_hist, dtype=float)
                    med = float(np.median(arr))
                    mad = float(np.median(np.abs(arr - med))) * 1.4826
                    scale = max(mad, 35.0)
                    # Only flag huge implausible positive jumps (> max_ramp OR extreme upward z-score)
                    if (pvv - arr[-1]) > self.cfg.max_ramp_pv_w_per_min or (
                        (pvv - med) > max(self.cfg.z_score_threshold * scale, 500.0)
                    ):
                        flags.append("pv_spike_anomaly")
                        ch_q["pv_w"] = "invalid"
                        pv_ok = False
                self._last_pv_val = pvv
                if pv_ok:
                    self._pv_hist.append(pvv)

        # 3. Load checks
        load_ok = True
        if load_w is None or not math.isfinite(float(load_w)):
            flags.append("missing_or_nonfinite_load")
            ch_q["load_w"] = "missing"
            load_ok = False
        else:
            ldv = float(load_w)
            if ldv < 0.0 or ldv > 5000.0:
                flags.append("implausible_load_range")
                ch_q["load_w"] = "invalid"
                load_ok = False
            else:
                if len(self._load_hist) >= 10:
                    arr = np.asarray(self._load_hist, dtype=float)
                    med = float(np.median(arr))
                    mad = float(np.median(np.abs(arr - med))) * 1.4826
                    scale = max(mad, 40.0)
                    if abs(ldv - med) > max(
                        self.cfg.z_score_threshold * 1.5 * scale, self.cfg.max_ramp_load_w_per_min
                    ):
                        flags.append("load_spike_anomaly")
                        ch_q["load_w"] = "invalid"
                        load_ok = False
                if load_ok:
                    self._load_hist.append(ldv)

        # 4. Battery checks & cross-channel consistency
        bat_ok = True
        if battery_wh is None or not math.isfinite(float(battery_wh)):
            flags.append("missing_or_nonfinite_battery")
            ch_q["battery_wh"] = "missing"
            bat_ok = False
        else:
            bv = float(battery_wh)
            if bv < self.plant_cfg.e_min_wh - 1.0 or bv > self.plant_cfg.e_max_wh + 1.0:
                flags.append("battery_out_of_physical_bounds")
                ch_q["battery_wh"] = "invalid"
                bat_ok = False
            if self._last_expected_battery_wh is not None and abs(
                bv - self._last_expected_battery_wh
            ) > max(15.0, 0.03 * self.plant_cfg.capacity_wh):
                # 15 Wh tolerance (~3% of 500 Wh) catches sudden sensor offset/bias
                flags.append("battery_measurement_bias")
                ch_q["battery_wh"] = "invalid"
                bat_ok = False

        # Only advance monotonic clock when not stale/out-of-order
        if ch_q["clock"] == "valid":
            self._last_ts = observed_time_utc
        self._last_step = step

        has_fault = len(flags) > 0
        fallback_reason: str | None = None
        if has_fault:
            if not self._degraded:
                self.events.append(
                    {
                        "step": step,
                        "time_utc": expected_time_utc.isoformat(),
                        "event": "enter_degraded",
                        "flags": list(flags),
                    }
                )
            self._degraded = True
            self._recovery_streak = 0
            fallback_reason = (
                self.cfg.fallback_on_invalid_state
                if (not bat_ok or not load_ok or ch_q["clock"] != "valid")
                else self.cfg.fallback_on_required_fault
            )
        elif self._degraded:
            self._recovery_streak += 1
            if self._recovery_streak >= self.cfg.recovery_consecutive_valid:
                self.events.append(
                    {
                        "step": step,
                        "time_utc": expected_time_utc.isoformat(),
                        "event": "recovered_to_normal",
                        "streak": self._recovery_streak,
                    }
                )
                self._degraded = False
            else:
                fallback_reason = "recovering_hysteresis"

        overall: QualityStatus = (
            "invalid"
            if ("invalid" in ch_q.values())
            else "missing"
            if ("missing" in ch_q.values())
            else "stale"
            if ("stale" in ch_q.values())
            else "degraded"
            if self._degraded
            else "valid"
        )

        return FaultReport(
            run_id=run_id,
            step=step,
            timestamp_utc=expected_time_utc,
            overall_quality=overall,
            degraded_mode=self._degraded,
            fault_flags=flags,
            channel_quality=ch_q,
            recovery_streak=self._recovery_streak,
            recovery_target=self.cfg.recovery_consecutive_valid,
            fallback_recommended=self._degraded,
            fallback_reason=fallback_reason,
        )


def isolation_forest_fault_ablation(
    train_pv_load: np.ndarray,
    eval_pv_load: np.ndarray,
    truth_is_fault: np.ndarray,
    genuine_change_mask: np.ndarray | None = None,
    *,
    seed: int = 42,
) -> dict[str, Any]:
    """Optional Isolation Forest baseline evaluated strictly on held-out fault-injection trace.

    Does NOT replace deterministic rule checks; reports comparative recall & false-alarm rate.
    """
    from sklearn.ensemble import IsolationForest

    ok_tr = np.all(np.isfinite(train_pv_load), axis=1)
    if ok_tr.sum() < 100:
        return {"status": "insufficient_clean_train_samples"}
    clf = IsolationForest(n_estimators=100, contamination=0.01, random_state=seed)
    clf.fit(train_pv_load[ok_tr])

    # Replace NaNs with sentinel only for scoring & mark missing explicitly as anomalous
    missing_mask = ~np.all(np.isfinite(eval_pv_load), axis=1)
    safe_eval = np.nan_to_num(eval_pv_load, nan=-9999.0)
    preds = (clf.predict(safe_eval) == -1) | missing_mask

    from microgrid.metrics import fault_detection_metrics

    m = fault_detection_metrics(truth_is_fault, preds, genuine_change_mask)
    m["model"] = "IsolationForest(contamination=0.01)"
    return m
