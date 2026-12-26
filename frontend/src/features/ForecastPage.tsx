import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Target, Activity, ShieldCheck, Maximize2 } from 'lucide-react';
import { api } from '../services/api';
import { getChartPalette } from '../services/chartTheme';
import { ChartFrame, EmptyState, KPICard, SectionHeader } from '../components/UI';

interface Props {
  dark: boolean;
}

export const ForecastPage: React.FC<Props> = ({ dark }) => {
  const [target, setTarget] = useState<'pv_w' | 'load_w' | 'net_demand_w'>('pv_w');
  const [horizon, setHorizon] = useState<'h1' | 'h5' | 'h15'>('h5');
  const [modelsData, setModelsData] = useState<any>(null);
  const [preview, setPreview] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const cp = getChartPalette(dark);

  useEffect(() => {
    api.models().then(setModelsData).catch((e) => setErr(e.message));
  }, []);

  useEffect(() => {
    api.modelPreview(target, 360).then(setPreview).catch(() => setPreview(null));
  }, [target]);

  if (err || !modelsData?.available) {
    return (
      <EmptyState
        title="Forecast models not yet available"
        message={err || 'Run `python -m microgrid.cli train --config configs/forecast.yaml --device auto` to train the model ladder.'}
      />
    );
  }

  const reg = modelsData.registry;
  const tInfo = reg.targets?.[target];
  const winnerName = reg.selected_models?.[target]?.model_name ?? preview?.model_name;
  const winnerMetrics = tInfo?.models?.[winnerName]?.locked_test;
  const chartData = (preview?.rows || []).map((r: any, idx: number) => ({
    idx,
    t: String(r.time_utc).slice(11, 16),
    actual: r[`${horizon}_true`],
    pred: r[`${horizon}_pred`],
    band: [r[`${horizon}_lo`], r[`${horizon}_hi`]],
  }));

  const winnerTest = winnerMetrics?.by_horizon || {};
  const horizonErrData = ['h01', 'h05', 'h15']
    .filter((k) => winnerTest[k])
    .map((k) => ({
      horizon: `+${Number(k.slice(1))} min`,
      rmse: winnerTest[k].rmse_w,
      mae: winnerTest[k].mae_w,
      picp: winnerTest[k].picp != null ? Number((winnerTest[k].picp * 100).toFixed(1)) : null,
    }));

  const hKey = horizon === 'h1' ? 'h01' : horizon === 'h5' ? 'h05' : 'h15';
  const curH = winnerTest[hKey];

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Uncertainty-Aware Forecasting · Locked Test"
        title="Forecast Studio"
        subtitle="NIST NZERTF Year 2 (scaled ×0.04) · Nominal 90% split-conformal intervals · Chronological splits"
        right={
          <div className="flex items-center gap-2 flex-wrap">
            {(['pv_w', 'load_w', 'net_demand_w'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTarget(t)}
                className={`px-3 py-1.5 rounded-md text-xs font-mono border transition ${
                  target === t
                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-400 font-semibold'
                    : 'ss-btn-ghost'
                }`}
              >
                {t}
              </button>
            ))}
            <span className="w-px h-5 bg-slate-500/30 mx-0.5" />
            {(['h1', 'h5', 'h15'] as const).map((h) => (
              <button
                key={h}
                onClick={() => setHorizon(h)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-mono border transition ${
                  horizon === h
                    ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400 font-semibold'
                    : 'ss-btn-ghost'
                }`}
              >
                +{h.slice(1)} min
              </button>
            ))}
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KPICard label={`Selected Model (${target})`} value={winnerName ?? '—'} sub={`Val RMSE ${tInfo?.models?.[winnerName]?.validation?.overall_1_to_15?.rmse_w?.toFixed(2) ?? '—'} W`} icon={Target} tone="green" />
        <KPICard label={`+${horizon.slice(1)}m Test RMSE`} value={(curH?.rmse_w ?? winnerMetrics?.overall_1_to_15?.rmse_w ?? 0).toFixed(2)} unit="W" sub={`MAE ${(curH?.mae_w ?? winnerMetrics?.overall_1_to_15?.mae_w ?? 0).toFixed(2)} W`} icon={Activity} tone="amber" />
        <KPICard label="Interval Coverage (PICP)" value={(((curH?.picp ?? winnerMetrics?.overall_1_to_15?.picp) ?? 0) * 100).toFixed(1)} unit="%" sub="Target nominal: 90.0%" icon={ShieldCheck} tone="cyan" />
        <KPICard label="Mean Interval Width" value={(curH?.mpiw_w ?? winnerMetrics?.overall_1_to_15?.mpiw_w ?? 0).toFixed(2)} unit="W" sub="Sharpness at 90% level" icon={Maximize2} tone="sky" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8">
          <ChartFrame
            title={`Actual vs Predicted (${target}, +${horizon.slice(1)} min)`}
            subtitle={`Validation winner: ${winnerName ?? '—'} · 90% split-conformal interval`}
            source="NIST Locked Test"
            runStatus="FROZEN"
            height={310}
            emptyMessage={chartData.length ? undefined : 'No locked-test preview rows available.'}
          >
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
                <XAxis dataKey="t" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} minTickGap={24} label={{ value: 'Time (UTC)', position: 'insideBottom', offset: -10, fontSize: 10, fill: cp.label }} />
                <YAxis tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={54} label={{ value: 'Power (W)', angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.label }} />
                <Tooltip contentStyle={cp.tooltipStyle} cursor={cp.cursorStyle} />
                <Legend verticalAlign="top" height={24} wrapperStyle={{ ...cp.legendStyle, paddingTop: 0 }} />
                <Area type="monotone" dataKey="band" name="90% Interval (W)" stroke="none" fill={cp.gridPower} fillOpacity={0.2} isAnimationActive={false} />
                <Line type="monotone" dataKey="actual" name="Actual (W)" stroke={cp.pv} dot={false} strokeWidth={1.85} isAnimationActive={false} />
                <Line type="monotone" dataKey="pred" name="Predicted (W)" stroke={cp.gridPower} dot={false} strokeWidth={1.6} strokeDasharray="5 2" isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </ChartFrame>
        </div>

        <div className="xl:col-span-4">
          <ChartFrame
            title="Forecast Error vs Horizon"
            subtitle={`Locked-test MAE & RMSE for ${winnerName ?? 'winner'}`}
            source="Registry Metrics"
            runStatus="FROZEN"
            height={310}
            emptyMessage={horizonErrData.length ? undefined : 'Unavailable for selected model.'}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={horizonErrData} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
                <XAxis dataKey="horizon" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} label={{ value: 'Forecast horizon (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: cp.label }} />
                <YAxis tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={50} label={{ value: 'Error (W)', angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.label }} />
                <Tooltip contentStyle={cp.tooltipStyle} cursor={{ fill: dark ? 'rgba(34,211,238,0.08)' : 'rgba(2,132,199,0.06)' }} />
                <Legend verticalAlign="top" height={24} wrapperStyle={{ ...cp.legendStyle, paddingTop: 0 }} />
                <Bar dataKey="mae" name="MAE (W)" fill={cp.battery} radius={[5, 5, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="rmse" name="RMSE (W)" fill={cp.pv} radius={[5, 5, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </ChartFrame>
        </div>
      </div>

      {tInfo && (
        <div className="panel p-4 overflow-x-auto">
          <h2 className="text-sm font-display font-semibold mb-3">
            Model Ladder Comparison — {target} (Validation Selection vs Locked Test)
          </h2>
          <table className="w-full text-xs font-mono border-collapse">
            <thead>
              <tr className="border-b border-slate-500/25 text-slate-400 text-left">
                <th className="py-2 pr-3">Model</th>
                <th className="py-2 pr-3">Val RMSE (W)</th>
                <th className="py-2 pr-3">Test MAE (W)</th>
                <th className="py-2 pr-3">Test RMSE (W)</th>
                <th className="py-2 pr-3">h+1 RMSE</th>
                <th className="py-2 pr-3">h+5 RMSE</th>
                <th className="py-2 pr-3">h+15 RMSE</th>
                <th className="py-2 pr-3">PICP (90%)</th>
                <th className="py-2 pr-3">MPIW (W)</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(tInfo.models).map(([mn, md]: [string, any]) => {
                const isWinner = reg.selected_models?.[target]?.model_name === mn;
                const te = md.locked_test;
                return (
                  <tr key={mn} className={`border-b border-slate-500/15 ${isWinner ? 'bg-emerald-500/5' : 'hover:bg-slate-500/5'}`}>
                    <td className="py-2.5 pr-3 font-semibold">
                      {mn} {isWinner && <span className="ml-1.5 text-[9.5px] px-1.5 py-0.5 rounded border border-emerald-500/35 bg-emerald-500/15 text-emerald-400">SELECTED</span>}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">{md.validation.overall_1_to_15.rmse_w?.toFixed(2)}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{te.overall_1_to_15.mae_w?.toFixed(2)}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{te.overall_1_to_15.rmse_w?.toFixed(2)}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{te.by_horizon?.h01?.rmse_w?.toFixed(2)}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{te.by_horizon?.h05?.rmse_w?.toFixed(2)}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{te.by_horizon?.h15?.rmse_w?.toFixed(2)}</td>
                    <td className="py-2.5 pr-3 tabular-nums">{((te.overall_1_to_15.picp ?? 0) * 100).toFixed(1)}%</td>
                    <td className="py-2.5 pr-3 tabular-nums">{te.overall_1_to_15.mpiw_w?.toFixed(2)}</td>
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
