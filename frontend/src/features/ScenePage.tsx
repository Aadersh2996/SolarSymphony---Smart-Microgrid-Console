import React from 'react';
import { MicrogridScene3D } from '../scene/MicrogridScene3D';
import type { EnvironmentSettings, StepRow } from '../services/types';

interface Props {
  step: StepRow | null;
  dark: boolean;
  reducedMotion: boolean;
  runId: string | null;
  env?: EnvironmentSettings;
  onQuickWeather?: (presetKey: string) => void;
}

export const ScenePage: React.FC<Props> = ({ step, dark, reducedMotion, runId, env, onQuickWeather }) => {
  const [node, setNode] = React.useState<string>('pv');

  const inspectorDetails: Record<string, { title: string; rows: [string, string][] }> = {
    pv: {
      title: 'Solar PV Array (Rooftop)',
      rows: [
        ['Measured / Simulated Power', `${(step?.pv_w ?? 0).toFixed(2)} W`],
        ['Irradiance / Cloud', `${step?.irradiance_wm2 != null ? `${step.irradiance_wm2.toFixed(1)} W/m²` : 'Unavailable'} · ${step?.cloud_coverage_pct != null ? `${step.cloud_coverage_pct.toFixed(0)}%` : 'Unavailable'}`],
        ['PV Used / Curtailed', `${(step?.pv_used_w ?? 0).toFixed(1)} W / ${(step?.curtailment_w ?? 0).toFixed(1)} W`],
        ['Forecast h+1 (90% CI)', `${(step?.pv_fc_h1_w ?? 0).toFixed(1)} [${(step?.pv_fc_h1_lo_w ?? 0).toFixed(1)}, ${(step?.pv_fc_h1_hi_w ?? 0).toFixed(1)}] W`],
        ['Sun Elevation / Azimuth', step?.solar_elevation_deg != null ? `${step.solar_elevation_deg.toFixed(1)}° / ${step.solar_azimuth_deg?.toFixed(1)}°` : 'Preview'],
        ['Model Version', step?.model_pv_version ?? '—'],
      ],
    },
    battery: {
      title: 'Battery Energy Storage (LiFePO4 Sim)',
      rows: [
        ['Applied Power (B > 0 Discharge)', `${(step?.applied_b_w ?? 0) >= 0 ? '+' : ''}${(step?.applied_b_w ?? 0).toFixed(2)} W`],
        ['Requested vs Clipped', `${(step?.requested_b_w ?? 0).toFixed(2)} W · ${step?.clipped ? 'CLIPPED' : 'Unclipped'}`],
        ['Energy / SOC', `${(step?.battery_wh_after ?? 0).toFixed(2)} Wh (${((step?.soc_after ?? 0) * 100).toFixed(1)}%)`],
        ['Adaptive Reserves (Dis / Ch)', `${(step?.discharge_reserve_wh ?? 0).toFixed(2)} Wh / ${(step?.charge_headroom_wh ?? 0).toFixed(2)} Wh`],
      ],
    },
    load: {
      title: 'Building Electrical Load',
      rows: [
        ['Total Load (Crit + Flex)', `${(step?.load_w ?? 0).toFixed(2)} W`],
        ['Critical / Flexible', `${(step?.critical_load_w ?? 0).toFixed(1)} W / ${(step?.flexible_load_w ?? 0).toFixed(1)} W`],
        ['Ambient Temp / Wind', `${step?.ambient_temp_c != null ? `${step.ambient_temp_c.toFixed(1)} °C` : 'Unavailable'} · ${step?.wind_speed_ms != null ? `${step.wind_speed_ms.toFixed(1)} m/s` : 'Unavailable'}`],
        ['Unserved Load / Tasks', `${(step?.unserved_load_w ?? 0).toFixed(2)} W · ${step?.active_tasks || 'None'}`],
      ],
    },
    grid: {
      title: 'Simulated Grid Point of Connection',
      rows: [
        ['Exchange (G > 0 Import)', `${(step?.grid_w ?? 0) >= 0 ? '+' : ''}${(step?.grid_w ?? 0).toFixed(2)} W`],
        ['1-Min Grid Ramp', `${(step?.grid_ramp_w ?? 0).toFixed(2)} W/min`],
        ['Ramp Exceedance', `${(step?.ramp_exceedance_w ?? 0).toFixed(2)} W`],
        ['Direction', (step?.grid_w ?? 0) > 1 ? 'Importing from simulated grid' : (step?.grid_w ?? 0) < -1 ? 'Exporting to simulated grid' : 'Balanced'],
      ],
    },
    bus: {
      title: 'Central Energy Balance Bus',
      rows: [
        ['Net Demand (Load − PV)', `${(step?.net_demand_w ?? 0).toFixed(2)} W`],
        ['Balance Error (N − B − G)', `${(step?.energy_balance_error_w ?? 0).toExponential(2)} W`],
        ['Controller Reason', step?.reason ?? '—'],
        ['Mode / Run ID', `${step?.mode ?? '—'} · ${runId ?? 'none'}`],
      ],
    },
  };

  const info = inspectorDetails[node] || inspectorDetails.pv;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      <div className="xl:col-span-8 h-[600px]">
        <MicrogridScene3D
          step={step}
          selectedNode={node}
          onSelectNode={setNode}
          dark={dark}
          reducedMotion={reducedMotion}
          env={env}
          onQuickWeather={onQuickWeather}
        />
      </div>
      <div className="xl:col-span-4 space-y-4">
        <div className="panel p-4">
          <div className="text-[11px] font-mono uppercase tracking-wider text-amber-400 mb-1">
            Node Inspector
          </div>
          <h2 className="text-base font-semibold mb-3">{info.title}</h2>
          <div className="space-y-2">
            {info.rows.map(([k, v]) => (
              <div key={k} className="panel-elevated p-2.5 flex flex-col">
                <span className="text-[10px] uppercase tracking-wider text-slate-400">{k}</span>
                <span className="font-mono text-xs tabular-nums mt-0.5 break-all">{v}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="panel p-4 text-xs text-slate-400 space-y-1.5">
          <div className="font-semibold text-slate-900 dark:text-slate-100">Binding Sign Convention</div>
          <div className="font-mono text-[11px]">N = load_w − pv_w</div>
          <div className="font-mono text-[11px]">B &gt; 0 ⇒ Discharging into bus</div>
          <div className="font-mono text-[11px]">B &lt; 0 ⇒ Charging from bus</div>
          <div className="font-mono text-[11px]">G = N − B (&gt;0 import, &lt;0 export)</div>
          <p className="text-[11px] pt-1">
            Simulator-only visualisation. Grid exchange is simulated; not a validated physical digital twin.
          </p>
        </div>
      </div>
    </div>
  );
};
