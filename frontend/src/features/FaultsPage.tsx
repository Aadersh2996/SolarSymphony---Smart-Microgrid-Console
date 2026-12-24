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
import { ChartFrame, EmptyState } from '../components/UI';
import type { StepRow } from '../services/types';

interface Props {
  steps: StepRow[];
  metrics: any;
  events: any;
  dark: boolean;
  activeRunId: string | null;
  availableRunIds: string[];
  onSelectRun: (runId: string) => void;
}

export const FaultsPage: React.FC<Props> = ({
  steps,
  metrics,
  events,
  dark,
  activeRunId,
  availableRunIds,
  onSelectRun,
}) => {
  const faultCandidates = [
    'fault_fault_bias_stuck_stale_chkON',
    'fault_fault_missing_pv_chkON',
    'fault_genuine_cloud_vs_fault_chkON',
  ].filter((id) => availableRunIds.includes(id));

  if (!steps.length) {
    return (
      <EmptyState
        title="No reliability telemetry loaded"
        message="Launch `fault_bias_stuck_stale`, `fault_missing_pv`, or `genuine_cloud_vs_fault` in the Simulator to inspect validation, degraded mode, and hysteresis recovery."
      />
    );
  }

  const fd = metrics?.fault_detection;
  const chartData = steps.map((r) => ({
    step: r.step,
    degraded: r.degraded_mode ? 1 : 0,
    faultFlag: r.fault_flags ? 1 : 0,
    recovery: r.recovery_streak,
  }));
  const faultEvents = events?.fault_events || [];
  const hasAnyFault = chartData.some((d) => d.degraded > 0 || d.faultFlag > 0);
  const ttStyle = { backgroundColor: dark ? '#0d141f' : '#ffffff', borderColor: dark ? '#334155' : '#cbd5e1', fontSize: 11 };

  return (
    <div className="space-y-5">
      {!hasAnyFault && (
        <div className="panel p-4 border-l-4 border-l-cyan-500 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs">
            <div className="font-semibold text-cyan-400">
              All sensor checks nominal in run <span className="font-mono">{activeRunId}</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Zero faults or degraded steps occurred in this clean run. Switch to a fault-injection run below:
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {faultCandidates.map((id) => (
              <button
                key={id}
                onClick={() => onSelectRun(id)}
                className="px-3 py-1.5 rounded-md text-[11px] font-mono bg-cyan-500/20 border border-cyan-500/40 text-cyan-400 hover:bg-cyan-500/30 transition"
              >
                Open {id.replace('fault_fault_', '').replace('fault_', '')}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-6 gap-3 font-mono">
        <div className="panel p-3"><div className="text-[10px] uppercase text-slate-400">Degraded Steps</div><div className="text-lg font-semibold tabular-nums">{metrics?.degraded_steps ?? 0}</div></div>
        <div className="panel p-3"><div className="text-[10px] uppercase text-slate-400">Fallback Steps</div><div className="text-lg font-semibold tabular-nums">{metrics?.fallback_steps ?? 0}</div></div>
        <div className="panel p-3"><div className="text-[10px] uppercase text-slate-400">Detection Rate</div><div className="text-lg font-semibold tabular-nums">{fd?.detection_rate != null ? `${(fd.detection_rate * 100).toFixed(1)}%` : 'N/A'}</div></div>
        <div className="panel p-3"><div className="text-[10px] uppercase text-slate-400">False Alarm Rate</div><div className="text-lg font-semibold tabular-nums">{fd?.false_alarm_rate != null ? `${(fd.false_alarm_rate * 100).toFixed(2)}%` : 'N/A'}</div></div>
        <div className="panel p-3"><div className="text-[10px] uppercase text-slate-400">Cloud False Alarms</div><div className="text-lg font-semibold tabular-nums">{fd?.genuine_change_false_alarm_rate != null ? `${(fd.genuine_change_false_alarm_rate * 100).toFixed(2)}%` : 'N/A'}</div></div>
        <div className="panel p-3"><div className="text-[10px] uppercase text-slate-400">Mean Recovery</div><div className="text-lg font-semibold tabular-nums">{fd?.mean_recovery_time_steps != null ? `${fd.mean_recovery_time_steps} min` : '—'}</div></div>
      </div>

      <ChartFrame
        title="Degraded Mode, Fault Flags & Hysteresis Recovery Timeline"
        subtitle={`Run: ${activeRunId ?? 'none'} · Binary state indicators (0 = nominal, 1 = active)`}
        source="Fault Quality Monitor"
        runStatus={hasAnyFault ? 'FLAGS ACTIVE' : 'NOMINAL'}
        height={265}
      >
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={dark ? '#1e293b' : '#cbd5e1'} />
            <XAxis dataKey="step" tick={{ fontSize: 10 }} stroke="#64748b" label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: '#64748b' }} />
            <YAxis tick={{ fontSize: 10 }} stroke="#64748b" width={46} domain={[0, 1.2]} ticks={[0, 1]} label={{ value: 'State (0/1)', angle: -90, position: 'insideLeft', fontSize: 10, fill: '#64748b' }} />
            <Tooltip contentStyle={ttStyle} />
            <Legend wrapperStyle={{ fontSize: 10 }} />
            <Area type="stepAfter" dataKey="degraded" name="Degraded Mode (0/1)" stroke="#f43f5e" fill="#f43f5e" fillOpacity={0.25} isAnimationActive={false} />
            <Area type="stepAfter" dataKey="faultFlag" name="Active Flag (0/1)" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.25} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </ChartFrame>

      <div className="panel p-4 overflow-x-auto">
        <h2 className="text-sm font-semibold mb-2">State Transition Event Log ({faultEvents.length} events)</h2>
        {faultEvents.length === 0 ? (
          <p className="text-xs text-slate-400">No fault transitions recorded during this run. All required checks remained nominal.</p>
        ) : (
          <table className="w-full text-xs font-mono">
            <thead>
              <tr className="border-b border-slate-500/25 text-slate-400 text-left">
                <th className="py-1.5 pr-3">Step</th>
                <th className="py-1.5 pr-3">Timestamp UTC</th>
                <th className="py-1.5 pr-3">Transition</th>
                <th className="py-1.5 pr-3">Details / Flags</th>
              </tr>
            </thead>
            <tbody>
              {faultEvents.map((ev: any, idx: number) => (
                <tr key={idx} className="border-b border-slate-500/15">
                  <td className="py-1.5 pr-3 tabular-nums">{ev.step}</td>
                  <td className="py-1.5 pr-3">{String(ev.time_utc).slice(11, 19)}</td>
                  <td className="py-1.5 pr-3">
                    <span className={`px-2 py-0.5 rounded ${ev.event === 'enter_degraded' ? 'bg-rose-500/20 text-rose-400' : 'bg-emerald-500/20 text-emerald-400'}`}>
                      {ev.event}
                    </span>
                  </td>
                  <td className="py-1.5 pr-3 text-slate-400">{(ev.flags || []).join(', ') || `streak=${ev.streak}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
