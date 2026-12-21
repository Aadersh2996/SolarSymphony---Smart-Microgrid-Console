"""In-process deterministic multi-agent coordination with typed message contracts.

Implements Handbook Ch. 8:
    - ForecastAgent
    - BatteryAgent
    - LoadAgent
    - Coordinator (reconciles reports, enforces priorities, rejects stale/mismatched messages)
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from datetime import datetime
from typing import Any

import numpy as np

from microgrid.config import ControlConfig, PlantConfig
from microgrid.contracts import (
    BatteryAgentReport,
    ControlRequestMessage,
    FaultReport,
    ForecastMessage,
    LoadAgentReport,
)
from microgrid.control import compute_decision, estimate_adaptive_reserves
from microgrid.plant.simulator import compute_feasible_battery_bounds
from microgrid.scheduling import FlexibleLoadScheduler, detect_forecast_deficit


@dataclass
class CoordinatedOutcome:
    command: ControlRequestMessage
    active_flexible_load_w: float
    active_task_ids: list[str]
    deferred_task_ids: list[str]
    deficit_detected: bool
    deficit_peak_w: float
    deficit_duration_min: int
    deficit_energy_wh: float
    discharge_reserve_wh: float
    charge_headroom_wh: float
    reserve_conflict: bool
    latency_ms: float
    rejected_messages: list[str]
    battery_report: BatteryAgentReport | None
    load_report: LoadAgentReport | None


class ForecastAgent:
    """Publishes PV/load forecast messages (or stale status if unavailable)."""

    def publish(
        self,
        *,
        run_id: str,
        step: int,
        timestamp_utc: datetime,
        pv_fc: ForecastMessage | None,
        load_fc: ForecastMessage | None,
    ) -> tuple[ForecastMessage | None, ForecastMessage | None, bool]:
        if pv_fc is None or load_fc is None:
            return None, None, True
        stale = (
            pv_fc.run_id != run_id
            or load_fc.run_id != run_id
            or pv_fc.issue_step != step
            or load_fc.issue_step != step
            or pv_fc.quality != "valid"
            or load_fc.quality != "valid"
        )
        return pv_fc, load_fc, stale


class BatteryAgent:
    """Computes feasible battery power envelope and directional reserve targets."""

    def report(
        self,
        *,
        run_id: str,
        step: int,
        timestamp_utc: datetime,
        battery_wh: float,
        previous_grid_w: float,
        net_forecast_w: list[float] | None,
        error_blocks: np.ndarray | None,
        controller_name: str,
        cfg: PlantConfig,
        ctrl_cfg: ControlConfig,
        reserve_percentile_override: float | None = None,
        error_block_mode_override: str | None = None,
    ) -> BatteryAgentReport:
        max_ch, max_dis = compute_feasible_battery_bounds(battery_wh, cfg)
        dis_res = 0.0
        ch_head = 0.0
        source = "none"
        if controller_name == "fixed_reserve":
            fr = ctrl_cfg.get_fixed_reserve()
            dis_res, ch_head = fr.discharge_reserve_wh, fr.charge_headroom_wh
            source = "fixed_validation_margin"
        elif controller_name == "adaptive_reserve" and net_forecast_w:
            ar = ctrl_cfg.get_adaptive_reserve()
            dis_res, ch_head = estimate_adaptive_reserves(
                battery_wh=battery_wh,
                net_forecast_w=net_forecast_w,
                previous_grid_w=previous_grid_w,
                error_blocks=error_blocks,
                cfg=cfg,
                percentile=reserve_percentile_override or ar.reserve_percentile,
                mode=error_block_mode_override or ar.error_block_mode,
            )
            source = f"error_blocks_{error_block_mode_override or ar.error_block_mode}"

        return BatteryAgentReport(
            v=1,
            run_id=run_id,
            step=step,
            timestamp_utc=timestamp_utc,
            status="ok",
            battery_wh=battery_wh,
            soc=max(0.0, min(1.0, battery_wh / cfg.capacity_wh)),
            max_charge_magnitude_w=max_ch,
            max_discharge_w=max_dis,
            discharge_reserve_wh=dis_res,
            charge_headroom_wh=ch_head,
            reserve_source=source,
        )


class LoadAgent:
    """Evaluates predictive deficit and schedules flexible tasks with deadlines."""

    def __init__(self, scheduler: FlexibleLoadScheduler | None) -> None:
        self.scheduler = scheduler

    def report(
        self,
        *,
        run_id: str,
        step: int,
        timestamp_utc: datetime,
        battery_wh: float,
        pv_now_w: float,
        load_now_w: float,
        pv_fc: ForecastMessage | None,
        load_fc: ForecastMessage | None,
        battery_report: BatteryAgentReport,
        cfg: PlantConfig,
        grid_import_cap_w: float | None,
    ) -> LoadAgentReport:
        if pv_fc is not None and load_fc is not None:
            deficit = detect_forecast_deficit(
                battery_wh=battery_wh,
                pv_point_w=pv_fc.point_w,
                load_point_w=load_fc.point_w,
                pv_lower_w=pv_fc.lower_w,
                load_upper_w=load_fc.upper_w,
                cfg=cfg,
                grid_import_cap_w=grid_import_cap_w,
            )
        else:
            deficit = detect_forecast_deficit(
                battery_wh=battery_wh,
                pv_point_w=[pv_now_w],
                load_point_w=[load_now_w],
                pv_lower_w=None,
                load_upper_w=None,
                cfg=cfg,
                grid_import_cap_w=grid_import_cap_w,
            )

        if self.scheduler is None:
            return LoadAgentReport(
                v=1,
                run_id=run_id,
                step=step,
                timestamp_utc=timestamp_utc,
                status="ok",
                active_flexible_load_w=0.0,
                deficit_detected=deficit.detected,
                deficit_peak_w=deficit.peak_w,
                deficit_duration_min=deficit.duration_min,
                deficit_energy_wh=deficit.energy_wh,
                deficit_start_offset_min=deficit.start_offset_min,
                note="no_flexible_tasks",
            )

        cap_w = grid_import_cap_w if grid_import_cap_w is not None else 450.0
        # Available headroom above critical load accounting for battery reserve
        reserve_ok = battery_wh > (cfg.e_min_wh + battery_report.discharge_reserve_wh)
        dis_avail = battery_report.max_discharge_w if reserve_ok else 0.0
        available_margin_w = (pv_now_w + cap_w + dis_avail) - load_now_w

        flex_w, active_ids, deferred_ids, note = self.scheduler.decide_step(
            step=step,
            net_demand_now_w=load_now_w - pv_now_w,
            available_margin_w=available_margin_w,
            deficit=deficit,
        )
        return LoadAgentReport(
            v=1,
            run_id=run_id,
            step=step,
            timestamp_utc=timestamp_utc,
            status="ok",
            active_flexible_load_w=flex_w,
            active_task_ids=active_ids,
            deferred_task_ids=deferred_ids,
            deficit_detected=deficit.detected,
            deficit_peak_w=deficit.peak_w,
            deficit_duration_min=deficit.duration_min,
            deficit_energy_wh=deficit.energy_wh,
            deficit_start_offset_min=deficit.start_offset_min,
            note=note,
        )


class Coordinator:
    """Central coordinator reconciling Fault, Forecast, Battery, and Load agents."""

    def __init__(
        self,
        cfg: PlantConfig,
        ctrl_cfg: ControlConfig,
        scheduler: FlexibleLoadScheduler | None = None,
    ) -> None:
        self.cfg = cfg
        self.ctrl_cfg = ctrl_cfg
        self.forecast_agent = ForecastAgent()
        self.battery_agent = BatteryAgent()
        self.load_agent = LoadAgent(scheduler)
        self.events: list[dict[str, Any]] = []

    def step(
        self,
        *,
        run_id: str,
        step: int,
        timestamp_utc: datetime,
        controller_name: str,
        battery_wh: float,
        pv_now_w: float,
        load_now_w: float,
        previous_grid_w: float,
        fault_report: FaultReport,
        pv_fc: ForecastMessage | None = None,
        load_fc: ForecastMessage | None = None,
        error_blocks: np.ndarray | None = None,
        grid_import_cap_w: float | None = None,
        simulate_agent_failure: str | None = None,
        error_block_mode_override: str | None = None,
        enable_reserve_check_override: bool | None = None,
        reserve_percentile_override: float | None = None,
        rng: np.random.Generator | None = None,
    ) -> CoordinatedOutcome:
        t0 = time.perf_counter()
        rejected: list[str] = []

        # Validate fault-report message contract
        if fault_report.run_id != run_id or fault_report.step != step:
            rejected.append("fault_report_mismatch")

        # Handle degraded/fault fallback before running planning
        if fault_report.fallback_recommended and fault_report.fallback_reason == "zero_battery":
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            cmd = ControlRequestMessage(
                v=1,
                run_id=run_id,
                step=step,
                requested_b_w=0.0,
                reason=f"fault_fallback_zero_battery:{','.join(fault_report.fault_flags) or 'recovering'}",
                status="fallback",
            )
            return CoordinatedOutcome(
                command=cmd,
                active_flexible_load_w=0.0,
                active_task_ids=[],
                deferred_task_ids=[],
                deficit_detected=False,
                deficit_peak_w=0.0,
                deficit_duration_min=0,
                deficit_energy_wh=0.0,
                discharge_reserve_wh=0.0,
                charge_headroom_wh=0.0,
                reserve_conflict=False,
                latency_ms=elapsed_ms,
                rejected_messages=rejected,
                battery_report=None,
                load_report=None,
            )

        # Agent failure simulation (e.g., unavailable battery/load/forecast agent)
        if simulate_agent_failure in ("battery", "load", "coordinator"):
            rejected.append(f"agent_unavailable:{simulate_agent_failure}")
            fb = self.ctrl_cfg.agents.on_agent_failure
            req_b = 0.0
            if fb == "reactive_ramp":
                dec_fb = compute_decision(
                    "reactive_ramp",
                    battery_wh=battery_wh,
                    net_demand_now_w=load_now_w - pv_now_w,
                    previous_grid_w=previous_grid_w,
                    cfg=self.cfg,
                    ctrl_cfg=self.ctrl_cfg,
                )
                req_b = dec_fb.requested_b_w
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            cmd = ControlRequestMessage(
                v=1,
                run_id=run_id,
                step=step,
                requested_b_w=req_b,
                reason=f"agent_failure_fallback:{simulate_agent_failure}->{fb}",
                status="timeout",
            )
            self.events.append(
                {"step": step, "event": "agent_failure", "agent": simulate_agent_failure}
            )
            return CoordinatedOutcome(
                command=cmd,
                active_flexible_load_w=0.0,
                active_task_ids=[],
                deferred_task_ids=[],
                deficit_detected=False,
                deficit_peak_w=0.0,
                deficit_duration_min=0,
                deficit_energy_wh=0.0,
                discharge_reserve_wh=0.0,
                charge_headroom_wh=0.0,
                reserve_conflict=False,
                latency_ms=elapsed_ms,
                rejected_messages=rejected,
                battery_report=None,
                load_report=None,
            )

        pv_msg, load_msg, fc_stale = self.forecast_agent.publish(
            run_id=run_id,
            step=step,
            timestamp_utc=timestamp_utc,
            pv_fc=None if simulate_agent_failure == "forecast" else pv_fc,
            load_fc=None if simulate_agent_failure == "forecast" else load_fc,
        )
        if simulate_agent_failure == "forecast":
            rejected.append("agent_unavailable:forecast")
        elif fc_stale and (pv_fc is not None or load_fc is not None):
            rejected.append("stale_or_mismatched_forecast")

        net_fc: list[float] | None = None
        unc_hw: list[float] | None = None
        if not fc_stale and pv_msg is not None and load_msg is not None:
            h = min(len(pv_msg.point_w), len(load_msg.point_w))
            net_fc = [load_msg.point_w[i] - pv_msg.point_w[i] for i in range(h)]
            unc_hw = [
                0.5
                * (
                    (load_msg.upper_w[i] - load_msg.lower_w[i])
                    + (pv_msg.upper_w[i] - pv_msg.lower_w[i])
                )
                for i in range(h)
            ]

        bat_rep = self.battery_agent.report(
            run_id=run_id,
            step=step,
            timestamp_utc=timestamp_utc,
            battery_wh=battery_wh,
            previous_grid_w=previous_grid_w,
            net_forecast_w=net_fc,
            error_blocks=error_blocks,
            controller_name=controller_name,
            cfg=self.cfg,
            ctrl_cfg=self.ctrl_cfg,
            reserve_percentile_override=reserve_percentile_override,
            error_block_mode_override=error_block_mode_override,
        )
        if bat_rep.run_id != run_id or bat_rep.step != step:
            rejected.append("battery_report_mismatch")

        load_rep = self.load_agent.report(
            run_id=run_id,
            step=step,
            timestamp_utc=timestamp_utc,
            battery_wh=battery_wh,
            pv_now_w=pv_now_w,
            load_now_w=load_now_w,
            pv_fc=None if fc_stale else pv_msg,
            load_fc=None if fc_stale else load_msg,
            battery_report=bat_rep,
            cfg=self.cfg,
            grid_import_cap_w=grid_import_cap_w,
        )
        if load_rep.run_id != run_id or load_rep.step != step:
            rejected.append("load_report_mismatch")

        # Include scheduled flexible load in net demand presented to dispatch policy
        total_net_now = (load_now_w + load_rep.active_flexible_load_w) - pv_now_w

        # Fault-degraded non-critical PV fault -> reactive fallback
        if fault_report.fallback_recommended:
            dec = compute_decision(
                "reactive_ramp",
                battery_wh=battery_wh,
                net_demand_now_w=total_net_now,
                previous_grid_w=previous_grid_w,
                cfg=self.cfg,
                ctrl_cfg=self.ctrl_cfg,
            )
            status = "fallback"
            reason = (
                f"degraded_fallback_reactive:{','.join(fault_report.fault_flags) or 'recovering'}"
            )
            dis_res = bat_rep.discharge_reserve_wh
            ch_head = bat_rep.charge_headroom_wh
            res_conflict = False
        else:
            dec = compute_decision(
                controller_name,
                battery_wh=battery_wh,
                net_demand_now_w=total_net_now,
                previous_grid_w=previous_grid_w,
                cfg=self.cfg,
                ctrl_cfg=self.ctrl_cfg,
                net_forecast_w=net_fc,
                uncertainty_half_width_w=unc_hw,
                error_blocks=error_blocks,
                forecast_stale=fc_stale,
                error_block_mode_override=error_block_mode_override,
                enable_reserve_check_override=enable_reserve_check_override,
                reserve_percentile_override=reserve_percentile_override,
                rng=rng,
            )
            status = (
                dec.status
                if dec.status in ("ok", "degraded", "fallback", "timeout", "error")
                else "ok"
            )
            reason = dec.reason
            dis_res = dec.discharge_reserve_wh
            ch_head = dec.charge_headroom_wh
            res_conflict = dec.reserve_conflict

        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        # Timeout safety enforcement
        if elapsed_ms > self.ctrl_cfg.agents.timeout_ms:
            rejected.append("coordinator_timeout")
            cmd = ControlRequestMessage(
                v=1,
                run_id=run_id,
                step=step,
                requested_b_w=0.0,
                reason=f"coordinator_timeout_{elapsed_ms:.1f}ms",
                status="timeout",
            )
        else:
            cmd = ControlRequestMessage(
                v=1,
                run_id=run_id,
                step=step,
                requested_b_w=dec.requested_b_w,
                reason=reason,
                status=status,  # type: ignore[arg-type]
            )

        return CoordinatedOutcome(
            command=cmd,
            active_flexible_load_w=load_rep.active_flexible_load_w,
            active_task_ids=load_rep.active_task_ids,
            deferred_task_ids=load_rep.deferred_task_ids,
            deficit_detected=load_rep.deficit_detected,
            deficit_peak_w=load_rep.deficit_peak_w,
            deficit_duration_min=load_rep.deficit_duration_min,
            deficit_energy_wh=load_rep.deficit_energy_wh,
            discharge_reserve_wh=dis_res,
            charge_headroom_wh=ch_head,
            reserve_conflict=res_conflict,
            latency_ms=elapsed_ms,
            rejected_messages=rejected,
            battery_report=bat_rep,
            load_report=load_rep,
        )
