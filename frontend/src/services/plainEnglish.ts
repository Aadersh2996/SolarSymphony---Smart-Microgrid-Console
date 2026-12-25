import type { ControllerName, RunSummary, StepRow } from './types';

export interface StrategyMeta {
  title: string;
  short: string;
  tagline: string;
}

export const STRATEGY_META: Record<ControllerName, StrategyMeta> = {
  no_battery: {
    title: 'No Battery',
    short: 'No Battery',
    tagline: 'Shows what happens when the building relies directly on solar and the grid.',
  },
  reactive_ramp: {
    title: 'Basic Ramp Cushion',
    short: 'Reactive',
    tagline: 'Steps in immediately after a sudden jump to keep grid power inside the ramp limit.',
  },
  fixed_reserve: {
    title: 'Fixed Safety Buffer',
    short: 'Fixed Reserve',
    tagline: 'Keeps a constant energy reserve ready while enforcing the ramp limit.',
  },
  forecast_aware: {
    title: 'Smart Forecast (MPC)',
    short: 'Forecast MPC',
    tagline: 'Looks 15 minutes ahead and plans battery dispatch before clouds or peaks arrive.',
  },
  forecast_smoothing: {
    title: 'Smooth Forecast (Gate Off)',
    short: 'Smoothing',
    tagline: 'Follows the 15-minute forecast directly without a reserve safety gate.',
  },
  adaptive_reserve: {
    title: 'Auto-Adaptive Reserve',
    short: 'Adaptive',
    tagline: 'Adjusts battery safety margins using past calibration forecast-error blocks.',
  },
  scenario_risk: {
    title: 'Risk-Aware CVaR',
    short: 'Risk-Aware',
    tagline: 'Scores candidate moves across causal error scenarios with hard throughput budgets.',
  },
};

export interface DemoPresetSpec {
  id: string;
  title: string;
  subtitle: string;
  mode: 'scenario' | 'replay';
  scenario_name?: string;
  duration_steps: number;
  controller: ControllerName;
  badge: string;
}

export const GUIDED_PRESETS: DemoPresetSpec[] = [
  {
    id: 'cloud_ramp',
    title: 'Passing Clouds',
    subtitle: 'Watch storage smooth sudden drops when clouds shade the solar array.',
    mode: 'scenario',
    scenario_name: 'cloud_ramp',
    duration_steps: 180,
    controller: 'scenario_risk',
    badge: 'Best First Demo',
  },
  {
    id: 'real_day',
    title: 'Real Winter Home',
    subtitle: 'Replays checksummed 1-minute readings from the NIST NZERTF Year 2 house.',
    mode: 'replay',
    duration_steps: 360,
    controller: 'scenario_risk',
    badge: 'Real Data',
  },
  {
    id: 'demand_spike',
    title: 'Sudden Demand Spike',
    subtitle: 'Multiple loads turn on at once — inspect how the bus stays within limits.',
    mode: 'scenario',
    scenario_name: 'demand_spike',
    duration_steps: 180,
    controller: 'reactive_ramp',
    badge: 'Stress Test',
  },
  {
    id: 'grid_outage_islanded',
    title: 'Grid Outage Backup',
    subtitle: 'Disconnects the simulated grid and runs purely on solar plus battery storage.',
    mode: 'scenario',
    scenario_name: 'grid_outage_islanded',
    duration_steps: 180,
    controller: 'scenario_risk',
    badge: 'Islanded',
  },
  {
    id: 'genuine_cloud_vs_fault',
    title: 'Cloud vs. Faulty Sensor',
    subtitle: 'Tests whether real cloud dips trigger false fault alarms.',
    mode: 'scenario',
    scenario_name: 'genuine_cloud_vs_fault',
    duration_steps: 360,
    controller: 'adaptive_reserve',
    badge: 'Safety Test',
  },
  {
    id: 'flexible_pump_beneficial',
    title: 'Smart Pump Timing',
    subtitle: 'Defers a flexible pump away from tight supply windows before its deadline.',
    mode: 'scenario',
    scenario_name: 'flexible_pump_beneficial',
    duration_steps: 240,
    controller: 'reactive_ramp',
    badge: 'Demand Shift',
  },
];

export function friendlyController(ctrl: string | undefined): string {
  if (!ctrl) return 'Controller';
  return STRATEGY_META[ctrl as ControllerName]?.title || ctrl;
}

