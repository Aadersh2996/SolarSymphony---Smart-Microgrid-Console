import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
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
import { getChartPalette } from '../services/chartTheme';
import { ChartFrame, EmptyState, SectionHeader } from '../components/UI';
import type { RunSummary, StepRow } from '../services/types';

interface Props {
  activeRun: RunSummary | null;
  manifest: any;
  steps: StepRow[];
  metrics: any;
  dark: boolean;
}

type ChartTab = 'all' | 'power' | 'battery' | 'energy';

function SocRingGauge({ socPct, stateLabel, color }: { socPct: number; stateLabel: string; color: string }) {
  const r = 34;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - Math.max(0, Math.min(100, socPct)) / 100);
  return (
    <div className="flex items-center gap-3">
      <svg width="84" height="84" viewBox="0 0 84 84" className="shrink-0">
        <circle cx="42" cy="42" r={r} fill="none" stroke="rgba(100,116,139,0.22)" strokeWidth="7" />
        <circle
          cx="42"
          cy="42"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          transform="rotate(-90 42 42)"
          style={{ transition: 'stroke-dashoffset 0.5s cubic-bezier(0.22,1,0.36,1)' }}
        />
        <text x="42" y="40" textAnchor="middle" fill="currentColor" fontSize="14" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          {socPct.toFixed(0)}%
        </text>
        <text x="42" y="54" textAnchor="middle" fill={color} fontSize="8.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          {stateLabel}
        </text>
      </svg>
    </div>
  );
}

