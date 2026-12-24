import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { api } from '../services/api';
import { ChartFrame, EmptyState } from '../components/UI';

type MetricKey = 'rampExc' | 'throughput' | 'violations' | 'worstRamp';

const METRIC_META: Record<MetricKey, { label: string; unit: string; color: string }> = {
  rampExc: { label: 'Cumulative Ramp Exceedance', unit: 'W', color: '#0891b2' },
  throughput: { label: 'Battery Throughput', unit: 'Wh', color: '#10b981' },
  violations: { label: 'Ramp Violations / Day', unit: 'count', color: '#f59e0b' },
  worstRamp: { label: 'Worst Single-Step Ramp', unit: 'W/min', color: '#f43f5e' },
};

interface Props {
  dark: boolean;
}

export const ExperimentsPage: React.FC<Props> = ({ dark }) => {
  const [data, setData] = useState<{ summary: any; daily_rows: any[]; figures: string[] } | null>(null);
  const [selectedMetric, setSelectedMetric] = useState<MetricKey>('rampExc');

  useEffect(() => {
    api.experiments().then(setData).catch(() => setData(null));
  }, []);

  const summary = data?.summary;
  if (!summary) {
    return (
      <EmptyState
        title="Experiment suite not yet executed"
        message="Run `python -m microgrid.cli compare --config configs/scenarios.yaml` to populate paired daily controller comparisons, ablations, fault evaluations, and agent benchmarks."
      />
    );
  }

  const histAgg = summary.historical_daily_comparison?.summary_by_controller || {};
  const barData = Object.entries(histAgg).map(([ctrl, v]: [string, any]) => ({
    controller: ctrl,
    rampExc: v.mean_cum_ramp_exc_w,
    throughput: v.mean_throughput_wh,
    violations: v.mean_ramp_violations,
    worstRamp: v.mean_worst_ramp_w,
  }));
  const mm = METRIC_META[selectedMetric];

  const ablations = summary.ablations || {};
  const agents = summary.agent_coordination_comparison || {};

  return (
    <div className="space-y-5">
      <div className="panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Experiments &amp; Paired Controller Evaluation</h1>
          <p className="text-xs text-slate-400">
            NIST NZERTF Y2 locked_test (14 days, Dec 2015–Feb 2016) · 500 Wh / ±400 W / η=0.95 dir · 100 W/min ramp · Initial SOC 50%
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs font-mono">
          <span className="text-slate-400">Compare Metric:</span>
          <select
            value={selectedMetric}
            onChange={(e) => setSelectedMetric(e.target.value as MetricKey)}
            className="px-2.5 py-1.5 rounded-md border border-slate-400/40 bg-white dark:bg-slate-900 font-mono text-xs"
          >
            <option value="rampExc">Cum. Ramp Exceedance (W)</option>
            <option value="worstRamp">Worst Single-Step Ramp (W/min)</option>
            <option value="violations">Ramp Violations / Day</option>
            <option value="throughput">Battery Throughput (Wh)</option>
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartFrame
          title={`Controller Comparison — ${mm.label} (${mm.unit})`}
          subtitle="Identical-trace replay · NIST NZERTF Y2 locked_test (14 days, 500 Wh, ±400 W, η=0.95)"
          source="14-Day Replay"
          runStatus="LOCKED TEST"
          height={255}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={barData} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={dark ? '#1e293b' : '#cbd5e1'} />
              <XAxis dataKey="controller" tick={{ fontSize: 9 }} stroke="#64748b" label={{ value: 'Controller policy', position: 'insideBottom', offset: -10, fontSize: 10, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 10 }} stroke="#64748b" width={58} label={{ value: mm.unit, angle: -90, position: 'insideLeft', fontSize: 10, fill: '#64748b' }} />
              <Tooltip contentStyle={{ backgroundColor: dark ? '#0d141f' : '#ffffff', fontSize: 11 }} />
              <Bar dataKey={selectedMetric} name={`${mm.label} (${mm.unit})`} fill={mm.color} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>

        <ChartFrame
          title="Mean Daily Battery Throughput (Wh)"
          subtitle="Wear proxy alongside ramp smoothness · NIST NZERTF Y2 locked_test (14 days)"
          source="14-Day Replay"
          runStatus="LOCKED TEST"
          height={255}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={barData} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={dark ? '#1e293b' : '#cbd5e1'} />
              <XAxis dataKey="controller" tick={{ fontSize: 9 }} stroke="#64748b" label={{ value: 'Controller policy', position: 'insideBottom', offset: -10, fontSize: 10, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 10 }} stroke="#64748b" width={58} label={{ value: 'Energy (Wh)', angle: -90, position: 'insideLeft', fontSize: 10, fill: '#64748b' }} />
              <Tooltip contentStyle={{ backgroundColor: dark ? '#0d141f' : '#ffffff', fontSize: 11 }} />
              <Legend wrapperStyle={{ fontSize: 10 }} />
              <Bar dataKey="throughput" name="Throughput (Wh)" fill="#10b981" radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>
      </div>

      <div className="panel p-4 overflow-x-auto">
        <h2 className="text-sm font-semibold mb-3">Locked-Test Historical Daily Summary</h2>
        <table className="w-full text-xs font-mono">
          <thead>
            <tr className="border-b border-slate-500/25 text-slate-400 text-left">
              <th className="py-2 pr-3">Controller</th>
              <th className="py-2 pr-3">Days</th>
              <th className="py-2 pr-3">Cum. Ramp Exc (W)</th>
              <th className="py-2 pr-3">Violations/d</th>
              <th className="py-2 pr-3">Worst Ramp (W)</th>
              <th className="py-2 pr-3">Throughput (Wh)</th>
              <th className="py-2 pr-3">Term ΔE (Wh)</th>
              <th className="py-2 pr-3">Latency (ms)</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(histAgg).map(([ctrl, v]: [string, any]) => (
              <tr key={ctrl} className="border-b border-slate-500/15">
                <td className="py-2 pr-3 font-semibold">{ctrl}</td>
                <td className="py-2 pr-3 tabular-nums">{v.days_evaluated}</td>
                <td className="py-2 pr-3 tabular-nums">{v.mean_cum_ramp_exc_w} ± {v.std_cum_ramp_exc_w}</td>
                <td className="py-2 pr-3 tabular-nums">{v.mean_ramp_violations}</td>
                <td className="py-2 pr-3 tabular-nums">{v.mean_worst_ramp_w}</td>
                <td className="py-2 pr-3 tabular-nums">{v.mean_throughput_wh}</td>
                <td className="py-2 pr-3 tabular-nums">{v.mean_terminal_delta_wh}</td>
                <td className="py-2 pr-3 tabular-nums">{v.mean_latency_ms}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="panel p-4 overflow-x-auto">
          <h2 className="text-sm font-semibold mb-2">Adaptive-Reserve Ablations (Day 0 locked_test)</h2>
          <table className="w-full text-[11px] font-mono">
            <thead>
              <tr className="border-b border-slate-500/25 text-slate-400 text-left">
                <th className="py-1.5 pr-3">Variant</th>
                <th className="py-1.5 pr-3">Ramp Exc (W)</th>
                <th className="py-1.5 pr-3">Throughput (Wh)</th>
                <th className="py-1.5 pr-3">Conflicts</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(ablations).map(([k, v]: [string, any]) => (
                <tr key={k} className="border-b border-slate-500/15">
                  <td className="py-1.5 pr-3">{k}</td>
                  <td className="py-1.5 pr-3 tabular-nums">{v.cumulative_ramp_exceedance_w?.toFixed(1)}</td>
                  <td className="py-1.5 pr-3 tabular-nums">{v.battery_throughput_wh?.toFixed(2)}</td>
                  <td className="py-1.5 pr-3 tabular-nums">{v.reserve_conflict_steps}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="panel p-4 overflow-x-auto">
          <h2 className="text-sm font-semibold mb-2">Centralized vs Coordinated Agents (Day 0 locked_test)</h2>
          <table className="w-full text-[11px] font-mono">
            <thead>
              <tr className="border-b border-slate-500/25 text-slate-400 text-left">
                <th className="py-1.5 pr-3">Architecture</th>
                <th className="py-1.5 pr-3">Ramp Exc (W)</th>
                <th className="py-1.5 pr-3">Mean Lat (ms)</th>
                <th className="py-1.5 pr-3">P95 Lat (ms)</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(agents).map(([k, v]: [string, any]) => (
                <tr key={k} className="border-b border-slate-500/15">
                  <td className="py-1.5 pr-3">{k}</td>
                  <td className="py-1.5 pr-3 tabular-nums">{v.cumulative_ramp_exceedance_w?.toFixed(1)}</td>
                  <td className="py-1.5 pr-3 tabular-nums">{v.latency_mean_ms?.toFixed(3)}</td>
                  <td className="py-1.5 pr-3 tabular-nums">{v.latency_p95_ms?.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {(data?.figures || []).length > 0 && (
        <div className="panel p-4">
          <h2 className="text-sm font-semibold mb-3">Generated Publication Figures ({data!.figures.length})</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {data!.figures.map((fn) => (
              <a
                key={fn}
                href={api.figureUrl(fn)}
                target="_blank"
                rel="noreferrer"
                className="panel-elevated p-2 block hover:border-cyan-400/50 transition"
              >
                <img src={api.figureUrl(fn)} alt={fn} className="w-full h-40 object-contain rounded bg-white" loading="lazy" />
                <div className="text-[11px] font-mono mt-1.5 truncate">{fn}</div>
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
