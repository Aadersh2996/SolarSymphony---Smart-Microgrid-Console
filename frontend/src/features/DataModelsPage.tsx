import React, { useEffect, useState } from 'react';
import { Database, Cpu, ShieldCheck, Activity } from 'lucide-react';
import { api } from '../services/api';
import { KPICard, SectionHeader } from '../components/UI';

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
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Provenance, Quality & Model Registry"
        title="Data & Models"
        subtitle="Real checksummed NIST NZERTF Year 2 dataset (scaled ×0.04 for simulation rig; raw physical channels preserved). Not representative of an Indian campus climate without local validation."
      />

      {audit && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <KPICard label="Total 1-Min Rows" value={audit.row_count?.toLocaleString() ?? '—'} icon={Database} tone="cyan" />
            <KPICard label="Longest Gap" value={String(audit.longest_missing_gap_minutes ?? '—')} unit="min" sub={`Major gaps (≥60m): ${audit.major_gaps_count_ge_60min ?? 0}`} icon={Activity} tone="amber" />
            <KPICard label="PV Cross-Check (r)" value={String(audit.pv_meter_crosscheck?.inv_vs_shunt?.pearson_r ?? '—')} sub="Inverter vs shunt" icon={ShieldCheck} tone="green" />
            <KPICard label="Scale Factor" value={`×${audit.scale_factor}`} sub="Raw channels preserved" icon={Cpu} tone="sky" />
          </div>
          <div className="panel px-4 py-2.5 text-[11px] font-mono text-slate-400">
            Span: {audit.date_start_utc} → {audit.date_end_utc}
          </div>
        </div>
      )}

      {reg && (
        <div className="panel p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-display font-semibold">Selected Forecasting Models &amp; Hardware Metadata</h2>
            <span className="text-[11px] font-mono text-slate-400">
              GPU: {reg.gpu_name || 'CPU only'} · CUDA: {String(reg.cuda_available)} · Git: {reg.git_revision}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 font-mono text-xs">
            {Object.entries(reg.selected_models || {}).map(([target, info]: [string, any]) => {
              const picpPct = Math.min(100, Math.round((info.locked_test_picp ?? 0) * 100));
              return (
                <div key={target} className="panel-elevated p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase text-slate-400">{target}</span>
                    <span className="px-1.5 py-0.5 rounded border border-emerald-500/30 bg-emerald-500/12 text-emerald-400 text-[9.5px] font-semibold">
                      SELECTED
                    </span>
                  </div>
                  <div className="text-base font-display font-semibold text-emerald-400">{info.model_name}</div>
                  <div className="text-[11px]">Val RMSE: <strong>{info.validation_rmse_w} W</strong> · Test RMSE: <strong>{info.locked_test_rmse_w} W</strong></div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>90% PICP Coverage</span>
                      <span>{(info.locked_test_picp * 100).toFixed(1)}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-500/20 overflow-hidden">
                      <div className="h-full rounded-full bg-cyan-500" style={{ width: `${picpPct}%` }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {ds?.manifests?.map((m: any, i: number) => (
          <div key={i} className="panel p-4 text-xs space-y-1.5 font-mono">
            <div className="font-display font-semibold text-sm text-amber-400">{m.dataset_name || m._manifest_path}</div>
            <div className="text-slate-400 break-all">Portal: {m.portal_url || m.source_url}</div>
            <div className="text-slate-400">License: {m.license_terms}</div>
            {m.processed_sha256 && <div className="text-slate-400 truncate">SHA-256: {m.processed_sha256}</div>}
            {m.external_validity_note && (
              <div className="text-[11px] font-sans text-slate-700 dark:text-slate-300 pt-1">
                {m.external_validity_note}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
