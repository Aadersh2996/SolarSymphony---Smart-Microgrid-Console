import React from 'react';
import {
  Sun,
  Zap,
  BatteryCharging,
  UtilityPole,
  ShieldAlert,
  Activity,
  ArrowRight,
  Sliders,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { KPICard, EmptyState } from '../components/UI';
import { MicrogridScene3D } from '../scene/MicrogridScene3D';
import type { NavPage, RunSummary, StepRow } from '../services/types';

interface Props {
  activeRun: RunSummary | null;
  steps: StepRow[];
  metrics: any;
  currentStepIdx: number;
  dark: boolean;
  reducedMotion: boolean;
  onNavigate: (p: NavPage) => void;
  onQuickLaunch: (scenario: string) => void;
}

export const OverviewPage: React.FC<Props> = ({
  activeRun,
  steps,
  metrics,
  currentStepIdx,
  dark,
  reducedMotion,
  onNavigate,
  onQuickLaunch,
}) => {
  const [selectedNode, setSelectedNode] = React.useState<string | null>(null);
  const step = steps[currentStepIdx] || steps[steps.length - 1] || null;
  const chartSlice = steps.slice(Math.max(0, currentStepIdx - 120), currentStepIdx + 1).map((r) => ({
    t: r.step,
    pv: r.pv_w,
    load: r.load_w,
    grid: r.grid_w,
    batt: r.applied_b_w,
  }));

  if (!activeRun || !step) {
    return (
      <div className="space-y-6">
        <div className="panel p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-widest text-amber-400 mb-2">
              SolarSymphony · Command Centre
            </div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Renewable Energy Forecasting &amp; Smart Grid Balancing
            </h1>
            <p className="text-sm text-slate-400 mt-2 max-w-2xl">
              Uncertainty-aware forecasting, predictive energy management, and coordinated control for a
              building-scale solar microgrid. Launch a historical replay or synthetic scenario to inspect
              real plant execution, energy flows, reserves, deficits, and fault recovery.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <button
              onClick={() => onQuickLaunch('cloud_ramp')}
              className="px-4 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 transition flex items-center gap-1.5"
            >
              Run Cloud-Ramp Scenario <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onNavigate('simulator')}
              className="px-4 py-2.5 rounded-lg border border-slate-500/30 text-xs font-medium hover:bg-slate-500/10 transition flex items-center gap-1.5"
            >
              <Sliders className="w-3.5 h-3.5" /> Open Simulator
            </button>
          </div>
        </div>
        <EmptyState
          title="No active or completed simulation selected"
          message="Choose a completed run from the top bar or launch a reproducible scenario. All values shown in SolarSymphony come strictly from live backend runs — no placeholder numbers."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <KPICard
          label="Solar PV"
          value={step.pv_w.toFixed(1)}
          unit="W"
          sub={`Fc h+1: ${step.pv_fc_h1_w.toFixed(1)} W`}
          icon={Sun}
          tone="amber"
        />
        <KPICard
          label="Building Load"
          value={step.load_w.toFixed(1)}
          unit="W"
          sub={`Flex: ${step.flexible_load_w.toFixed(1)} W`}
          icon={Zap}
          tone="sky"
        />
        <KPICard
          label="Net Demand"
          value={`${step.net_demand_w >= 0 ? '+' : ''}${step.net_demand_w.toFixed(1)}`}
          unit="W"
          sub="N = Load − PV"
          icon={Activity}
          tone="slate"
        />
        <KPICard
          label="Battery SOC"
          value={(step.soc_after * 100).toFixed(1)}
          unit="%"
          sub={`${step.battery_wh_after.toFixed(1)} Wh · B=${step.applied_b_w >= 0 ? '+' : ''}${step.applied_b_w.toFixed(0)}W`}
          icon={BatteryCharging}
          tone="green"
        />
        <KPICard
          label="Grid Exchange"
          value={`${step.grid_w >= 0 ? '+' : ''}${step.grid_w.toFixed(1)}`}
          unit="W"
          sub={step.grid_w > 0 ? 'Importing (Sim)' : step.grid_w < 0 ? 'Exporting (Sim)' : 'Balanced'}
          icon={UtilityPole}
          tone={step.grid_w > 0 ? 'cyan' : 'green'}
        />
        <KPICard
          label="System Health"
          value={step.degraded_mode ? 'DEGRADED' : 'NOMINAL'}
          sub={
            step.fault_flags
              ? `Flags: ${step.fault_flags}`
              : step.deficit_detected
              ? `Deficit risk: ${step.deficit_energy_wh.toFixed(1)} Wh`
              : 'All checks valid'
          }
          icon={ShieldAlert}
          tone={step.degraded_mode ? 'rose' : step.deficit_detected ? 'amber' : 'green'}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 h-[390px]">
          <MicrogridScene3D
            step={step}
            selectedNode={selectedNode}
            onSelectNode={setSelectedNode}
            dark={dark}
            reducedMotion={reducedMotion}
          />
        </div>

        <div className="xl:col-span-5 panel p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold">Recent Power Balance Window</h2>
              <p className="text-[11px] text-slate-400 font-mono">
                Run: {activeRun.run_id} · Step {step.step} · {step.controller}
              </p>
            </div>
            <button
              onClick={() => onNavigate('control')}
              className="text-[11px] font-mono text-cyan-400 hover:underline"
            >
              Details →
            </button>
          </div>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartSlice}>
                <CartesianGrid strokeDasharray="3 3" stroke={dark ? '#1e293b' : '#cbd5e1'} />
                <XAxis dataKey="t" tick={{ fontSize: 10 }} stroke="#64748b" />
                <YAxis tick={{ fontSize: 10 }} stroke="#64748b" unit="W" width={48} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: dark ? '#0d141f' : '#ffffff',
                    borderColor: dark ? '#334155' : '#cbd5e1',
                    fontSize: 11,
                  }}
                />
                <Area type="monotone" dataKey="pv" name="PV (W)" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.18} strokeWidth={1.6} isAnimationActive={false} />
                <Area type="monotone" dataKey="load" name="Load (W)" stroke="#38bdf8" fill="#38bdf8" fillOpacity={0.12} strokeWidth={1.6} isAnimationActive={false} />
                <Area type="monotone" dataKey="grid" name="Grid (W)" stroke="#22d3ee" fill="none" strokeWidth={1.5} strokeDasharray="4 2" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="panel-elevated p-3 text-xs grid grid-cols-2 gap-2 font-mono">
            <div>
              <span className="text-slate-400 block text-[10px] uppercase">Decision Reason</span>
              <span className="text-[11px] break-all">{step.reason}</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px] uppercase">Run Ramp Exceedance</span>
              <span>{metrics?.cumulative_ramp_exceedance_w?.toFixed(1) ?? '—'} W</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px] uppercase">Battery Throughput</span>
              <span>{metrics?.battery_throughput_wh?.toFixed(2) ?? '—'} Wh</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px] uppercase">Selected Node</span>
              <span className="capitalize">{selectedNode || 'Click 3D asset'}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
