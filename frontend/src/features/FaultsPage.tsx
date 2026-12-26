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
import { ShieldAlert, ShieldCheck, Activity, RotateCcw, Radio, Zap } from 'lucide-react';
import { getChartPalette } from '../services/chartTheme';
import { ChartFrame, EmptyState, KPICard, SectionHeader } from '../components/UI';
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
  const cp = getChartPalette(dark);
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
  const pvIssues = steps.filter((s) => (s.fault_flags || '').toLowerCase().includes('pv')).length;
  const staleIssues = steps.filter((s) => (s.fault_flags || '').toLowerCase().includes('stale')).length;
  const stuckIssues = steps.filter((s) => (s.fault_flags || '').toLowerCase().includes('stuck')).length;

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Reliability & Degraded-Mode Protection"
        title="Fault & Sensor Quality Monitor"
        subtitle="Deterministic range/freshness/stuck-value validation with hysteresis recovery and safe fallback dispatch."
        right={
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[10px] font-mono font-semibold ${
              hasAnyFault
                ? 'border-rose-500/40 bg-rose-500/15 text-rose-400'
                : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
            }`}
          >
            {hasAnyFault ? <ShieldAlert className="w-3.5 h-3.5" /> : <ShieldCheck className="w-3.5 h-3.5" />}
            {hasAnyFault ? 'DEGRADED EVENTS DETECTED' : 'ALL SENSORS NOMINAL'}
          </span>
        }
      />

      {!hasAnyFault && (
        <div className="panel p-4 border-l-4 border-l-cyan-500 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs">
            <div className="font-display font-semibold text-cyan-400">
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

      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        <KPICard label="Degraded Steps" value={String(metrics?.degraded_steps ?? 0)} icon={ShieldAlert} tone={(metrics?.degraded_steps ?? 0) > 0 ? 'rose' : 'green'} />
        <KPICard label="Fallback Steps" value={String(metrics?.fallback_steps ?? 0)} icon={Zap} tone={(metrics?.fallback_steps ?? 0) > 0 ? 'amber' : 'slate'} />
        <KPICard label="Detection Rate" value={fd?.detection_rate != null ? `${(fd.detection_rate * 100).toFixed(1)}` : 'N/A'} unit={fd?.detection_rate != null ? '%' : undefined} icon={Radio} tone="cyan" />
        <KPICard label="False Alarm Rate" value={fd?.false_alarm_rate != null ? `${(fd.false_alarm_rate * 100).toFixed(2)}` : 'N/A'} unit={fd?.false_alarm_rate != null ? '%' : undefined} icon={Activity} tone="sky" />
        <KPICard label="Cloud False Alarms" value={fd?.genuine_change_false_alarm_rate != null ? `${(fd.genuine_change_false_alarm_rate * 100).toFixed(2)}` : 'N/A'} unit={fd?.genuine_change_false_alarm_rate != null ? '%' : undefined} icon={ShieldCheck} tone="green" />
        <KPICard label="Mean Recovery" value={fd?.mean_recovery_time_steps != null ? `${fd.mean_recovery_time_steps}` : '—'} unit={fd?.mean_recovery_time_steps != null ? 'min' : undefined} icon={RotateCcw} tone="slate" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs font-mono">
        {[
          { label: 'PV Channel Flags', cnt: pvIssues },
          { label: 'Stale Timestamp Flags', cnt: staleIssues },
          { label: 'Stuck Sensor Flags', cnt: stuckIssues },
        ].map((ch) => (
          <div key={ch.label} className="panel p-3.5 flex items-center justify-between">
            <span className="text-slate-400">{ch.label}</span>
            <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${ch.cnt > 0 ? 'border-amber-500/35 bg-amber-500/15 text-amber-400' : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-400'}`}>
              {ch.cnt > 0 ? `${ch.cnt} flagged` : 'NOMINAL'}
            </span>
          </div>
        ))}
      </div>

      <ChartFrame
        title="Degraded Mode, Fault Flags & Hysteresis Recovery Timeline"
        subtitle={`Run: ${activeRunId ?? 'none'} · Binary state indicators (0 = nominal, 1 = active)`}
        source="Fault Quality Monitor"
        runStatus={hasAnyFault ? 'FLAGS ACTIVE' : 'NOMINAL'}
        height={270}
      >
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
            <XAxis dataKey="step" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: cp.label }} />
            <YAxis tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={46} domain={[0, 1.2]} ticks={[0, 1]} label={{ value: 'State (0/1)', angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.label }} />
            <Tooltip contentStyle={cp.tooltipStyle} cursor={cp.cursorStyle} />
            <Legend verticalAlign="top" height={24} wrapperStyle={{ ...cp.legendStyle, paddingTop: 0 }} />
            <Area type="stepAfter" dataKey="degraded" name="Degraded Mode (0/1)" stroke={cp.danger} fill={cp.danger} fillOpacity={0.24} isAnimationActive={false} />
            <Area type="stepAfter" dataKey="faultFlag" name="Active Flag (0/1)" stroke={cp.pv} fill={cp.pv} fillOpacity={0.22} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </ChartFrame>

      <div className="panel p-4 overflow-x-auto">
        <h2 className="text-sm font-display font-semibold mb-2">State Transition Event Log ({faultEvents.length} events)</h2>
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
                <tr key={idx} className="border-b border-slate-500/15 hover:bg-slate-500/5">
                  <td className="py-2 pr-3 tabular-nums">{ev.step}</td>
                  <td className="py-2 pr-3">{String(ev.time_utc).slice(11, 19)}</td>
                  <td className="py-2 pr-3">
                    <span className={`px-2 py-0.5 rounded border ${ev.event === 'enter_degraded' ? 'border-rose-500/35 bg-rose-500/15 text-rose-400' : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-400'}`}>
                      {ev.event}
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-slate-400">{(ev.flags || []).join(', ') || `streak=${ev.streak}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