export const ControlPage: React.FC<Props> = ({ activeRun, manifest, steps, metrics, dark }) => {
  const [tab, setTab] = useState<ChartTab>('all');
  const cp = getChartPalette(dark);

  const reasonCounts = useMemo(() => {
    const m: Record<string, number> = {};
    steps.forEach((s) => {
      const k = s.reason || 'unknown';
      m[k] = (m[k] || 0) + 1;
    });
    return Object.entries(m)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
  }, [steps]);

  if (!steps.length) {
    return (
      <EmptyState
        title="No control telemetry loaded"
        message="Select or launch a simulation run to inspect dispatch, energy, weather, and grid ramp charts."
      />
    );
  }

  const last = steps[steps.length - 1];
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

  const battLabel = last.applied_b_w > 1 ? 'DISCHG' : last.applied_b_w < -1 ? 'CHARGE' : 'IDLE';
  const battCol = last.soc_after < 0.22 ? cp.danger : last.applied_b_w < -1 ? cp.gridPower : cp.battery;
  const showPower = tab === 'all' || tab === 'power';
  const showBatt = tab === 'all' || tab === 'battery';
  const showEnergy = tab === 'all' || tab === 'energy';

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Dispatch & Plant Telemetry"
        title="Energy Control Console"
        subtitle={`Controller: ${activeRun?.controller ?? '—'} · Bounds ${eMin.toFixed(0)}–${eMax.toFixed(0)} Wh (${capWh.toFixed(0)} Wh cap) · Ramp ±${rampLim} W/min`}
        right={
          <div className="flex items-center gap-1.5 flex-wrap">
            {([
              ['all', 'All 11 Charts'],
              ['power', 'Power & Weather'],
              ['battery', 'Battery & Reserves'],
              ['energy', 'Energy & Ramp'],
            ] as [ChartTab, string][]).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`px-2.5 py-1.5 rounded-md text-[11px] font-mono border transition ${
                  tab === id
                    ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400 font-semibold'
                    : 'ss-btn-ghost'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-4 panel p-4 flex items-center justify-between gap-4">
          <SocRingGauge socPct={last.soc_after * 100} stateLabel={battLabel} color={battCol} />
          <div className="min-w-0 flex-1 space-y-1 font-mono text-[11px]">
            <div className="text-[10px] uppercase text-slate-400">Terminal Battery State</div>
            <div className="text-sm font-semibold tabular-nums">{last.battery_wh_after.toFixed(1)} Wh / {capWh.toFixed(0)} Wh</div>
            <div className="text-slate-400">Req {last.requested_b_w.toFixed(1)} W · App {last.applied_b_w.toFixed(1)} W</div>
            <div className="text-slate-400">η_ch = {pc?.eta_charge ?? 0.95} · η_dis = {pc?.eta_discharge ?? 0.95}</div>
          </div>
        </div>

        <div className="lg:col-span-8 panel p-4 space-y-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 font-mono">
            <div className="panel-elevated p-2.5"><div className="text-[9.5px] uppercase text-slate-400">Cum. Ramp Exc.</div><div className="text-base font-semibold tabular-nums">{metrics?.cumulative_ramp_exceedance_w?.toFixed(1) ?? '—'} W</div></div>
            <div className="panel-elevated p-2.5"><div className="text-[9.5px] uppercase text-slate-400">Violations</div><div className="text-base font-semibold tabular-nums">{metrics?.ramp_violation_count ?? '—'}</div></div>
            <div className="panel-elevated p-2.5"><div className="text-[9.5px] uppercase text-slate-400">Throughput</div><div className="text-base font-semibold tabular-nums">{metrics?.battery_throughput_wh?.toFixed(1) ?? '—'} Wh</div></div>
            <div className="panel-elevated p-2.5"><div className="text-[9.5px] uppercase text-slate-400">Clipped</div><div className="text-base font-semibold tabular-nums">{metrics?.clipped_steps ?? 0}</div></div>
            <div className="panel-elevated p-2.5"><div className="text-[9.5px] uppercase text-slate-400">Conflicts</div><div className="text-base font-semibold tabular-nums">{metrics?.reserve_conflict_steps ?? 0}</div></div>
          </div>
          {reasonCounts.length > 0 && (
            <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
              {reasonCounts.map(([reason, cnt]) => (
                <span key={reason} className="px-2 py-0.5 rounded-full border border-slate-500/25 bg-slate-500/10">
                  {reason}: <strong>{((cnt / steps.length) * 100).toFixed(0)}%</strong>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {showPower && (
          <>
            <ChartFrame title="Solar Generation" subtitle="1-min PV output (W)" source={srcLabel} runStatus={statusLabel} height={225}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
                  <XAxis dataKey="step" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: cp.label }} />
                  <YAxis tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={54} label={{ value: 'Power (W)', angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.label }} />
                  <Tooltip contentStyle={cp.tooltipStyle} cursor={cp.cursorStyle} />
                  <Area type="monotone" dataKey="pv" name="PV Power (W)" stroke={cp.pv} fill={cp.pv} fillOpacity={0.2} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </ChartFrame>

            <ChartFrame title="Building Demand" subtitle="Total load including active flexible tasks (W)" source={srcLabel} runStatus={statusLabel} height={225}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
                  <XAxis dataKey="step" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: cp.label }} />
                  <YAxis tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={54} label={{ value: 'Power (W)', angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.label }} />
                  <Tooltip contentStyle={cp.tooltipStyle} cursor={cp.cursorStyle} />
                  <Area type="monotone" dataKey="load" name="Load (W)" stroke={cp.load} fill={cp.load} fillOpacity={0.18} isAnimationActive={false} />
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
                  <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
                  <XAxis dataKey="step" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: cp.label }} />
                  <YAxis tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={56} label={{ value: 'W/m²', angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.label }} />
                  <Tooltip contentStyle={cp.tooltipStyle} cursor={cp.cursorStyle} />
                  <Area type="monotone" dataKey="irr" name="Irradiance (W/m²)" stroke={cp.pv} fill={cp.pv} fillOpacity={0.16} connectNulls={false} isAnimationActive={false} />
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
                  <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
                  <XAxis dataKey="step" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: cp.label }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={52} label={{ value: 'Cover (%)', angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.label }} />
                  <Tooltip contentStyle={cp.tooltipStyle} cursor={cp.cursorStyle} />
                  <Area type="monotone" dataKey="cloud" name="Cloud Cover (%)" stroke={cp.cloud} fill={cp.cloud} fillOpacity={0.2} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </ChartFrame>

            <ChartFrame title="Net Demand" subtitle="N = Load − PV (positive = deficit)" source="Calculated" runStatus={statusLabel} height={225}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
                  <XAxis dataKey="step" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: cp.label }} />
                  <YAxis tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={54} label={{ value: 'Power (W)', angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.label }} />
                  <Tooltip contentStyle={cp.tooltipStyle} cursor={cp.cursorStyle} />
                  <ReferenceLine y={0} stroke={cp.axis} />
                  <Line type="monotone" dataKey="net" name="Net Demand (W)" stroke={cp.net} dot={false} strokeWidth={1.65} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </ChartFrame>

            <ChartFrame title="Grid Exchange" subtitle="G = N − B (+import, −export, simulated)" source="Simulated Plant" runStatus={statusLabel} height={225}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
                  <XAxis dataKey="step" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: cp.label }} />
                  <YAxis tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={54} label={{ value: 'Power (W)', angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.label }} />
                  <Tooltip contentStyle={cp.tooltipStyle} cursor={cp.cursorStyle} />
                  <ReferenceLine y={0} stroke={cp.axis} />
                  <Line type="monotone" dataKey="grid" name="Grid Power (W)" stroke={cp.gridPower} dot={false} strokeWidth={1.65} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </ChartFrame>
          </>
        )}

        {showBatt && (
          <>
            <ChartFrame title="Battery Dispatch" subtitle="Requested vs applied B_t (B > 0 discharge)" source="Controller vs Plant" runStatus={statusLabel} height={245}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data} margin={{ top: 8, right: 8, left: 6, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
                  <XAxis dataKey="step" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} label={{ value: 'Time step (min)', position: 'insideBottom', offset: -12, fontSize: 10, fill: cp.label }} />
                  <YAxis tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={54} label={{ value: 'Power (W)', angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.label }} />
                  <Tooltip contentStyle={cp.tooltipStyle} cursor={cp.cursorStyle} />
                  <Legend verticalAlign="top" height={24} wrapperStyle={{ ...cp.legendStyle, paddingTop: 0 }} />
                  <ReferenceLine y={0} stroke={cp.axis} />
                  <Line type="stepAfter" dataKey="req" name="Requested B (W)" stroke={cp.batteryReq} dot={false} strokeDasharray="4 2" isAnimationActive={false} />
                  <Line type="stepAfter" dataKey="app" name="Applied B (W)" stroke={cp.battery} dot={false} strokeWidth={1.75} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </ChartFrame>

            <ChartFrame title="Battery State of Charge" subtitle="SOC (%) within operating bounds" source="Plant State" runStatus={statusLabel} height={235}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
                  <XAxis dataKey="step" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: cp.label }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={52} label={{ value: 'SOC (%)', angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.label }} />
                  <Tooltip contentStyle={cp.tooltipStyle} cursor={cp.cursorStyle} />
                  <ReferenceLine y={Number(pc?.min_soc ?? 0.15) * 100} stroke={cp.danger} strokeDasharray="3 3" />
                  <ReferenceLine y={Number(pc?.max_soc ?? 0.85) * 100} stroke={cp.danger} strokeDasharray="3 3" />
                  <Area type="monotone" dataKey="socPct" name="SOC (%)" stroke={cp.battery} fill={cp.battery} fillOpacity={0.18} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </ChartFrame>

            <ChartFrame title="Battery Energy & Reserve Band" subtitle={`Dynamic limits: ${eMin.toFixed(0)}–${eMax.toFixed(0)} Wh (${capWh.toFixed(0)} Wh cap)`} source="Plant + Reserve" runStatus={statusLabel} height={245}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={data} margin={{ top: 8, right: 8, left: 6, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
                  <XAxis dataKey="step" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} label={{ value: 'Time step (min)', position: 'insideBottom', offset: -12, fontSize: 10, fill: cp.label }} />
                  <YAxis domain={[Math.floor(Math.max(0, eMin * 0.7)), Math.ceil(eMax * 1.08)]} tickFormatter={(v) => `${Math.round(Number(v))}`} tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={56} label={{ value: 'Energy (Wh)', angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.label }} />
                  <Tooltip contentStyle={cp.tooltipStyle} cursor={cp.cursorStyle} />
                  <Legend verticalAlign="top" height={24} wrapperStyle={{ ...cp.legendStyle, paddingTop: 0 }} />
                  <ReferenceLine y={eMin} stroke={cp.danger} strokeDasharray="3 3" />
                  <ReferenceLine y={eMax} stroke={cp.danger} strokeDasharray="3 3" />
                  <Line type="monotone" dataKey="resLow" name="Disch. Reserve (Wh)" stroke={cp.pv} dot={false} strokeDasharray="3 2" isAnimationActive={false} />
                  <Line type="monotone" dataKey="resHigh" name="Charge Headroom (Wh)" stroke={cp.gridPower} dot={false} strokeDasharray="3 2" isAnimationActive={false} />
                  <Area type="monotone" dataKey="e" name="Stored Energy (Wh)" stroke={cp.battery} fill={cp.battery} fillOpacity={0.18} isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </ChartFrame>
          </>
        )}

        {showEnergy && (
          <ChartFrame title="Cumulative Energy" subtitle="Running Wh integral over simulation window" source={hasCum ? 'Telemetry Integral' : 'Derived from steps.csv'} runStatus={statusLabel} height={245}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 8, left: 6, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
                <XAxis dataKey="step" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} label={{ value: 'Time step (min)', position: 'insideBottom', offset: -12, fontSize: 10, fill: cp.label }} />
                <YAxis tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={56} label={{ value: 'Energy (Wh)', angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.label }} />
                <Tooltip contentStyle={cp.tooltipStyle} cursor={cp.cursorStyle} />
                <Legend verticalAlign="top" height={24} wrapperStyle={{ ...cp.legendStyle, paddingTop: 0 }} />
                <Line type="monotone" dataKey="cumPv" name="PV (Wh)" stroke={cp.pv} dot={false} strokeWidth={1.65} isAnimationActive={false} />
                <Line type="monotone" dataKey="cumLoad" name="Load (Wh)" stroke={cp.load} dot={false} strokeWidth={1.65} isAnimationActive={false} />
                <Line type="monotone" dataKey="cumImp" name="Grid Import (Wh)" stroke={cp.danger} dot={false} strokeWidth={1.4} isAnimationActive={false} />
                <Line type="monotone" dataKey="cumExp" name="Grid Export (Wh)" stroke={cp.battery} dot={false} strokeWidth={1.4} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </ChartFrame>
        )}
      </div>

      {showEnergy && (
        <ChartFrame title="Grid Exchange Ramp vs Configured Limit" subtitle={`±${rampLim} W/min assumption`} source="Simulated Plant" runStatus={statusLabel} height={225}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
              <XAxis dataKey="step" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} label={{ value: 'Time step (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: cp.label }} />
              <YAxis tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={58} label={{ value: 'W/min', angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.label }} />
              <Tooltip contentStyle={cp.tooltipStyle} cursor={cp.cursorStyle} />
              <ReferenceLine y={rampLim} stroke={cp.danger} strokeDasharray="4 2" />
              <ReferenceLine y={-rampLim} stroke={cp.danger} strokeDasharray="4 2" />
              <Line type="monotone" dataKey="ramp" name="1-Min Grid Ramp (W/min)" stroke={cp.gridPower} dot={false} strokeWidth={1.55} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </ChartFrame>
      )}

      <div className="panel p-4 overflow-x-auto">
        <h2 className="text-sm font-display font-semibold mb-2">Decision Audit Log (Recent 18 Steps)</h2>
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
              <tr key={r.step} className="border-b border-slate-500/10 hover:bg-slate-500/5">
                <td className="py-1.5 pr-3 tabular-nums">{r.step}</td>
                <td className="py-1.5 pr-3 tabular-nums">{r.requested_b_w.toFixed(1)}</td>
                <td className="py-1.5 pr-3 tabular-nums">{r.applied_b_w.toFixed(1)}</td>
                <td className="py-1.5 pr-3 tabular-nums">{r.grid_w.toFixed(1)}</td>
                <td className="py-1.5 pr-3">
                  <span className={`px-1.5 py-0.5 rounded border text-[9.5px] ${r.status === 'ok' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400' : 'border-amber-500/30 bg-amber-500/10 text-amber-400'}`}>
                    {r.status}
                  </span>
                </td>
                <td className="py-1.5 pr-3 text-slate-400">{r.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
