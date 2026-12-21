import React from 'react';
import { Sun, BatteryCharging, Home, UtilityPole, ArrowRight, ArrowLeft } from 'lucide-react';
import type { StepRow } from '../services/types';

interface Props {
  step: StepRow | null;
  selectedNode: string | null;
  onSelectNode: (node: string) => void;
  reducedMotion?: boolean;
}

/**
 * Accessible 2D SVG schematic fallback for WebGL-disabled environments or reduced motion.
 * Strictly obeys binding sign convention:
 *   B_t > 0 => Battery discharging INTO bus; B_t < 0 => Charging FROM bus.
 *   G_t > 0 => Grid import INTO bus; G_t < 0 => Grid export FROM bus.
 */
export const MicrogridSchematic2D: React.FC<Props> = ({
  step,
  selectedNode,
  onSelectNode,
}) => {
  const pv = step?.pv_w ?? 0;
  const load = step?.load_w ?? 0;
  const batW = step?.applied_b_w ?? 0;
  const gridW = step?.grid_w ?? 0;
  const soc = (step?.soc_after ?? 0.5) * 100;

  const nodes = [
    {
      id: 'pv',
      label: 'Solar PV Array',
      value: `${pv.toFixed(1)} W`,
      sub: 'Generation (>= 0 W)',
      icon: Sun,
      accent: 'text-amber-400 border-amber-500/40 bg-amber-500/10',
      flow: pv > 1 ? 'Exporting to Bus' : 'Idle / Night',
    },
    {
      id: 'battery',
      label: 'LiFePO4 Battery',
      value: `${batW >= 0 ? '+' : ''}${batW.toFixed(1)} W`,
      sub: `SOC ${soc.toFixed(1)}% · ${(step?.battery_wh_after ?? 250).toFixed(1)} Wh`,
      icon: BatteryCharging,
      accent: 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10',
      flow: batW > 1 ? 'Discharging (B > 0)' : batW < -1 ? 'Charging (B < 0)' : 'Standby (B = 0)',
    },
    {
      id: 'load',
      label: 'Building Load',
      value: `${load.toFixed(1)} W`,
      sub: `Flex ${(step?.flexible_load_w ?? 0).toFixed(1)} W`,
      icon: Home,
      accent: 'text-sky-400 border-sky-500/40 bg-sky-500/10',
      flow: 'Consuming from Bus',
    },
    {
      id: 'grid',
      label: 'Simulated Grid',
      value: `${gridW >= 0 ? '+' : ''}${gridW.toFixed(1)} W`,
      sub: 'Point of Connection (Simulated)',
      icon: UtilityPole,
      accent:
        gridW > 1
          ? 'text-cyan-400 border-cyan-500/40 bg-cyan-500/10'
          : 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10',
      flow: gridW > 1 ? 'Importing (G > 0)' : gridW < -1 ? 'Exporting (G < 0)' : 'Balanced (G = 0)',
    },
  ];

  return (
    <div
      className="relative flex flex-col items-center justify-center w-full h-full min-h-[340px] p-6 panel overflow-hidden"
      role="region"
      aria-label="2D microgrid power flow schematic"
    >
      <div className="absolute top-3 left-4 text-[11px] font-mono uppercase tracking-wider text-slate-400">
        2D Accessible Schematic · Sign: B&gt;0 Discharge · G&gt;0 Import
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 items-center w-full max-w-3xl mt-4">
        <button
          onClick={() => onSelectNode('pv')}
          className={`p-4 rounded-xl border text-left transition ${nodes[0].accent} ${selectedNode === 'pv' ? 'ring-2 ring-amber-400' : ''}`}
        >
          <Sun className="w-5 h-5 mb-2" />
          <div className="text-xs opacity-80">{nodes[0].label}</div>
          <div className="text-xl font-mono font-semibold tabular-nums">{nodes[0].value}</div>
          <div className="text-[11px] opacity-70 mt-1">{nodes[0].flow}</div>
        </button>

        <div className="flex flex-col items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
            <ArrowRight className="w-4 h-4 text-amber-400" />
            <span>DC/AC Bus</span>
            <ArrowRight className="w-4 h-4 text-sky-400" />
          </div>
          <div className="w-full p-3 rounded-lg border border-slate-500/30 bg-slate-500/10 text-center">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Net Demand (L − PV)</div>
            <div className="text-lg font-mono font-bold tabular-nums">
              {((step?.net_demand_w ?? 0) >= 0 ? '+' : '') + (step?.net_demand_w ?? 0).toFixed(1)} W
            </div>
            <div className="text-[11px] text-slate-400 mt-1 truncate" title={step?.reason}>
              {step?.reason ?? 'idle'}
            </div>
          </div>
          <div className="flex items-center gap-4 text-[11px] font-mono text-slate-400">
            <span className="flex items-center gap-1">
              {batW > 0 ? <ArrowLeft className="w-3.5 h-3.5 text-emerald-400" /> : <ArrowRight className="w-3.5 h-3.5 text-cyan-400" />}
              Batt
            </span>
            <span className="flex items-center gap-1">
              {gridW > 0 ? <ArrowLeft className="w-3.5 h-3.5 text-cyan-400" /> : <ArrowRight className="w-3.5 h-3.5 text-emerald-400" />}
              Grid
            </span>
          </div>
        </div>

        <button
          onClick={() => onSelectNode('load')}
          className={`p-4 rounded-xl border text-left transition ${nodes[2].accent} ${selectedNode === 'load' ? 'ring-2 ring-sky-400' : ''}`}
        >
          <Home className="w-5 h-5 mb-2" />
          <div className="text-xs opacity-80">{nodes[2].label}</div>
          <div className="text-xl font-mono font-semibold tabular-nums">{nodes[2].value}</div>
          <div className="text-[11px] opacity-70 mt-1">{nodes[2].sub}</div>
        </button>

        <button
          onClick={() => onSelectNode('battery')}
          className={`p-4 rounded-xl border text-left transition ${nodes[1].accent} ${selectedNode === 'battery' ? 'ring-2 ring-emerald-400' : ''}`}
        >
          <BatteryCharging className="w-5 h-5 mb-2" />
          <div className="text-xs opacity-80">{nodes[1].label}</div>
          <div className="text-xl font-mono font-semibold tabular-nums">{nodes[1].value}</div>
          <div className="text-[11px] opacity-70 mt-1">{nodes[1].sub}</div>
        </button>

        <div className="hidden sm:flex items-center justify-center text-[11px] text-slate-500 font-mono">
          G = N − B
        </div>

        <button
          onClick={() => onSelectNode('grid')}
          className={`p-4 rounded-xl border text-left transition ${nodes[3].accent} ${selectedNode === 'grid' ? 'ring-2 ring-cyan-400' : ''}`}
        >
          <UtilityPole className="w-5 h-5 mb-2" />
          <div className="text-xs opacity-80">{nodes[3].label}</div>
          <div className="text-xl font-mono font-semibold tabular-nums">{nodes[3].value}</div>
          <div className="text-[11px] opacity-70 mt-1">{nodes[3].flow}</div>
        </button>
      </div>
    </div>
  );
};
