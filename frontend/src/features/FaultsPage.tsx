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
  events: any;
  dark: boolean;
}

export const FaultsPage: React.FC<Props> = ({ steps, metrics, events, dark }) => {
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

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3 font-mono">
        <div className="panel p-3">
          <div className="text-[10px] uppercase text-slate-400">Degraded Steps</div>
          <div className="text-lg font-semibold tabular-nums">{metrics?.degraded_steps ?? 0}</div>
        </div>
        <div className="panel p-3">
          <div className="text-[10px] uppercase text-slate-400">Fallback Steps</div>
          <div className="text-lg font-semibold tabular-nums">{metrics?.fallback_steps ?? 0}</div>
        </div>
        <div className="panel p-3">
          <div className="text-[10px] uppercase text-slate-400">Detection Rate</div>
          <div className="text-lg font-semibold tabular-nums">
            {fd?.detection_rate != null ? `${(fd.detection_rate * 100).toFixed(1)}%` : 'N/A'}
          </div>
        </div>
        <div className="panel p-3">
          <div className="text-[10px] uppercase text-slate-400">False Alarm Rate</div>
          <div className="text-lg font-semibold tabular-nums">
            {fd?.false_alarm_rate != null ? `${(fd.false_alarm_rate * 100).toFixed(2)}%` : 'N/A'}
          </div>
        </div>
        <div className="panel p-3">
          <div className="text-[10px] uppercase text-slate-400">Cloud False Alarms</div>
          <div className="text-lg font-semibold tabular-nums">
            {fd?.genuine_change_false_alarm_rate != null ? `${(fd.genuine_change_false_alarm_rate * 100).toFixed(2)}%` : 'N/A'}
          </div>
        </div>
        <div className="panel p-3">
          <div className="text-[10px] uppercase text-slate-400">Mean Recovery</div>
          <div className="text-lg font-semibold tabular-nums">
            {fd?.mean_recovery_time_steps != null ? `${fd.mean_recovery_time_steps} min` : '—'}
          </div>
        </div>
      </div>

      <div className="panel p-4">
        <h2 className="text-sm font-semibold mb-2">Degraded Mode, Fault Flags &amp; Hysteresis Recovery Timeline</h2>
        <div className="h-[240px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke={dark ? '#1e293b' : '#cbd5e1'} />
              <XAxis dataKey="step" tick={{ fontSize: 10 }} stroke="#64748b" />
              <YAxis tick={{ fontSize: 10 }} stroke="#64748b" width={40} />
              <Tooltip contentStyle={{ backgroundColor: dark ? '#0d141f' : '#ffffff', fontSize: 11 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Area type="stepAfter" dataKey="degraded" name="Degraded Mode (0/1)" stroke="#f43f5e" fill="#f43f5e" fillOpacity={0.25} isAnimationActive={false} />
              <Area type="stepAfter" dataKey="faultFlag" name="Active Flag (0/1)" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.25} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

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