export function friendlyRunTitle(run: RunSummary | null): string {
  if (!run) return 'No Run Loaded';
  if (run.mode === 'replay') return 'Real Home Replay (NIST Y2)';
  const hit = GUIDED_PRESETS.find((p) => p.scenario_name === run.scenario_name);
  if (hit) return hit.title;
  if (!run.scenario_name) return run.run_id;
  return run.scenario_name.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function friendlyReason(reason: string): string {
  const r = (reason || '').toLowerCase();
  if (r.includes('budget_exhausted')) return 'Throughput budget reached — holding battery near idle.';
  if (r.includes('scenario_risk') && r.includes('shifted')) {
    return 'Risk-aware planner shifted battery dispatch to reduce projected tail ramp loss.';
  }
  if (r.includes('scenario_risk') && r.includes('matches_reactive')) {
    return 'Risk-aware planner confirmed the direct ramp action already minimizes projected risk.';
  }
  if (r.includes('forecast_smoothing_no_reserve_gate')) {
    return 'Following the 15-minute forecast directly with the reserve safety gate disabled.';
  }
  if (r.includes('smooth_within_reserve')) {
    return 'Keeping grid power smooth while protecting the estimated battery reserve.';
  }
  if (r.includes('restore_margin') || r.includes('restore')) {
    return 'Gently refilling the battery safety margin.';
  }
  if (r.includes('ramp_limit')) {
    return 'Softening a sudden jump in net demand to stay inside the grid ramp band.';
  }
  if (r.includes('hold_zero') || r.includes('hold')) {
    return 'Supply and demand are steady — holding the battery at rest.';
  }
  if (r.includes('no_battery')) {
    return 'Battery disabled to establish an untreated baseline.';
  }
  if (r.includes('fallback') || r.includes('degraded') || r.includes('stale')) {
    return 'Using cautious fallback dispatch while sensor or forecast checks recover.';
  }
  if (r.includes('unavoidable')) {
    return 'Power jump exceeded physical battery limits — applying maximum feasible assist.';
  }
  if (r.includes('conflict')) {
    return 'Prioritizing grid ramp stability over reserve target.';
  }
  return 'Balancing solar PV, battery storage, and simulated grid exchange.';
}

export function buildStoryHeadline(step: StepRow): {
  title: string;
  detail: string;
  tone: 'sun' | 'calm' | 'backup' | 'alert';
} {
  if (step.degraded_mode) {
    return {
      title: 'Safety fallback active — protecting the microgrid',
      detail: 'Unusual or stale sensor readings were detected, so cautious dispatch is active until health recovers.',
      tone: 'alert',
    };
  }
  const solarShare =
    step.load_w > 1 ? Math.min(100, Math.round((step.pv_w / step.load_w) * 100)) : 100;

  if (step.pv_w > step.load_w + 5) {
    const surplus = Math.round(step.pv_w - step.load_w);
    if (step.applied_b_w < -2) {
      return {
        title: `Solar surplus — storing ${Math.round(Math.abs(step.applied_b_w))} W in battery`,
        detail: `Rooftop solar covers 100% of building demand with ${surplus} W extra being banked for later.`,
        tone: 'sun',
      };
    }
    return {
      title: `Solar surplus — exporting ${Math.round(Math.abs(step.grid_w))} W (simulated)`,
      detail: 'PV generation exceeds current building demand; net surplus flows to the simulated grid tie.',
      tone: 'sun',
    };
  }

  if (step.applied_b_w > 5) {
    return {
      title: `Battery assisting with ${Math.round(step.applied_b_w)} W to steady the grid`,
      detail: `Solar covers ${solarShare}% of demand while storage absorbs the sudden change smoothly.`,
      tone: 'backup',
    };
  }

  if (step.applied_b_w < -5) {
    return {
      title: `Charging battery with ${Math.round(Math.abs(step.applied_b_w))} W for upcoming ramps`,
      detail: `Solar covers ${solarShare}% of demand while the battery builds headroom against projected changes.`,
      tone: 'calm',
    };
  }

  if (step.deficit_detected) {
    return {
      title: 'Upcoming demand gap detected in the next 15 minutes',
      detail: `Forecast anticipates a ${Math.round(step.deficit_peak_w)} W peak deficit — holding reserve capacity ready.`,
      tone: 'backup',
    };
  }

  return {
    title: `Steady and balanced — solar covers ${solarShare}% of demand`,
    detail:
      step.grid_w > 1
        ? `Simulated grid smoothly supplies the remaining ${Math.round(step.grid_w)} W within the ramp limit.`
        : 'Building demand, storage, and simulated grid exchange are balanced within limits.',
    tone: 'calm',
  };
}
