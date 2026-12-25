import React from 'react';
import { ChevronDown, Database } from 'lucide-react';
import { SourceChip, type SourceKind } from './UI';
import type { RunSummary, StepRow } from '../services/types';

interface ParamRow {
  name: string;
  value: string;
  unit: string;
  source: SourceKind;
}

interface Props {
  activeRun: RunSummary | null;
  step: StepRow | null;
  manifest: any;
  metrics?: any;
}

function fmt(val: number | null | undefined, digits = 1): string {
  return val == null || !Number.isFinite(val) ? 'Unavailable' : val.toFixed(digits);
}

export const ParametersPanel: React.FC<Props> = ({ activeRun, step, manifest, metrics }) => {
  const pc = manifest?.plant_config;
  const tm = manifest?.trace_meta;
  const isReplay = activeRun?.mode === 'replay';
  const wxSource: SourceKind = isReplay ? 'observed' : tm?.has_env_override ? 'override' : 'configured';

  const inputs: ParamRow[] = [
    { name: 'Solar Irradiance', value: fmt(step?.irradiance_wm2, 1), unit: 'W/m²', source: step?.irradiance_wm2 != null ? wxSource : 'unavailable' },
    { name: 'Ambient Temperature', value: fmt(step?.ambient_temp_c, 1), unit: '°C', source: step?.ambient_temp_c != null ? wxSource : 'unavailable' },
    { name: 'Cloud Coverage', value: fmt(step?.cloud_coverage_pct, 1), unit: '%', source: step?.cloud_coverage_pct != null ? (tm?.has_env_override ? 'override' : 'configured') : 'unavailable' },
    { name: 'Wind Speed', value: fmt(step?.wind_speed_ms, 2), unit: 'm/s', source: step?.wind_speed_ms != null ? wxSource : 'unavailable' },
    { name: 'PV Capacity', value: fmt(tm?.pv_capacity_w ?? (isReplay ? 411.4 : null), 1), unit: 'W', source: tm?.pv_capacity_w != null ? (tm?.has_env_override ? 'override' : 'configured') : isReplay ? 'observed' : 'unavailable' },
    { name: 'Battery Capacity', value: fmt(pc?.capacity_wh ?? 500, 0), unit: 'Wh', source: 'configured' },
    { name: 'Initial SOC', value: fmt((pc?.initial_soc ?? tm?.initial_soc ?? 0.5) * 100, 1), unit: '%', source: 'configured' },
    { name: 'Charge / Discharge Max', value: `${pc?.max_charge_w ?? 400} / ${pc?.max_discharge_w ?? 400}`, unit: 'W', source: 'configured' },
    { name: 'Efficiency (η_ch / η_dis)', value: `${pc?.eta_charge ?? 0.95} / ${pc?.eta_discharge ?? 0.95}`, unit: 'directional', source: 'configured' },
    { name: 'Grid Supply Limit', value: pc?.grid_import_limit_w === 0 ? 'Islanded (0)' : pc?.grid_import_limit_w != null ? `${Number(pc.grid_import_limit_w).toFixed(0)}` : 'Scenario', unit: pc?.grid_import_limit_w != null ? 'W' : 'mode', source: 'configured' },
    { name: 'Grid Ramp Limit', value: fmt(pc?.ramp_limit_w_per_min ?? 100, 0), unit: 'W/min', source: 'configured' },
    { name: 'Controller / Seed', value: activeRun ? `${activeRun.controller} · ${activeRun.seed}` : 'Unavailable', unit: 'policy', source: activeRun ? 'configured' : 'unavailable' },
    { name: 'Step Duration', value: fmt(pc?.step_seconds ?? 60, 0), unit: 's', source: 'configured' },
  ];

  const outputs: ParamRow[] = [
    { name: 'Solar Generation (PV)', value: fmt(step?.pv_w, 2), unit: 'W', source: step ? (isReplay ? 'observed' : 'calculated') : 'unavailable' },
    { name: 'Building Demand (Load)', value: fmt(step?.load_w, 2), unit: 'W', source: step ? (isReplay ? 'observed' : 'calculated') : 'unavailable' },
    { name: 'Net Demand (Load − PV)', value: fmt(step?.net_demand_w, 2), unit: 'W', source: step ? 'calculated' : 'unavailable' },
    { name: 'Requested Battery Power', value: fmt(step?.requested_b_w, 2), unit: 'W', source: step ? 'calculated' : 'unavailable' },
    { name: 'Applied Battery Power', value: fmt(step?.applied_b_w, 2), unit: 'W', source: step ? 'calculated' : 'unavailable' },
    { name: 'Battery SOC / Energy', value: step ? `${(step.soc_after * 100).toFixed(1)}% · ${step.battery_wh_after.toFixed(1)}` : 'Unavailable', unit: '% / Wh', source: step ? 'calculated' : 'unavailable' },
    { name: 'Grid Exchange (+Import)', value: fmt(step?.grid_w, 2), unit: 'W', source: step ? 'calculated' : 'unavailable' },
    { name: 'Grid Ramp Change', value: fmt(step?.grid_ramp_w, 2), unit: 'W/min', source: step ? 'calculated' : 'unavailable' },
    { name: 'Curtailed / Unserved (Inst.)', value: step ? `${step.curtailment_w.toFixed(2)} / ${step.unserved_load_w.toFixed(2)}` : 'Unavailable', unit: 'W', source: step ? 'calculated' : 'unavailable' },
    { name: 'Curtailed / Unserved (Run)', value: metrics ? `${Number(metrics.curtailment_wh ?? 0).toFixed(2)} / ${Number(metrics.unserved_demand_wh ?? 0).toFixed(2)}` : 'Unavailable', unit: 'Wh', source: metrics ? 'calculated' : 'unavailable' },
    { name: 'PV Forecast h+1 (90% CI)', value: step ? `${step.pv_fc_h1_w.toFixed(1)} [${step.pv_fc_h1_lo_w.toFixed(1)}, ${step.pv_fc_h1_hi_w.toFixed(1)}]` : 'Unavailable', unit: 'W', source: step ? 'forecast' : 'unavailable' },
    { name: 'Load Forecast h+1 (90% CI)', value: step ? `${step.load_fc_h1_w.toFixed(1)} [${step.load_fc_h1_lo_w.toFixed(1)}, ${step.load_fc_h1_hi_w.toFixed(1)}]` : 'Unavailable', unit: 'W', source: step ? 'forecast' : 'unavailable' },
    { name: 'Fault / Quality Status', value: step ? (step.degraded_mode ? `DEGRADED (${step.fault_flags || 'check'})` : step.quality) : 'Unavailable', unit: 'state', source: step ? 'calculated' : 'unavailable' },
  ];

  const renderTable = (title: string, rows: ParamRow[]) => (
    <details className="panel-elevated overflow-hidden group">
      <summary className="px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer select-none hover:bg-slate-500/5">
        <span>
          <span className="block text-[10px] font-mono uppercase tracking-[0.14em] text-slate-500 dark:text-slate-300 font-semibold">{title}</span>
          <span className="block text-[10px] text-slate-400 mt-0.5">{rows.length} parameters · expand for values, units &amp; source</span>
        </span>
        <ChevronDown className="w-4 h-4 text-slate-400 transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-3 pb-3 pt-1 overflow-x-auto border-t border-slate-500/15">
        <table className="w-full text-[11px]">
          <thead>
            <tr className="border-b border-slate-500/20 text-slate-400 text-left">
              <th className="py-1.5 pr-2 font-medium">Parameter</th>
              <th className="py-1.5 pr-2 font-medium">Value</th>
              <th className="py-1.5 pr-2 font-medium">Unit</th>
              <th className="py-1.5 font-medium">Source</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} className="border-b border-slate-500/10 last:border-0 hover:bg-slate-500/5">
                <td className="py-1.5 pr-2 text-slate-700 dark:text-slate-200">{r.name}</td>
                <td className={`py-1.5 pr-2 font-mono tabular-nums ${r.value === 'Unavailable' ? 'text-slate-400 italic' : 'font-medium'}`}>
                  {r.value}
                </td>
                <td className="py-1.5 pr-2 font-mono text-slate-400">{r.unit}</td>
                <td className="py-1.5"><SourceChip kind={r.source} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );

  return (
    <div className="panel p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-cyan-400" />
          <div>
            <h2 className="text-sm font-display font-semibold">Simulation Parameters (Inputs &amp; Outputs)</h2>
            <p className="text-[11px] text-slate-400">
              Sign convention: N = Load − PV · B &gt; 0 Discharge · G = N − B (+Import) · Missing values show Unavailable.
            </p>
          </div>
        </div>
        {step && <span className="text-[10px] font-mono text-slate-400">Step {step.step} · {step.time_utc.slice(0, 19)}Z</span>}
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {renderTable('Configured Inputs & Environment', inputs)}
        {renderTable('Live Telemetry & Calculated Outputs', outputs)}
      </div>
    </div>
  );
};
