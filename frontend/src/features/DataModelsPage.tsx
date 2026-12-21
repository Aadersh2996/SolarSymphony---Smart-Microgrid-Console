import React, { useEffect, useState } from 'react';
import { api } from '../services/api';

export const DataModelsPage: React.FC = () => {
  const [ds, setDs] = useState<{ manifests: any[]; audit_report: any } | null>(null);
  const [mdl, setMdl] = useState<any>(null);

  useEffect(() => {
    api.datasets().then(setDs).catch(() => setDs(null));
    api.models().then(setMdl).catch(() => setMdl(null));
  }, []);

  const audit = ds?.audit_report;
  const reg = mdl?.registry;

  return (
    <div className="space-y-5">
      <div className="panel p-4">
        <h1 className="text-lg font-semibold">Data Provenance &amp; Trained Models</h1>
        <p className="text-xs text-slate-400">
          Real checksummed NIST NZERTF Year 2 dataset (scaled ×0.04 for simulation rig; raw physical channels preserved).
          Not representative of an Indian campus climate without local validation.
        </p>
      </div>

      {audit && (
        <div className="panel p-4 space-y-3">
          <h2 className="text-sm font-semibold">Dataset Audit Summary — NIST NZERTF Year 2</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 font-mono text-xs">
            <div className="panel-elevated p-3">
              <div className="text-[10px] text-slate-400">Total 1-Min Rows</div>
              <div className="text-base font-semibold">{audit.row_count?.toLocaleString()}</div>
            </div>
            <div className="panel-elevated p-3">
              <div className="text-[10px] text-slate-400">Longest Missing Gap</div>
              <div className="text-base font-semibold">{audit.longest_missing_gap_minutes} min</div>
            </div>
            <div className="panel-elevated p-3">
              <div className="text-[10px] text-slate-400">PV Meter Cross-Check (r)</div>
              <div className="text-base font-semibold">{audit.pv_meter_crosscheck?.inv_vs_shunt?.pearson_r ?? '—'}</div>
            </div>
            <div className="panel-elevated p-3">
              <div className="text-[10px] text-slate-400">Scale Factor</div>
              <div className="text-base font-semibold">×{audit.scale_factor}</div>
            </div>
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            Span: {audit.date_start_utc} → {audit.date_end_utc} · Major gaps (≥60 min): {audit.major_gaps_count_ge_60min}
          </div>
        </div>
      )}

      {ds?.manifests?.map((m: any, i: number) => (
        <div key={i} className="panel p-4 text-xs space-y-1 font-mono">
          <div className="font-semibold text-sm text-amber-400">{m.dataset_name || m._manifest_path}</div>
          <div className="text-slate-400">Portal: {m.portal_url || m.source_url}</div>
          <div className="text-slate-400">License: {m.license_terms}</div>
          {m.processed_sha256 && <div className="text-slate-400 truncate">SHA-256: {m.processed_sha256}</div>}
          {m.external_validity_note && <div className="text-[11px] text-slate-700 dark:text-slate-300 pt-1">{m.external_validity_note}</div>}
        </div>
      ))}

      {reg && (
        <div className="panel p-4 space-y-3">
          <h2 className="text-sm font-semibold">Selected Forecasting Models &amp; Hardware Metadata</h2>
          <div className="text-xs font-mono text-slate-400">
            GPU Detected: {reg.gpu_name || 'CPU only'} · CUDA Available: {String(reg.cuda_available)} · Git: {reg.git_revision}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 font-mono text-xs">
            {Object.entries(reg.selected_models || {}).map(([target, info]: [string, any]) => (
              <div key={target} className="panel-elevated p-3">
                <div className="text-[10px] uppercase text-slate-400">{target}</div>
                <div className="text-base font-semibold text-emerald-400">{info.model_name}</div>
                <div className="text-[11px] mt-1">Val RMSE: {info.validation_rmse_w} W</div>
                <div className="text-[11px]">Test RMSE: {info.locked_test_rmse_w} W · PICP: {(info.locked_test_picp * 100).toFixed(1)}%</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
