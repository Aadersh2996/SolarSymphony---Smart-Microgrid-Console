"""Predictive deficit detection and flexible-load scheduling (Handbook Ch. 9)."""

from __future__ import annotations

import copy
import math
from dataclasses import dataclass
from typing import Any

from microgrid.config import PlantConfig
from microgrid.contracts import FlexibleTaskSpec


@dataclass(frozen=True)
class DeficitSummary:
    detected: bool
    peak_w: float
    duration_min: int
    energy_wh: float
    start_offset_min: int | None
    adverse_peak_w: float
    adverse_energy_wh: float


def detect_forecast_deficit(
    *,
    battery_wh: float,
    pv_point_w: list[float],
    load_point_w: list[float],
    pv_lower_w: list[float] | None,
    load_upper_w: list[float] | None,
    cfg: PlantConfig,
    grid_import_cap_w: float | None = None,
) -> DeficitSummary:
    """Estimate energy shortfall over horizon after PV, permitted grid import, and feasible battery."""
    cap_w = cfg.grid_import_limit_w if grid_import_cap_w is None else grid_import_cap_w
    if cap_w is None:
        # Use conservative nominal planning cap only when none specified so deficits remain informative
        cap_w = 450.0
    dt_h = cfg.dt_h
    h = min(len(pv_point_w), len(load_point_w))

    def _sim(pv_arr: list[float], ld_arr: list[float]) -> tuple[float, int, float, int | None]:
        e = battery_wh
        peak = 0.0
        dur = 0
        e_def = 0.0
        first_off: int | None = None
        for k in range(h):
            net = max(0.0, ld_arr[k]) - max(0.0, pv_arr[k])
            max_dis = min(
                cfg.max_discharge_w, max(0.0, e - cfg.e_min_wh) * cfg.eta_discharge / dt_h
            )
            max_ch = min(cfg.max_charge_w, max(0.0, cfg.e_max_wh - e) / (cfg.eta_charge * dt_h))
            need_from_bat = max(0.0, net - cap_w)
            if need_from_bat > 0.0:
                b = min(max_dis, need_from_bat)
            elif net < 0.0:
                b = -min(max_ch, -net)
            else:
                b = 0.0
            e = max(
                cfg.e_min_wh,
                min(
                    cfg.e_max_wh,
                    e
                    - max(b, 0.0) * dt_h / cfg.eta_discharge
                    + max(-b, 0.0) * dt_h * cfg.eta_charge,
                ),
            )
            shortfall = max(0.0, net - b - cap_w)
            if shortfall > 1e-6:
                if first_off is None:
                    first_off = k + 1
                dur += 1
                peak = max(peak, shortfall)
                e_def += shortfall * dt_h
        return peak, dur, e_def, first_off

    pt_peak, pt_dur, pt_wh, pt_start = _sim(pv_point_w, load_point_w)
    if pv_lower_w is not None and load_upper_w is not None:
        adv_peak, _, adv_wh, adv_start = _sim(pv_lower_w, load_upper_w)
    else:
        adv_peak, adv_wh, adv_start = pt_peak, pt_wh, pt_start

    return DeficitSummary(
        detected=(pt_wh > 1e-6 or adv_wh > 1e-6),
        peak_w=round(pt_peak, 3),
        duration_min=pt_dur,
        energy_wh=round(pt_wh, 4),
        start_offset_min=pt_start if pt_start is not None else adv_start,
        adverse_peak_w=round(adv_peak, 3),
        adverse_energy_wh=round(adv_wh, 4),
    )


