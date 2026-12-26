import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { CheckCircle2, Clock, Zap, AlertTriangle, ShieldCheck } from 'lucide-react';
import { getChartPalette } from '../services/chartTheme';
import { ChartFrame, EmptyState, KPICard, SectionHeader } from '../components/UI';
import type { StepRow } from '../services/types';

interface Props {
  steps: StepRow[];
  metrics: any;
  dark: boolean;
  activeRunId: string | null;
  availableRunIds: string[];
  onSelectRun: (runId: string) => void;
}

export const DemandResponsePage: React.FC<Props> = ({
  steps,
  metrics,
  dark,
  activeRunId,
  availableRunIds,
  onSelectRun,
}) => {
  const cp = getChartPalette(dark);
  const dr = metrics?.demand_response;
  const drCandidates = ['dr_demo_flexible_pump_beneficial', 'dr_demo_flexible_pump_no_benefit'].filter((id) =>
    availableRunIds.includes(id)
  );
  if (!steps.length) {
    return (
      <EmptyState
        title="No demand-response trace loaded"
        message="Run `flexible_pump_beneficial` or `flexible_pump_no_benefit` in the Simulator to inspect predictive deficit detection and flexible task scheduling."
      />
    );
  }

  const data = steps.map((r) => ({
    step: r.step,
    deficitW: r.deficit_peak_w,
    flexW: r.flexible_load_w,
    deferred: r.deferred_tasks ? 15 : 0,
  }));
  const hasAnySignal = data.some((d) => d.deficitW > 0 || d.flexW > 0 || d.deferred > 0);

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Predictive Deficit & Flexible Scheduling"
        title="Demand Response Console"
        subtitle="Illustrative flexible tasks (e.g., 30 W / 60 Wh pump) are explicitly labelled illustrative — not measured appliance telemetry."
      />

      {(!dr || !hasAnySignal) && (
        <div className="panel p-4 border-l-4 border-l-amber-500 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs">
            <div className="font-display font-semibold text-amber-400">
              No DR tasks or forecast deficits in run <span className="font-mono">{activeRunId}</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Load a real DR scenario below to inspect flexible task shifting and deadline scheduling:
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {drCandidates.map((id) => (
              <button
                key={id}
                onClick={() => onSelectRun(id)}
                className="px-3 py-1.5 rounded-md text-[11px] font-mono bg-amber-500/20 border border-amber-500/40 text-amber-400 hover:bg-amber-500/30 transition"
              >
                Open {id.replace('dr_demo_', '')}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <KPICard label="Tasks Completed" value={dr ? `${dr.completed_count}/${dr.task_count}` : '0/0'} icon={CheckCircle2} tone="green" />
        <KPICard label="Deadline Misses" value={String(dr?.missed_deadline_count ?? 0)} icon={AlertTriangle} tone={(dr?.missed_deadline_count ?? 0) > 0 ? 'rose' : 'green'} />
        <KPICard label="Energy Shifted" value={(dr?.shifted_energy_wh ?? 0).toFixed(1)} unit="Wh" icon={Zap} tone="amber" />
        <KPICard label="Mean Start Delay" value={(dr?.mean_start_delay_min ?? 0).toFixed(1)} unit="min" icon={Clock} tone="cyan" />
        <KPICard label="Unserved Crit." value={(metrics?.critical_interrupted_wh ?? 0).toFixed(2)} unit="Wh" icon={ShieldCheck} tone={(metrics?.critical_interrupted_wh ?? 0) > 0 ? 'rose' : 'green'} />
      </div>

      <ChartFrame
        title="Projected Deficit & Flexible-Load Service Timeline"
        subtitle={`Run: ${activeRunId ?? 'none'} · Deferral flag plotted at 15 W marker for visibility`}
        source="Illustrative DR Scheduler"
        runStatus={activeRunId ? 'LOADED' : 'IDLE'}
        height={290}
      >
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
            <XAxis dataKey="step" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: cp.label }} />
            <YAxis tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={54} domain={[0, hasAnySignal ? 'auto' : 50]} label={{ value: 'Power (W)', angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.label }} />
            <Tooltip contentStyle={cp.tooltipStyle} cursor={cp.cursorStyle} />
            <Legend verticalAlign="top" height={24} wrapperStyle={{ ...cp.legendStyle, paddingTop: 0 }} />
            <Area type="monotone" dataKey="deficitW" name="Projected Deficit Peak (W)" stroke={cp.danger} fill={cp.danger} fillOpacity={0.18} isAnimationActive={false} />
            <Area type="stepAfter" dataKey="flexW" name="Active Flexible Load (W)" stroke={cp.battery} fill={cp.battery} fillOpacity={0.28} isAnimationActive={false} />
            <Area type="stepAfter" dataKey="deferred" name="Task Deferred (flag)" stroke={cp.pv} fill={cp.pv} fillOpacity={0.2} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </ChartFrame>

      {dr?.tasks?.length > 0 && (
        <div className="panel p-4 overflow-x-auto">
          <h2 className="text-sm font-display font-semibold mb-3">Task Queue &amp; Scheduling Status</h2>
          <table className="w-full text-xs font-mono">
            <thead>
              <tr className="border-b border-slate-500/25 text-slate-400 text-left">
                <th className="py-2 pr-3">Task ID</th>
                <th className="py-2 pr-3">Priority</th>
                <th className="py-2 pr-3">Power / Energy</th>
                <th className="py-2 pr-3">Window (steps)</th>
                <th className="py-2 pr-3">Service Progress</th>
                <th className="py-2 pr-3">Delay</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Origin</th>
              </tr>
            </thead>
            <tbody>
              {dr.tasks.map((t: any) => {
                const reqMin = t.power_w > 0 ? Math.max(1, Math.round((t.energy_wh / t.power_w) * 60)) : 1;
                const pct = Math.min(100, Math.round((t.active_minutes / reqMin) * 100));
                return (
                  <tr key={t.id} className="border-b border-slate-500/15 hover:bg-slate-500/5">
                    <td className="py-2.5 pr-3 font-semibold">{t.id}</td>
                    <td className="py-2.5 pr-3 capitalize">{t.priority}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{t.power_w} W / {t.energy_wh} Wh</td>
                    <td className="py-2.5 pr-3 tabular-nums">[{t.earliest_step}, {t.deadline_step}]</td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2">
                        <div className="w-20 h-1.5 rounded-full bg-slate-500/20 overflow-hidden">
                          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-[10px] tabular-nums">{t.active_minutes}m</span>
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">{t.start_delay_min} min</td>
                    <td className="py-2.5 pr-3">
                      {t.completed ? (
                        <span className="px-2 py-0.5 rounded border border-emerald-500/35 bg-emerald-500/15 text-emerald-400">COMPLETED</span>
                      ) : t.missed_deadline ? (
                        <span className="px-2 py-0.5 rounded border border-rose-500/35 bg-rose-500/15 text-rose-400">MISSED</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded border border-amber-500/35 bg-amber-500/15 text-amber-400">PENDING</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-400">{t.illustrative ? 'Illustrative' : 'Configured'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
