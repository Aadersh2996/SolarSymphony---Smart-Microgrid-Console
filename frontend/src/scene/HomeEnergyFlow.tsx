import React from 'react';
import { Sun, Home, BatteryCharging, Battery, UtilityPole } from 'lucide-react';
import type { StepRow } from '../services/types';

interface Props {
  step: StepRow | null;
  dark?: boolean;
  reducedMotion?: boolean;
  onSelectNode?: (node: string) => void;
}

export const HomeEnergyFlow: React.FC<Props> = ({
  step,
  dark = true,
  reducedMotion = false,
  onSelectNode,
}) => {
  const pvW = Math.max(0, step?.pv_w ?? 0);
  const loadW = Math.max(0, step?.load_w ?? 0);
  const batW = step?.applied_b_w ?? 0;
  const gridW = step?.grid_w ?? 0;
  const socPct = Math.round((step?.soc_after ?? 0) * 100);

  const pvActive = pvW > 2;
  const batDischarging = batW > 2;
  const batCharging = batW < -2;
  const gridImporting = gridW > 2;
  const gridExporting = gridW < -2;

  const speedFor = (w: number) =>
    `${Math.max(1.1, 3.0 - Math.min(1.9, Math.abs(w) / 180)).toFixed(2)}s`;

  const idleStroke = dark ? '#334155' : '#cbd5e1';
  const cardFill = dark ? '#0b1526' : '#ffffff';
  const cardStroke = dark ? '#1e334d' : '#cbd5e1';
  const textMain = dark ? '#f1f5f9' : '#0f172a';
  const textSub = dark ? '#94a3b8' : '#475569';
  const haloFill = dark ? '#0f1f36' : '#e2ecf6';

  const batLabel = batDischarging
    ? `Discharging (+${Math.round(batW)} W)`
    : batCharging
    ? `Charging (${Math.round(batW)} W)`
    : 'Standby';
  const gridLabel = gridImporting
    ? `Importing (+${Math.round(gridW)} W)`
    : gridExporting
    ? `Exporting (${Math.round(gridW)} W)`
    : 'Balanced';

  return (
    <div
      className={`relative w-full h-full flex items-center justify-center rounded-xl border p-4 overflow-hidden select-none ${
        dark
          ? 'bg-[#060d19] border-cyan-500/20'
          : 'bg-[#f4f8fc] border-slate-300/70'
      }`}
    >
      <svg
        viewBox="0 0 820 360"
        className="w-full max-w-4xl h-auto overflow-visible"
        role="img"
        aria-label="Live energy flow between solar roof, building, battery, and simulated power grid"
      >
        <defs>
          <filter id="ssFlowGlow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <ellipse cx="410" cy="185" rx="340" ry="145" fill={haloFill} opacity={dark ? 0.55 : 0.72} />

        {/* Solar -> Building */}
        <path
          d="M 410 88 L 410 144"
          stroke={pvActive ? '#f59e0b' : idleStroke}
          strokeWidth={pvActive ? 5 : 3}
          strokeLinecap="round"
          strokeDasharray={pvActive ? undefined : '6 6'}
          fill="none"
        />
        {pvActive && !reducedMotion &&
          [0, 0.33, 0.66].map((offset) => (
            <circle key={`pv-${offset}`} r="5" fill="#fbbf24" filter="url(#ssFlowGlow)">
              <animateMotion dur={speedFor(pvW)} repeatCount="indefinite" begin={`-${offset * 2}s`} path="M 410 88 L 410 144" />
            </circle>
          ))}

        {/* Battery <-> Building */}
        <path
          d="M 220 202 L 330 202"
          stroke={batDischarging ? '#10b981' : batCharging ? '#22d3ee' : idleStroke}
          strokeWidth={batDischarging || batCharging ? 5 : 3}
          strokeLinecap="round"
          strokeDasharray={batDischarging || batCharging ? undefined : '6 6'}
          fill="none"
        />
        {(batDischarging || batCharging) && !reducedMotion &&
          [0, 0.5].map((offset) => (
            <circle key={`bat-${offset}`} r="5" fill={batDischarging ? '#34d399' : '#22d3ee'} filter="url(#ssFlowGlow)">
              <animateMotion
                dur={speedFor(batW)}
                repeatCount="indefinite"
                begin={`-${offset * 1.4}s`}
                path={batDischarging ? 'M 220 202 L 330 202' : 'M 330 202 L 220 202'}
              />
            </circle>
          ))}

        {/* Grid <-> Building */}
        <path
          d="M 490 202 L 600 202"
          stroke={gridImporting ? '#38bdf8' : gridExporting ? '#10b981' : idleStroke}
          strokeWidth={gridImporting || gridExporting ? 5 : 3}
          strokeLinecap="round"
          strokeDasharray={gridImporting || gridExporting ? undefined : '6 6'}
          fill="none"
        />
        {(gridImporting || gridExporting) && !reducedMotion &&
          [0, 0.5].map((offset) => (
            <circle key={`grd-${offset}`} r="5" fill={gridImporting ? '#38bdf8' : '#34d399'} filter="url(#ssFlowGlow)">
              <animateMotion
                dur={speedFor(gridW)}
                repeatCount="indefinite"
                begin={`-${offset * 1.4}s`}
                path={gridImporting ? 'M 600 202 L 490 202' : 'M 490 202 L 600 202'}
              />
            </circle>
          ))}

        {/* Solar Node */}
        <g transform="translate(320, 12)" className="cursor-pointer" onClick={() => onSelectNode?.('pv')}>
          <rect width="180" height="76" rx="16" fill={cardFill} stroke={pvActive ? '#f59e0b' : cardStroke} strokeWidth="2" />
          <foreignObject x="14" y="20" width="36" height="36">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
              <Sun className="w-5 h-5" />
            </div>
          </foreignObject>
          <text x="62" y="34" fontSize="11" fontWeight="700" fill={textSub}>SOLAR PV ROOF</text>
          <text x="62" y="57" fontSize="18" fontWeight="800" fill={textMain}>{pvW.toFixed(1)} W</text>
        </g>

        {/* Battery Node */}
        <g transform="translate(30, 152)" className="cursor-pointer" onClick={() => onSelectNode?.('battery')}>
          <rect width="190" height="100" rx="16" fill={cardFill} stroke={batDischarging ? '#10b981' : batCharging ? '#22d3ee' : cardStroke} strokeWidth="2" />
          <foreignObject x="14" y="18" width="36" height="36">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
              {batCharging ? <BatteryCharging className="w-5 h-5" /> : <Battery className="w-5 h-5" />}
            </div>
          </foreignObject>
          <text x="62" y="32" fontSize="11" fontWeight="700" fill={textSub}>BATTERY · {socPct}%</text>
          <text x="62" y="53" fontSize="14" fontWeight="700" fill={textMain}>{batLabel}</text>
          <rect x="16" y="72" width="158" height="10" rx="5" fill={dark ? '#1e293b' : '#e2e8f0'} />
          <rect x="16" y="72" width={Math.max(8, Math.min(158, (socPct / 100) * 158))} height="10" rx="5" fill={socPct < 20 ? '#fb7185' : socPct < 35 ? '#fbbf24' : '#34d399'} />
        </g>

        {/* Building Node */}
        <g transform="translate(330, 144)" className="cursor-pointer" onClick={() => onSelectNode?.('load')}>
          <rect width="160" height="116" rx="18" fill={cardFill} stroke={dark ? '#38bdf8' : '#0284c7'} strokeWidth="2.5" />
          <foreignObject x="58" y="16" width="44" height="44">
            <div className="w-11 h-11 rounded-2xl bg-sky-500/20 text-sky-400 flex items-center justify-center">
              <Home className="w-6 h-6" />
            </div>
          </foreignObject>
          <text x="80" y="78" textAnchor="middle" fontSize="11" fontWeight="700" fill={textSub}>BUILDING LOAD</text>
          <text x="80" y="101" textAnchor="middle" fontSize="20" fontWeight="800" fill={textMain}>{loadW.toFixed(1)} W</text>
        </g>

        {/* Grid Node */}
        <g transform="translate(600, 152)" className="cursor-pointer" onClick={() => onSelectNode?.('grid')}>
          <rect width="190" height="100" rx="16" fill={cardFill} stroke={gridImporting ? '#38bdf8' : gridExporting ? '#10b981' : cardStroke} strokeWidth="2" />
          <foreignObject x="14" y="18" width="36" height="36">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/20 text-cyan-400 flex items-center justify-center">
              <UtilityPole className="w-5 h-5" />
            </div>
          </foreignObject>
          <text x="62" y="32" fontSize="11" fontWeight="700" fill={textSub}>GRID TIE (SIM)</text>
          <text x="62" y="53" fontSize="14" fontWeight="700" fill={textMain}>{gridLabel}</text>
          <text x="16" y="82" fontSize="10" fontFamily="monospace" fill={textSub}>
            Net Demand N = {((step?.net_demand_w ?? 0) >= 0 ? '+' : '') + (step?.net_demand_w ?? 0).toFixed(1)} W
          </text>
        </g>

        <text x="410" y="330" textAnchor="middle" fontSize="11" fontFamily="monospace" fill={textSub}>
          N = Load − PV · B &gt; 0 Discharge · G = N − B (+Import) · Click any node to inspect · Simulated Plant
        </text>
      </svg>
    </div>
  );
};
