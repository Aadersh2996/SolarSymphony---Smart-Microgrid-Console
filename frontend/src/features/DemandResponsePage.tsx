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
import { EmptyState } from '../components/UI';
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
    <div className="space-y-5">
      {(!dr || !hasAnySignal) && (
        <div className="panel p-4 border-l-4 border-l-amber-500 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs">
            <div className="font-semibold text-amber-400">
              No DR tasks or forecast deficits in run <span className="font-mono">{activeRunId}</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              This run was executed with flexible-load scheduling disabled (`enable_dr=false`) or without a binding grid import cap, so both series are flat at 0 W. Load a real DR scenario below:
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
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 font-mono">
        <div className="panel p-3">
          <div className="text-[10px] uppercase text-slate-400">Tasks Completed</div>
          <div className="text-lg font-semibold tabular-nums">
            {dr ? `${dr.completed_count} / ${dr.task_count}` : '0 / 0'}
          </div>
        </div>
        <div className="panel p-3">
          <div className="text-[10px] uppercase text-slate-400">Deadline Misses</div>
          <div className="text-lg font-semibold tabular-nums">{dr?.missed_deadline_count ?? 0}</div>
        </div>
        <div className="panel p-3">
          <div className="text-[10px] uppercase text-slate-400">Energy Shifted</div>
          <div className="text-lg font-semibold tabular-nums">{dr?.shifted_energy_wh?.toFixed(1) ?? '0.0'} Wh</div>
        </div>
        <div className="panel p-3">
          <div className="text-[10px] uppercase text-slate-400">Mean Start Delay</div>
          <div className="text-lg font-semibold tabular-nums">{dr?.mean_start_delay_min?.toFixed(1) ?? '0.0'} min</div>
        </div>
        <div className="panel p-3">
          <div className="text-[10px] uppercase text-slate-400">Unserved Crit. Load</div>
          <div className="text-lg font-semibold tabular-nums">{metrics?.critical_interrupted_wh?.toFixed(2) ?? '0.00'} Wh</div>
        </div>
      </div>

      <div className="panel p-4">
        <h2 className="text-sm font-semibold mb-2">Projected Deficit &amp; Flexible-Load Service Timeline</h2>
        <p className="text-[11px] text-slate-400 mb-3">
          Illustrative tasks (e.g., 30 W / 60 Wh water pump) are explicitly labelled illustrative — not measured appliance telemetry.
        </p>
        <div className="h-[260px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke={dark ? '#1e293b' : '#cbd5e1'} />
              <XAxis dataKey="step" tick={{ fontSize: 10 }} stroke="#64748b" />
              <YAxis tick={{ fontSize: 10 }} stroke="#64748b" unit="W" width={54} domain={[0, hasAnySignal ? 'auto' : 50]} />
              <Tooltip contentStyle={{ backgroundColor: dark ? '#0d141f' : '#ffffff', fontSize: 11 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Area type="monotone" dataKey="deficitW" name="Projected Deficit Peak (W)" stroke="#f43f5e" fill="#f43f5e" fillOpacity={0.18} isAnimationActive={false} />
              <Area type="stepAfter" dataKey="flexW" name="Active Flexible Load (W)" stroke="#10b981" fill="#10b981" fillOpacity={0.3} isAnimationActive={false} />
              <Area type="stepAfter" dataKey="deferred" name="Task Deferred (flag)" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.22} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {dr?.tasks?.length > 0 && (
        <div className="panel p-4 overflow-x-auto">
          <h2 className="text-sm font-semibold mb-3">Task Queue &amp; Scheduling Status</h2>
          <table className="w-full text-xs font-mono">
            <thead>
              <tr className="border-b border-slate-500/25 text-slate-400 text-left">
                <th className="py-2 pr-3">Task ID</th>
                <th className="py-2 pr-3">Priority</th>
                <th className="py-2 pr-3">Power / Energy</th>
                <th className="py-2 pr-3">Window (steps)</th>
                <th className="py-2 pr-3">Active Min</th>
                <th className="py-2 pr-3">Delay</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Origin</th>
              </tr>
            </thead>
            <tbody>
              {dr.tasks.map((t: any) => (
                <tr key={t.id} className="border-b border-slate-500/15">
                  <td className="py-2 pr-3 font-semibold">{t.id}</td>
                  <td className="py-2 pr-3 capitalize">{t.priority}</td>
                  <td className="py-2 pr-3 tabular-nums">{t.power_w} W / {t.energy_wh} Wh</td>
                  <td className="py-2 pr-3 tabular-nums">[{t.earliest_step}, {t.deadline_step}]</td>
                  <td className="py-2 pr-3 tabular-nums">{t.active_minutes}</td>
                  <td className="py-2 pr-3 tabular-nums">{t.start_delay_min} min</td>
                  <td className="py-2 pr-3">
                    {t.completed ? (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400">COMPLETED</span>
                    ) : t.missed_deadline ? (
                      <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-400">MISSED</span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-400">PENDING</span>
                    )}
                  </td>
                  <td className="py-2 pr-3 text-slate-400">{t.illustrative ? 'Illustrative' : 'Configured'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
