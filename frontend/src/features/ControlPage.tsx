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
import { ChartFrame, EmptyState } from '../components/UI';
import type { RunSummary, StepRow } from '../services/types';

interface Props {
  activeRun: RunSummary | null;
  manifest: any;
  steps: StepRow[];
  metrics: any;
  dark: boolean;
}

export const ControlPage: React.FC<Props> = ({ activeRun, manifest, steps, metrics, dark }) => {
  if (!steps.length) {
    return (
      <EmptyState
        title="No control telemetry loaded"
        message="Select or launch a simulation run to inspect dispatch, energy, weather, and grid ramp charts."
      />
    );
  }

  const pc = manifest?.plant_config;
  const capWh = Number(pc?.capacity_wh ?? 500);
  const eMin = capWh * Number(pc?.min_soc ?? 0.15);
  const eMax = capWh * Number(pc?.max_soc ?? 0.85);
  const rampLim = metrics?.ramp_limit_w_per_step ?? Number(pc?.ramp_limit_w_per_min ?? 100);
  const srcLabel = activeRun?.mode === 'replay' ? 'NIST NZERTF Y2' : 'Synthetic Model';
  const statusLabel = activeRun?.status ?? 'completed';

  const hasIrr = steps.some((r) => r.irradiance_wm2 != null);
  const hasCloud = steps.some((r) => r.cloud_coverage_pct != null);
  const hasCum = steps.some((r) => r.cumulative_pv_wh != null);

  let runPv = 0;
  let runLd = 0;
  let runImp = 0;
  let runExp = 0;
  const dtH = Number(pc?.step_seconds ?? 60) / 3600;

  const data = steps.map((r) => {
    runPv += r.pv_w * dtH;
    runLd += r.load_w * dtH;
    if (r.grid_w > 0) runImp += r.grid_w * dtH;
    else runExp += -r.grid_w * dtH;
    return {
      step: r.step,
      pv: r.pv_w,
      load: r.load_w,
      net: r.net_demand_w,
      grid: r.grid_w,
      ramp: r.grid_ramp_w,
      req: r.requested_b_w,
      app: r.applied_b_w,
      socPct: r.soc_after * 100,
      e: r.battery_wh_after,
      resLow: eMin + r.discharge_reserve_wh,
      resHigh: eMax - r.charge_headroom_wh,
      irr: r.irradiance_wm2 ?? null,
      cloud: r.cloud_coverage_pct ?? null,
      cumPv: hasCum ? (r.cumulative_pv_wh ?? runPv) : Number(runPv.toFixed(2)),
      cumLoad: hasCum ? (r.cumulative_load_wh ?? runLd) : Number(runLd.toFixed(2)),
      cumImp: hasCum ? (r.cumulative_grid_import_wh ?? runImp) : Number(runImp.toFixed(2)),
      cumExp: hasCum ? (r.cumulative_grid_export_wh ?? runExp) : Number(runExp.toFixed(2)),
    };
  });

  const gridStroke = dark ? '#1e293b' : '#cbd5e1';
  const ttStyle = { backgroundColor: dark ? '#0d141f' : '#ffffff', borderColor: dark ? '#334155' : '#cbd5e1', fontSize: 11 };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 font-mono">
        <div className="panel p-3"><div className="text-[10px] uppercase text-slate-400">Cum. Ramp Exc.</div><div className="text-lg font-semibold tabular-nums">{metrics?.cumulative_ramp_exceedance_w?.toFixed(1) ?? '—'} W</div></div>
        <div className="panel p-3"><div className="text-[10px] uppercase text-slate-400">Ramp Violations</div><div className="text-lg font-semibold tabular-nums">{metrics?.ramp_violation_count ?? '—'}</div></div>
        <div className="panel p-3"><div className="text-[10px] uppercase text-slate-400">Battery Throughput</div><div className="text-lg font-semibold tabular-nums">{metrics?.battery_throughput_wh?.toFixed(2) ?? '—'} Wh</div></div>
        <div className="panel p-3"><div className="text-[10px] uppercase text-slate-400">Clipped Steps</div><div className="text-lg font-semibold tabular-nums">{metrics?.clipped_steps ?? 0}</div></div>
        <div className="panel p-3"><div className="text-[10px] uppercase text-slate-400">Reserve Conflicts</div><div className="text-lg font-semibold tabular-nums">{metrics?.reserve_conflict_steps ?? 0}</div></div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartFrame title="Solar Generation" subtitle="1-min PV output (W)" source={srcLabel} runStatus={statusLabel} height={225}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis dataKey="step" tick={{ fontSize: 10 }} stroke="#64748b" label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 10 }} stroke="#64748b" width={54} label={{ value: 'Power (W)', angle: -90, position: 'insideLeft', fontSize: 10, fill: '#64748b' }} />
              <Tooltip contentStyle={ttStyle} />
              <Area type="monotone" dataKey="pv" name="PV Power (W)" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.2} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartFrame>

        <ChartFrame title="Building Demand" subtitle="Total load including active flexible tasks (W)" source={srcLabel} runStatus={statusLabel} height={225}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis dataKey="step" tick={{ fontSize: 10 }} stroke="#64748b" label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 10 }} stroke="#64748b" width={54} label={{ value: 'Power (W)', angle: -90, position: 'insideLeft', fontSize: 10, fill: '#64748b' }} />
              <Tooltip contentStyle={ttStyle} />
              <Area type="monotone" dataKey="load" name="Load (W)" stroke="#0284c7" fill="#0284c7" fillOpacity={0.18} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartFrame>

        <ChartFrame
          title="Solar Irradiance"
          subtitle="Global horizontal irradiance (W/m²)"
          source={srcLabel}
          runStatus={statusLabel}
          height={225}
          emptyMessage={hasIrr ? undefined : 'Unavailable for this saved run — run a new scenario or replay to export irradiance_wm2.'}
        >
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis dataKey="step" tick={{ fontSize: 10 }} stroke="#64748b" label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 10 }} stroke="#64748b" width={56} label={{ value: 'W/m²', angle: -90, position: 'insideLeft', fontSize: 10, fill: '#64748b' }} />
              <Tooltip contentStyle={ttStyle} />
              <Area type="monotone" dataKey="irr" name="Irradiance (W/m²)" stroke="#eab308" fill="#eab308" fillOpacity={0.18} connectNulls={false} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartFrame>

        <ChartFrame
          title="Cloud Coverage"
          subtitle="Cloud sky cover fraction (%)"
          source={hasCloud ? 'Scenario Weather Model' : 'Unavailable'}
          runStatus={statusLabel}
          height={225}
          emptyMessage={hasCloud ? undefined : 'Unavailable — historical NIST NZERTF replay does not measure sky cloud coverage (%).'}
        >
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis dataKey="step" tick={{ fontSize: 10 }} stroke="#64748b" label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: '#64748b' }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} stroke="#64748b" width={52} label={{ value: 'Cover (%)', angle: -90, position: 'insideLeft', fontSize: 10, fill: '#64748b' }} />
              <Tooltip contentStyle={ttStyle} />
              <Area type="monotone" dataKey="cloud" name="Cloud Cover (%)" stroke="#64748b" fill="#64748b" fillOpacity={0.2} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartFrame>

        <ChartFrame title="Net Demand" subtitle="N = Load − PV (positive = deficit)" source="Calculated" runStatus={statusLabel} height={225}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis dataKey="step" tick={{ fontSize: 10 }} stroke="#64748b" label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 10 }} stroke="#64748b" width={54} label={{ value: 'Power (W)', angle: -90, position: 'insideLeft', fontSize: 10, fill: '#64748b' }} />
              <Tooltip contentStyle={ttStyle} />
              <ReferenceLine y={0} stroke="#64748b" />
              <Line type="monotone" dataKey="net" name="Net Demand (W)" stroke="#8b5cf6" dot={false} strokeWidth={1.6} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </ChartFrame>

        <ChartFrame title="Grid Exchange" subtitle="G = N − B (+import, −export, simulated)" source="Simulated Plant" runStatus={statusLabel} height={225}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis dataKey="step" tick={{ fontSize: 10 }} stroke="#64748b" label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 10 }} stroke="#64748b" width={54} label={{ value: 'Power (W)', angle: -90, position: 'insideLeft', fontSize: 10, fill: '#64748b' }} />
              <Tooltip contentStyle={ttStyle} />
              <ReferenceLine y={0} stroke="#64748b" />
              <Line type="monotone" dataKey="grid" name="Grid Power (W)" stroke="#0891b2" dot={false} strokeWidth={1.6} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </ChartFrame>

        <ChartFrame title="Battery Dispatch" subtitle="Requested vs applied B_t (B > 0 discharge)" source="Controller vs Plant" runStatus={statusLabel} height={235}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis dataKey="step" tick={{ fontSize: 10 }} stroke="#64748b" label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 10 }} stroke="#64748b" width={54} label={{ value: 'Power (W)', angle: -90, position: 'insideLeft', fontSize: 10, fill: '#64748b' }} />
              <Tooltip contentStyle={ttStyle} />
              <Legend wrapperStyle={{ fontSize: 10 }} />
              <ReferenceLine y={0} stroke="#64748b" />
              <Line type="stepAfter" dataKey="req" name="Requested B (W)" stroke="#f59e0b" dot={false} strokeDasharray="4 2" isAnimationActive={false} />
              <Line type="stepAfter" dataKey="app" name="Applied B (W)" stroke="#10b981" dot={false} strokeWidth={1.7} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </ChartFrame>

        <ChartFrame title="Battery State of Charge" subtitle="SOC (%) within operating bounds" source="Plant State" runStatus={statusLabel} height={235}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis dataKey="step" tick={{ fontSize: 10 }} stroke="#64748b" label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: '#64748b' }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} stroke="#64748b" width={52} label={{ value: 'SOC (%)', angle: -90, position: 'insideLeft', fontSize: 10, fill: '#64748b' }} />
              <Tooltip contentStyle={ttStyle} />
              <ReferenceLine y={Number(pc?.min_soc ?? 0.15) * 100} stroke="#f43f5e" strokeDasharray="3 3" />
              <ReferenceLine y={Number(pc?.max_soc ?? 0.85) * 100} stroke="#f43f5e" strokeDasharray="3 3" />
              <Area type="monotone" dataKey="socPct" name="SOC (%)" stroke="#10b981" fill="#10b981" fillOpacity={0.18} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartFrame>

        <ChartFrame title="Battery Energy & Reserve Band" subtitle={`Dynamic limits: ${eMin.toFixed(0)}–${eMax.toFixed(0)} Wh (${capWh.toFixed(0)} Wh cap)`} source="Plant + Reserve" runStatus={statusLabel} height={235}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis dataKey="step" tick={{ fontSize: 10 }} stroke="#64748b" label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: '#64748b' }} />
              <YAxis domain={[Math.max(0, eMin * 0.7), eMax * 1.08]} tick={{ fontSize: 10 }} stroke="#64748b" width={56} label={{ value: 'Energy (Wh)', angle: -90, position: 'insideLeft', fontSize: 10, fill: '#64748b' }} />
              <Tooltip contentStyle={ttStyle} />
              <Legend wrapperStyle={{ fontSize: 10 }} />
              <ReferenceLine y={eMin} stroke="#f43f5e" strokeDasharray="3 3" />
              <ReferenceLine y={eMax} stroke="#f43f5e" strokeDasharray="3 3" />
              <Line type="monotone" dataKey="resLow" name="Disch. Reserve (Wh)" stroke="#f59e0b" dot={false} strokeDasharray="3 2" isAnimationActive={false} />
              <Line type="monotone" dataKey="resHigh" name="Charge Headroom (Wh)" stroke="#0891b2" dot={false} strokeDasharray="3 2" isAnimationActive={false} />
              <Area type="monotone" dataKey="e" name="Stored Energy (Wh)" stroke="#10b981" fill="#10b981" fillOpacity={0.18} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartFrame>

        <ChartFrame title="Cumulative Energy" subtitle="Running Wh integral over simulation window" source={hasCum ? 'Telemetry Integral' : 'Derived from steps.csv'} runStatus={statusLabel} height={235}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis dataKey="step" tick={{ fontSize: 10 }} stroke="#64748b" label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 10 }} stroke="#64748b" width={56} label={{ value: 'Energy (Wh)', angle: -90, position: 'insideLeft', fontSize: 10, fill: '#64748b' }} />
              <Tooltip contentStyle={ttStyle} />
              <Legend wrapperStyle={{ fontSize: 10 }} />
              <Line type="monotone" dataKey="cumPv" name="PV (Wh)" stroke="#f59e0b" dot={false} strokeWidth={1.6} isAnimationActive={false} />
              <Line type="monotone" dataKey="cumLoad" name="Load (Wh)" stroke="#0284c7" dot={false} strokeWidth={1.6} isAnimationActive={false} />
              <Line type="monotone" dataKey="cumImp" name="Grid Import (Wh)" stroke="#f43f5e" dot={false} strokeWidth={1.4} isAnimationActive={false} />
              <Line type="monotone" dataKey="cumExp" name="Grid Export (Wh)" stroke="#10b981" dot={false} strokeWidth={1.4} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </ChartFrame>
      </div>

      <ChartFrame title="Grid Exchange Ramp vs Configured Limit" subtitle={`±${rampLim} W/min assumption`} source="Simulated Plant" runStatus={statusLabel} height={225}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
            <XAxis dataKey="step" tick={{ fontSize: 10 }} stroke="#64748b" label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: '#64748b' }} />
            <YAxis tick={{ fontSize: 10 }} stroke="#64748b" width={58} label={{ value: 'W/min', angle: -90, position: 'insideLeft', fontSize: 10, fill: '#64748b' }} />
            <Tooltip contentStyle={ttStyle} />
            <ReferenceLine y={rampLim} stroke="#f43f5e" strokeDasharray="4 2" />
            <ReferenceLine y={-rampLim} stroke="#f43f5e" strokeDasharray="4 2" />
            <Line type="monotone" dataKey="ramp" name="1-Min Grid Ramp (W/min)" stroke="#0891b2" dot={false} strokeWidth={1.5} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </ChartFrame>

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