class FlexibleLoadScheduler:
    """Window-feasible flexible load scheduler with replanning after actual service.

    Supports two policies for fair comparison:
      - `immediate`: runs task as soon as step >= earliest_step regardless of deficit.
      - `predictive`: defers eligible task when near-term deficit/tight margin exists and
        sufficient slack remains before `deadline_step`, preserving critical loads.
    """

    def __init__(
        self,
        tasks: list[dict[str, Any] | FlexibleTaskSpec],
        *,
        step_seconds: float = 60.0,
        policy: str = "predictive",
    ) -> None:
        self.dt_h = step_seconds / 3600.0
        self.policy = policy
        self.tasks: list[FlexibleTaskSpec] = [
            copy.deepcopy(t)
            if isinstance(t, FlexibleTaskSpec)
            else FlexibleTaskSpec.model_validate(t)
            for t in tasks
        ]
        # Track non-interruptible active tasks and feasibility warnings
        self._active_locked: set[str] = set()
        self.events: list[dict[str, Any]] = []
        for task in self.tasks:
            needed_steps = math.ceil(task.energy_wh / (task.power_w * self.dt_h))
            window_steps = task.deadline_step - task.earliest_step
            if needed_steps > window_steps:
                self.events.append(
                    {
                        "task_id": task.id,
                        "event": "infeasible_window_at_init",
                        "needed_steps": needed_steps,
                        "window_steps": window_steps,
                    }
                )

    def reset(self, tasks: list[dict[str, Any] | FlexibleTaskSpec] | None = None) -> None:
        if tasks is not None:
            self.tasks = [
                copy.deepcopy(t)
                if isinstance(t, FlexibleTaskSpec)
                else FlexibleTaskSpec.model_validate(t)
                for t in tasks
            ]
        else:
            for t in self.tasks:
                t.remaining_wh = t.energy_wh
                t.completed = False
                t.missed_deadline = False
                t.scheduled_steps = []
        self._active_locked.clear()
        self.events.clear()

    def decide_step(
        self,
        *,
        step: int,
        net_demand_now_w: float,
        available_margin_w: float,
        deficit: DeficitSummary,
    ) -> tuple[float, list[str], list[str], str]:
        """Return (active_flex_w, active_task_ids, deferred_task_ids, reason)."""
        total_w = 0.0
        active_ids: list[str] = []
        deferred_ids: list[str] = []
        reasons: list[str] = []

        # Order: critical -> important -> flexible, then earliest deadline
        prio_rank = {"critical": 0, "important": 1, "flexible": 2}
        ordered = sorted(self.tasks, key=lambda t: (prio_rank[t.priority], t.deadline_step, t.id))

        for task in ordered:
            rem_wh = float(task.remaining_wh if task.remaining_wh is not None else task.energy_wh)
            if task.completed or rem_wh <= 1e-6:
                task.completed = True
                continue
            if step < task.earliest_step:
                continue
            if step >= task.deadline_step:
                if not task.missed_deadline:
                    task.missed_deadline = True
                    self.events.append(
                        {
                            "step": step,
                            "task_id": task.id,
                            "event": "deadline_missed",
                            "remaining_wh": round(rem_wh, 4),
                        }
                    )
                continue

            needed_steps = math.ceil(rem_wh / (task.power_w * self.dt_h))
            steps_left = task.deadline_step - step
            must_run_for_deadline = steps_left <= needed_steps
            is_locked = task.id in self._active_locked and not task.interruptible

            should_run = False
            if (
                self.policy == "immediate"
                or task.priority == "critical"
                or must_run_for_deadline
                or is_locked
            ):
                should_run = True
                if must_run_for_deadline and task.priority == "flexible":
                    reasons.append(f"{task.id}:deadline_forced")
                elif self.policy == "immediate":
                    reasons.append(f"{task.id}:immediate")
            else:
                # Predictive deferral: defer if adverse deficit or low headroom and enough slack exists
                tight_margin = (available_margin_w - task.power_w) < 25.0 or deficit.detected
                surplus_now = net_demand_now_w < 0.0
                if tight_margin and not surplus_now:
                    should_run = False
                    deferred_ids.append(task.id)
                    reasons.append(f"{task.id}:deferred_for_deficit_or_margin")
                else:
                    should_run = True
                    reasons.append(f"{task.id}:scheduled_sufficient_energy")

            if should_run:
                run_w = min(task.power_w, rem_wh / self.dt_h)
                total_w += run_w
                active_ids.append(task.id)
                task.scheduled_steps.append(step)
                if not task.interruptible:
                    self._active_locked.add(task.id)

        reason = "; ".join(reasons) if reasons else "no_eligible_tasks"
        return total_w, active_ids, deferred_ids, reason

    def commit_service(self, active_task_ids: list[str], served_fraction: float = 1.0) -> None:
        """Update remaining energy after actual plant service."""
        frac = max(0.0, min(1.0, served_fraction))
        for task in self.tasks:
            if task.id in active_task_ids and not task.completed:
                step_wh = task.power_w * self.dt_h * frac
                rem = float(task.remaining_wh if task.remaining_wh is not None else task.energy_wh)
                new_rem = max(0.0, rem - step_wh)
                task.remaining_wh = new_rem
                if new_rem <= 1e-6:
                    task.completed = True
                    self._active_locked.discard(task.id)

    def summary(self) -> dict[str, Any]:
        total_req_wh = sum(t.energy_wh for t in self.tasks)
        unserved_wh = sum(float(t.remaining_wh or 0.0) for t in self.tasks)
        completed = sum(1 for t in self.tasks if t.completed)
        missed = sum(1 for t in self.tasks if t.missed_deadline)
        shifted_energy_wh = 0.0
        delays: list[int] = []
        task_rows = []
        for t in self.tasks:
            if t.scheduled_steps:
                first_step = min(t.scheduled_steps)
                delay = max(0, first_step - t.earliest_step)
                delays.append(delay)
                # Count energy shifted beyond the immediate window [earliest, earliest + nominal_dur)
                nominal_dur = math.ceil(t.energy_wh / (t.power_w * self.dt_h))
                shifted_steps = sum(
                    1 for s in t.scheduled_steps if s >= t.earliest_step + nominal_dur
                )
                shifted_energy_wh += shifted_steps * t.power_w * self.dt_h
            else:
                delay = 0
            task_rows.append(
                {
                    "id": t.id,
                    "name": t.name,
                    "priority": t.priority,
                    "power_w": t.power_w,
                    "energy_wh": t.energy_wh,
                    "remaining_wh": round(float(t.remaining_wh or 0.0), 4),
                    "earliest_step": t.earliest_step,
                    "deadline_step": t.deadline_step,
                    "completed": t.completed,
                    "missed_deadline": t.missed_deadline,
                    "start_delay_min": delay,
                    "first_scheduled_step": min(t.scheduled_steps) if t.scheduled_steps else None,
                    "last_scheduled_step": max(t.scheduled_steps) if t.scheduled_steps else None,
                    "active_minutes": len(t.scheduled_steps),
                    "illustrative": t.illustrative,
                }
            )
        return {
            "policy": self.policy,
            "task_count": len(self.tasks),
            "completed_count": completed,
            "missed_deadline_count": missed,
            "completion_rate": round(completed / max(1, len(self.tasks)), 4)
            if self.tasks
            else None,
            "total_required_wh": round(total_req_wh, 4),
            "unserved_flexible_wh": round(unserved_wh, 4),
            "shifted_energy_wh": round(min(shifted_energy_wh, total_req_wh), 4),
            "mean_start_delay_min": round(sum(delays) / len(delays), 2) if delays else 0.0,
            "tasks": task_rows,
            "events": self.events,
        }
