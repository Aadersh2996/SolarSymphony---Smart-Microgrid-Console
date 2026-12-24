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
import { api } from '../services/api';
import { ChartFrame, EmptyState } from '../components/UI';

interface Props {
  dark: boolean;
}

export const ForecastPage: React.FC<Props> = ({ dark }) => {
  const [target, setTarget] = useState<'pv_w' | 'load_w' | 'net_demand_w'>('pv_w');
  const [horizon, setHorizon] = useState<'h1' | 'h5' | 'h15'>('h5');
  const [modelsData, setModelsData] = useState<any>(null);
  const [preview, setPreview] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);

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
  const chartData = (preview?.rows || []).map((r: any, idx: number) => ({
    idx,
    t: String(r.time_utc).slice(11, 16),
    actual: r[`${horizon}_true`],
    pred: r[`${horizon}_pred`],
    band: [r[`${horizon}_lo`], r[`${horizon}_hi`]],
  }));

  const winnerTest = tInfo?.models?.[winnerName]?.locked_test?.by_horizon || {};
  const horizonErrData = ['h01', 'h05', 'h15']
    .filter((k) => winnerTest[k])
    .map((k) => ({
      horizon: `+${Number(k.slice(1))} min`,
      rmse: winnerTest[k].rmse_w,
      mae: winnerTest[k].mae_w,
      picp: winnerTest[k].picp != null ? Number((winnerTest[k].picp * 100).toFixed(1)) : null,
    }));

  const gridStroke = dark ? '#1e293b' : '#cbd5e1';
  const ttStyle = { backgroundColor: dark ? '#0d141f' : '#ffffff', borderColor: dark ? '#334155' : '#cbd5e1', fontSize: 11 };

  return (
    <div className="space-y-5">
      <div className="panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Forecast Studio — Locked Test Evaluation</h1>
          <p className="text-xs text-slate-400">
            NIST NZERTF Year 2 (scaled ×0.04) · Nominal 90% split-conformal intervals · Chronological splits
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {(['pv_w', 'load_w', 'net_demand_w'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTarget(t)}
              className={`px-3 py-1.5 rounded-md text-xs font-mono border transition ${
                target === t
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-400 font-semibold'
                  : 'border-slate-500/30 hover:bg-slate-500/10'
              }`}
            >
              {t}
            </button>
          ))}
          <span className="w-px h-5 bg-slate-600/40 mx-1" />
          {(['h1', 'h5', 'h15'] as const).map((h) => (
            <button
              key={h}
              onClick={() => setHorizon(h)}
              className={`px-2.5 py-1.5 rounded-md text-xs font-mono border transition ${
                horizon === h
                  ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400 font-semibold'
                  : 'border-slate-500/30 hover:bg-slate-500/10'
              }`}
            >
              +{h.slice(1)} min
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8">
          <ChartFrame
            title={`Actual vs Predicted (${target}, +${horizon.slice(1)} min)`}
            subtitle={`Validation winner: ${winnerName ?? '—'} · 90% prediction interval`}
            source="NIST Locked Test"
            runStatus="FROZEN"
            height={305}
            emptyMessage={chartData.length ? undefined : 'No locked-test preview rows available.'}
          >
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                <XAxis dataKey="t" tick={{ fontSize: 10 }} stroke="#64748b" minTickGap={24} label={{ value: 'Time (UTC)', position: 'insideBottom', offset: -10, fontSize: 10, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 10 }} stroke="#64748b" width={54} label={{ value: 'Power (W)', angle: -90, position: 'insideLeft', fontSize: 10, fill: '#64748b' }} />
                <Tooltip contentStyle={ttStyle} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area type="monotone" dataKey="band" name="90% Interval (W)" stroke="none" fill="#0891b2" fillOpacity={0.2} isAnimationActive={false} />
                <Line type="monotone" dataKey="actual" name="Actual (W)" stroke="#f59e0b" dot={false} strokeWidth={1.8} isAnimationActive={false} />
                <Line type="monotone" dataKey="pred" name="Predicted (W)" stroke="#0891b2" dot={false} strokeWidth={1.6} strokeDasharray="5 2" isAnimationActive={false} />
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
            height={305}
            emptyMessage={horizonErrData.length ? undefined : 'Unavailable for selected model.'}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={horizonErrData} margin={{ top: 6, right: 8, left: 6, bottom: 18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                <XAxis dataKey="horizon" tick={{ fontSize: 10 }} stroke="#64748b" label={{ value: 'Forecast horizon (min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 10 }} stroke="#64748b" width={50} label={{ value: 'Error (W)', angle: -90, position: 'insideLeft', fontSize: 10, fill: '#64748b' }} />
                <Tooltip contentStyle={ttStyle} />
                <Legend wrapperStyle={{ fontSize: 10 }} />
                <Bar dataKey="mae" name="MAE (W)" fill="#10b981" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="rmse" name="RMSE (W)" fill="#f59e0b" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </ChartFrame>
        </div>
      </div>

      {tInfo && (
        <div className="panel p-4 overflow-x-auto">
          <h2 className="text-sm font-semibold mb-3">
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
                  <tr key={mn} className="border-b border-slate-500/15 hover:bg-slate-500/5">
                    <td className="py-2 pr-3 font-semibold">
                      {mn} {isWinner && <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400">SELECTED</span>}
                    </td>
                    <td className="py-2 pr-3 tabular-nums">{md.validation.overall_1_to_15.rmse_w?.toFixed(2)}</td>
                    <td className="py-2 pr-3 tabular-nums">{te.overall_1_to_15.mae_w?.toFixed(2)}</td>
                    <td className="py-2 pr-3 tabular-nums">{te.overall_1_to_15.rmse_w?.toFixed(2)}</td>
                    <td className="py-2 pr-3 tabular-nums">{te.by_horizon?.h01?.rmse_w?.toFixed(2)}</td>
                    <td className="py-2 pr-3 tabular-nums">{te.by_horizon?.h05?.rmse_w?.toFixed(2)}</td>
                    <td className="py-2 pr-3 tabular-nums">{te.by_horizon?.h15?.rmse_w?.toFixed(2)}</td>
                    <td className="py-2 pr-3 tabular-nums">{((te.overall_1_to_15.picp ?? 0) * 100).toFixed(1)}%</td>
                    <td className="py-2 pr-3 tabular-nums">{te.overall_1_to_15.mpiw_w?.toFixed(2)}</td>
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
