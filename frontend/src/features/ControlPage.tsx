import React from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';
import { EmptyState } from '../components/UI';
import type { StepRow } from '../services/types';

interface Props {
  steps: StepRow[];
  metrics: any;
  dark: boolean;
}

export const ControlPage: React.FC<Props> = ({ steps, metrics, dark }) => {
  if (!steps.length) {
    return (
      <EmptyState
        title="No control telemetry loaded"
        message="Select or launch a simulation run to inspect requested vs applied battery dispatch, reserve bands, and grid ramp limits."
      />
    );
  }

  const data = steps.map((r) => ({
    step: r.step,
    req: r.requested_b_w,
    app: r.applied_b_w,
    grid: r.grid_w,
    ramp: r.grid_ramp_w,
    e: r.battery_wh_after,
    resLow: 75 + r.discharge_reserve_wh,
    resHigh: 425 - r.charge_headroom_wh,
  }));

  const rampLim = metrics?.ramp_limit_w_per_step ?? 100;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 font-mono">
        <div className="panel p-3">
          <div className="text-[10px] uppercase text-slate-400">Cum. Ramp Exc.</div>
          <div className="text-lg font-semibold tabular-nums">{metrics?.cumulative_ramp_exceedance_w?.toFixed(1) ?? '—'} W</div>
        </div>
        <div className="panel p-3">
          <div className="text-[10px] uppercase text-slate-400">Ramp Violations</div>
          <div className="text-lg font-semibold tabular-nums">{metrics?.ramp_violation_count ?? '—'}</div>
        </div>
        <div className="panel p-3">
          <div className="text-[10px] uppercase text-slate-400">Battery Throughput</div>
          <div className="text-lg font-semibold tabular-nums">{metrics?.battery_throughput_wh?.toFixed(2) ?? '—'} Wh</div>
        </div>
        <div className="panel p-3">
          <div className="text-[10px] uppercase text-slate-400">Clipped Steps</div>
          <div className="text-lg font-semibold tabular-nums">{metrics?.clipped_steps ?? 0}</div>
        </div>
        <div className="panel p-3">
          <div className="text-[10px] uppercase text-slate-400">Reserve Conflicts</div>
          <div className="text-lg font-semibold tabular-nums">{metrics?.reserve_conflict_steps ?? 0}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="panel p-4">
          <h2 className="text-sm font-semibold mb-2">Requested vs Applied Battery Power (B &gt; 0 Discharge)</h2>
          <div className="h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data}>
                <CartesianGrid strokeDasharray="3 3" stroke={dark ? '#1e293b' : '#cbd5e1'} />
                <XAxis dataKey="step" tick={{ fontSize: 10 }} stroke="#64748b" />
                <YAxis tick={{ fontSize: 10 }} stroke="#64748b" unit="W" width={50} />
                <Tooltip contentStyle={{ backgroundColor: dark ? '#0d141f' : '#ffffff', fontSize: 11 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <ReferenceLine y={0} stroke="#64748b" />
                <Line type="stepAfter" dataKey="req" name="Requested B (W)" stroke="#f59e0b" dot={false} strokeDasharray="4 2" isAnimationActive={false} />
                <Line type="stepAfter" dataKey="app" name="Applied B (W)" stroke="#10b981" dot={false} strokeWidth={1.7} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel p-4">
          <h2 className="text-sm font-semibold mb-2">Battery Energy &amp; Adaptive Reserve Band (Wh)</h2>
          <div className="h-[250px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data}>
                <CartesianGrid strokeDasharray="3 3" stroke={dark ? '#1e293b' : '#cbd5e1'} />
                <XAxis dataKey="step" tick={{ fontSize: 10 }} stroke="#64748b" />
                <YAxis domain={[50, 450]} tick={{ fontSize: 10 }} stroke="#64748b" unit="Wh" width={54} />
                <Tooltip contentStyle={{ backgroundColor: dark ? '#0d141f' : '#ffffff', fontSize: 11 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <ReferenceLine y={75} stroke="#f43f5e" strokeDasharray="3 3" label={{ value: 'E_min 15%', fontSize: 10, fill: '#f43f5e' }} />
                <ReferenceLine y={425} stroke="#f43f5e" strokeDasharray="3 3" label={{ value: 'E_max 85%', fontSize: 10, fill: '#f43f5e' }} />
                <Line type="monotone" dataKey="resLow" name="Disch. Reserve (Wh)" stroke="#f59e0b" dot={false} strokeDasharray="3 2" isAnimationActive={false} />
                <Line type="monotone" dataKey="resHigh" name="Charge Headroom (Wh)" stroke="#22d3ee" dot={false} strokeDasharray="3 2" isAnimationActive={false} />
                <Area type="monotone" dataKey="e" name="Stored Energy (Wh)" stroke="#10b981" fill="#10b981" fillOpacity={0.18} strokeWidth={1.8} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="panel p-4">
        <h2 className="text-sm font-semibold mb-2">Grid Exchange Ramp vs Configured Limit (±{rampLim} W/min assumption)</h2>
        <div className="h-[220px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke={dark ? '#1e293b' : '#cbd5e1'} />
              <XAxis dataKey="step" tick={{ fontSize: 10 }} stroke="#64748b" />
              <YAxis tick={{ fontSize: 10 }} stroke="#64748b" unit="W" width={54} />
              <Tooltip contentStyle={{ backgroundColor: dark ? '#0d141f' : '#ffffff', fontSize: 11 }} />
              <ReferenceLine y={rampLim} stroke="#f43f5e" strokeDasharray="4 2" />
              <ReferenceLine y={-rampLim} stroke="#f43f5e" strokeDasharray="4 2" />
              <Line type="monotone" dataKey="ramp" name="1-Min Grid Ramp (W/min)" stroke="#22d3ee" dot={false} strokeWidth={1.5} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="panel p-4 overflow-x-auto">
        <h2 className="text-sm font-semibold mb-2">Decision Audit Log (Recent 18 Steps)</h2>
        <table className="w-full text-[11px] font-mono">
          <thead>
            <tr className="border-b border-slate-500/25 text-slate-400 text-left">
              <th className="py-1.5 pr-3">Step</th>
              <th className="py-1.5 pr-3">Req B (W)</th>
              <th className="py-1.5 pr-3">App B (W)</th>
              <th className="py-1.5 pr-3">Grid (W)</th>
              <th className="py-1.5 pr-3">Status</th>
              <th className="py-1.5 pr-3">Reason</th>
            </tr>
          </thead>
          <tbody>
            {steps.slice(-18).reverse().map((r) => (
              <tr key={r.step} className="border-b border-slate-500/10">
                <td className="py-1.5 pr-3 tabular-nums">{r.step}</td>
                <td className="py-1.5 pr-3 tabular-nums">{r.requested_b_w.toFixed(1)}</td>
                <td className="py-1.5 pr-3 tabular-nums">{r.applied_b_w.toFixed(1)}</td>
                <td className="py-1.5 pr-3 tabular-nums">{r.grid_w.toFixed(1)}</td>
                <td className="py-1.5 pr-3">{r.status}</td>
                <td className="py-1.5 pr-3 text-slate-400">{r.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
