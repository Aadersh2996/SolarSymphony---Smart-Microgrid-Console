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
import { X, ExternalLink } from 'lucide-react';
import { api } from '../services/api';
import { getChartPalette } from '../services/chartTheme';
import { ChartFrame, EmptyState, SectionHeader } from '../components/UI';

type MetricKey = 'rampExc' | 'throughput' | 'violations' | 'worstRamp';

const METRIC_META: Record<MetricKey, { label: string; unit: string; colorLight: string; colorDark: string }> = {
  rampExc: { label: 'Cumulative Ramp Exceedance', unit: 'W', colorLight: '#0e7490', colorDark: '#22d3ee' },
  throughput: { label: 'Battery Throughput', unit: 'Wh', colorLight: '#059669', colorDark: '#34d399' },
  violations: { label: 'Ramp Violations / Day', unit: 'count', colorLight: '#d97706', colorDark: '#fbbf24' },
  worstRamp: { label: 'Worst Single-Step Ramp', unit: 'W/min', colorLight: '#e11d48', colorDark: '#fb7185' },
};

interface Props {
  dark: boolean;
}

export const ExperimentsPage: React.FC<Props> = ({ dark }) => {
  const [data, setData] = useState<{ summary: any; daily_rows: any[]; figures: string[] } | null>(null);
  const [selectedMetric, setSelectedMetric] = useState<MetricKey>('rampExc');
  const [lightbox, setLightbox] = useState<string | null>(null);
  const cp = getChartPalette(dark);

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
  const barCol = dark ? mm.colorDark : mm.colorLight;

  const ablations = summary.ablations || {};
  const agents = summary.agent_coordination_comparison || {};

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Reproducible Evaluation · Identical Traces"
        title="Experiments & Paired Controller Results"
        subtitle="NIST NZERTF Y2 locked_test (14 days, Dec 2015–Feb 2016) · 500 Wh / ±400 W / η=0.95 dir · 100 W/min ramp · Initial SOC 50%"
        right={
          <label className="flex items-center gap-2 text-xs font-mono">
            <span className="text-slate-400">Metric:</span>
            <select
              value={selectedMetric}
              onChange={(e) => setSelectedMetric(e.target.value as MetricKey)}
              className="px-2.5 py-1.5 ss-input font-mono text-xs"
            >
              <option value="rampExc">Cum. Ramp Exceedance (W)</option>
              <option value="worstRamp">Worst Single-Step Ramp (W/min)</option>
              <option value="violations">Ramp Violations / Day</option>
              <option value="throughput">Battery Throughput (Wh)</option>
            </select>
          </label>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartFrame
          title={`Controller Comparison — ${mm.label} (${mm.unit})`}
          subtitle="Identical-trace replay · NIST NZERTF Y2 locked_test (14 days)"
          source="14-Day Replay"
          runStatus="LOCKED TEST"
          height={260}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={barData} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
              <XAxis dataKey="controller" tick={{ fontSize: 9, fill: cp.axis }} stroke={cp.axis} label={{ value: 'Controller policy', position: 'insideBottom', offset: -10, fontSize: 10, fill: cp.label }} />
              <YAxis tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={58} label={{ value: mm.unit, angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.label }} />
              <Tooltip contentStyle={cp.tooltipStyle} cursor={{ fill: dark ? 'rgba(34,211,238,0.08)' : 'rgba(2,132,199,0.06)' }} />
              <Bar dataKey={selectedMetric} name={`${mm.label} (${mm.unit})`} fill={barCol} radius={[5, 5, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>

        <ChartFrame
          title="Mean Daily Battery Throughput (Wh)"
          subtitle="Wear proxy alongside ramp smoothness · NIST NZERTF Y2 locked_test (14 days)"
          source="14-Day Replay"
          runStatus="LOCKED TEST"
          height={260}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={barData} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
              <XAxis dataKey="controller" tick={{ fontSize: 9, fill: cp.axis }} stroke={cp.axis} label={{ value: 'Controller policy', position: 'insideBottom', offset: -10, fontSize: 10, fill: cp.label }} />
              <YAxis tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={58} label={{ value: 'Energy (Wh)', angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.label }} />
              <Tooltip contentStyle={cp.tooltipStyle} cursor={{ fill: dark ? 'rgba(16,185,129,0.08)' : 'rgba(5,150,105,0.06)' }} />
              <Legend verticalAlign="top" height={24} wrapperStyle={{ ...cp.legendStyle, paddingTop: 0 }} />
              <Bar dataKey="throughput" name="Throughput (Wh)" fill={cp.battery} radius={[5, 5, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>
      </div>

      <div className="panel p-4 overflow-x-auto">
        <h2 className="text-sm font-display font-semibold mb-3">Locked-Test Historical Daily Summary</h2>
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
              <tr key={ctrl} className="border-b border-slate-500/15 hover:bg-slate-500/5">
                <td className="py-2.5 pr-3 font-semibold">{ctrl}</td>
                <td className="py-2.5 pr-3 tabular-nums">{v.days_evaluated}</td>
                <td className="py-2.5 pr-3 tabular-nums">{v.mean_cum_ramp_exc_w} ± {v.std_cum_ramp_exc_w}</td>
                <td className="py-2.5 pr-3 tabular-nums">{v.mean_ramp_violations}</td>
                <td className="py-2.5 pr-3 tabular-nums">{v.mean_worst_ramp_w}</td>
                <td className="py-2.5 pr-3 tabular-nums">{v.mean_throughput_wh}</td>
                <td className="py-2.5 pr-3 tabular-nums">{v.mean_terminal_delta_wh}</td>
                <td className="py-2.5 pr-3 tabular-nums">{v.mean_latency_ms}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="panel p-4 overflow-x-auto">
          <h2 className="text-sm font-display font-semibold mb-2">Adaptive-Reserve Ablations (Day 0 locked_test)</h2>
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
                <tr key={k} className="border-b border-slate-500/15 hover:bg-slate-500/5">
                  <td className="py-2 pr-3">{k}</td>
                  <td className="py-2 pr-3 tabular-nums">{v.cumulative_ramp_exceedance_w?.toFixed(1)}</td>
                  <td className="py-2 pr-3 tabular-nums">{v.battery_throughput_wh?.toFixed(2)}</td>
                  <td className="py-2 pr-3 tabular-nums">{v.reserve_conflict_steps}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="panel p-4 overflow-x-auto">
          <h2 className="text-sm font-display font-semibold mb-2">Centralized vs Coordinated Agents (Day 0 locked_test)</h2>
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
                <tr key={k} className="border-b border-slate-500/15 hover:bg-slate-500/5">
                  <td className="py-2 pr-3">{k}</td>
                  <td className="py-2 pr-3 tabular-nums">{v.cumulative_ramp_exceedance_w?.toFixed(1)}</td>
                  <td className="py-2 pr-3 tabular-nums">{v.latency_mean_ms?.toFixed(3)}</td>
                  <td className="py-2 pr-3 tabular-nums">{v.latency_p95_ms?.toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {(data?.figures || []).length > 0 && (
        <div className="panel p-4">
          <h2 className="text-sm font-display font-semibold mb-3">Generated Publication Figures ({data!.figures.length})</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {data!.figures.map((fn) => (
              <button
                key={fn}
                onClick={() => setLightbox(fn)}
                className="panel-elevated p-2 text-left block hover:border-cyan-400/50 transition group"
              >
                <div className="overflow-hidden rounded bg-white">
                  <img
                    src={api.figureUrl(fn)}
                    alt={fn}
                    className="w-full h-40 object-contain transition-transform duration-300 group-hover:scale-[1.03]"
                    loading="lazy"
                  />
                </div>
                <div className="text-[11px] font-mono mt-1.5 truncate">{fn}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <div className="max-w-5xl w-full panel p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs truncate">{lightbox}</span>
              <div className="flex items-center gap-2">
                <a
                  href={api.figureUrl(lightbox)}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1 rounded-md ss-btn-ghost text-[11px] font-mono flex items-center gap-1"
                >
                  Open Original <ExternalLink className="w-3 h-3" />
                </a>
                <button onClick={() => setLightbox(null)} className="p-1.5 rounded-md ss-btn-ghost" aria-label="Close figure preview">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <img src={api.figureUrl(lightbox)} alt={lightbox} className="w-full max-h-[76vh] object-contain rounded bg-white p-2" />
          </div>
        </div>
      )}
    </div>
  );
};
