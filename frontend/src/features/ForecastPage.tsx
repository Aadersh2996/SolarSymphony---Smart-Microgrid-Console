import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { api } from '../services/api';
import { EmptyState } from '../components/UI';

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
    api
      .modelPreview(target, 360)
      .then(setPreview)
      .catch(() => setPreview(null));
  }, [target]);

  if (err || !modelsData?.available) {
    return (
      <EmptyState
        title="Forecast models not yet available"
        message={err || 'Run `python -m microgrid.cli train --config configs/forecast.yaml --device auto` to train the model ladder and populate locked-test predictions.'}
      />
    );
  }

  const reg = modelsData.registry;
  const tInfo = reg.targets?.[target];
  const chartData = (preview?.rows || []).map((r: any, idx: number) => ({
    idx,
    t: String(r.time_utc).slice(11, 16),
    actual: r[`${horizon}_true`],
    pred: r[`${horizon}_pred`],
    band: [r[`${horizon}_lo`], r[`${horizon}_hi`]],
    lo: r[`${horizon}_lo`],
    hi: r[`${horizon}_hi`],
  }));

  return (
    <div className="space-y-5">
      <div className="panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Forecast Studio — Locked Test Evaluation</h1>
          <p className="text-xs text-slate-400">
            NIST NZERTF Year 2 (scaled ×0.04) · Nominal 90% split-conformal prediction intervals · Chronological splits
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {(['pv_w', 'load_w', 'net_demand_w'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTarget(t)}
              className={`px-3 py-1.5 rounded-md text-xs font-mono border transition ${
                target === t
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-400'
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
                  ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400'
                  : 'border-slate-500/30 hover:bg-slate-500/10'
              }`}
            >
              +{h.slice(1)} min
            </button>
          ))}
        </div>
      </div>

      <div className="panel p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold">
            Actual vs Predicted ({target}, horizon +{horizon.slice(1)} min) — Winner: {preview?.model_name ?? '—'}
          </h2>
          <span className="text-[11px] font-mono text-cyan-400">Split: LOCKED_TEST (6h slice)</span>
        </div>
        <div className="h-[320px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke={dark ? '#1e293b' : '#cbd5e1'} />
              <XAxis dataKey="t" tick={{ fontSize: 10 }} stroke="#64748b" minTickGap={24} />
              <YAxis tick={{ fontSize: 10 }} stroke="#64748b" unit="W" width={54} />
              <Tooltip
                contentStyle={{
                  backgroundColor: dark ? '#0d141f' : '#ffffff',
                  borderColor: dark ? '#334155' : '#cbd5e1',
                  fontSize: 11,
                }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Area type="monotone" dataKey="band" name="90% Interval (W)" stroke="none" fill="#22d3ee" fillOpacity={0.20} isAnimationActive={false} />
              <Line type="monotone" dataKey="actual" name="Actual (W)" stroke="#f59e0b" dot={false} strokeWidth={1.8} isAnimationActive={false} />
              <Line type="monotone" dataKey="pred" name="Predicted (W)" stroke="#22d3ee" dot={false} strokeWidth={1.6} strokeDasharray="5 2" isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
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
