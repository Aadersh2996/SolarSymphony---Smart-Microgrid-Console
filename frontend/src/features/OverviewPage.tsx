import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  Sun,
  Zap,
  BatteryCharging,
  UtilityPole,
  ShieldAlert,
  Activity,
  ArrowRight,
  Sliders,
  Compass,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { KPICard, EmptyState, ChartFrame } from '../components/UI';
import { EnvironmentPanel } from '../components/EnvironmentPanel';
import { ParametersPanel } from '../components/ParametersPanel';
import { MicrogridScene3D, estimateSolarAngles, type CameraPreset } from '../scene/MicrogridScene3D';
import type { EnvironmentSettings, LocationPreset, NavPage, RunSummary, StepRow } from '../services/types';

gsap.registerPlugin(ScrollTrigger);

interface Props {
  activeRun: RunSummary | null;
  manifest: any;
  steps: StepRow[];
  metrics: any;
  currentStepIdx: number;
  dark: boolean;
  reducedMotion: boolean;
  env: EnvironmentSettings;
  locations: Record<string, LocationPreset>;
  isLiveRunning: boolean;
  isPaused: boolean;
  launching: boolean;
  onChangeEnv: (next: EnvironmentSettings) => void;
  onApplyEnvRun: () => void;
  onQuickWeather: (presetKey: string) => void;
  onResetEnv: () => void;
  onPauseRun: () => void;
  onResumeRun: () => void;
  onStopRun: () => void;
  onNavigate: (p: NavPage) => void;
  onQuickLaunch: (scenario: string) => void;
}

const BEATS: { id: CameraPreset; label: string; title: string; detail: string; t: number }[] = [
  { id: 'overview', label: '01 Campus', title: 'Microgrid Overview', detail: 'Coordinated single-building solar, storage, bus, and simulated grid exchange.', t: 0.0 },
  { id: 'solar', label: '02 Solar PV', title: 'Irradiance & Rooftop Array', detail: 'Solar position, atmospheric sky dome, drifting clouds, and monocrystalline modules.', t: 0.32 },
  { id: 'battery', label: '03 Storage', title: 'LiFePO4 Battery Enclosure', detail: 'Independent energy bounds, directional efficiency (η=0.95), and SOC bar.', t: 0.64 },
  { id: 'grid', label: '04 Grid Tie', title: 'Transformer & Utility Link', detail: 'Simulated grid import/export and ramp-band enforcement across catenary lines.', t: 0.92 },
];

export const OverviewPage: React.FC<Props> = ({
  activeRun,
  manifest,
  steps,
  metrics,
  currentStepIdx,
  dark,
  reducedMotion,
  env,
  locations,
  isLiveRunning,
  isPaused,
  launching,
  onChangeEnv,
  onApplyEnvRun,
  onQuickWeather,
  onResetEnv,
  onPauseRun,
  onResumeRun,
  onStopRun,
  onNavigate,
  onQuickLaunch,
}) => {
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [followScroll, setFollowScroll] = useState<boolean>(true);
  const [scrollProgress, setScrollProgress] = useState<number>(0);
  const [activePreset, setActivePreset] = useState<CameraPreset>('overview');
  const stageRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const step = steps[currentStepIdx] || steps[steps.length - 1] || null;
  const chartSlice = steps.slice(Math.max(0, currentStepIdx - 120), currentStepIdx + 1).map((r) => ({
    t: r.step,
    pv: r.pv_w,
    load: r.load_w,
    net: r.net_demand_w,
    grid: r.grid_w,
  }));

  useEffect(() => {
    if (reducedMotion || !rootRef.current) return;
    const ctx = gsap.context(() => {
      gsap.from('.gsap-hero-item', {
        y: 16,
        opacity: 0,
        duration: 0.55,
        stagger: 0.06,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      });
    }, rootRef);
    return () => ctx.revert();
  }, [reducedMotion, activeRun?.run_id]);

  useEffect(() => {
    if (reducedMotion || !stageRef.current) return;
    const trigger = ScrollTrigger.create({
      trigger: stageRef.current,
      start: 'top 64px',
      end: 'bottom 80%',
      scrub: true,
      onUpdate: (self) => setScrollProgress(self.progress),
    });
    return () => trigger.kill();
  }, [reducedMotion, activeRun?.run_id]);

  if (!activeRun || !step) {
    return (
      <div className="space-y-6">
        <div className="panel p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-widest text-amber-400 mb-2">
              SolarSymphony · Operations Console
            </div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Renewable Energy Forecasting &amp; Smart Grid Balancing
            </h1>
            <p className="text-sm text-slate-400 mt-2 max-w-2xl">
              Launch a live streaming scenario or load a historical replay to drive the 3D microgrid,
              solar sky model, battery dispatch, and forecasting telemetry.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <button
              onClick={() => onQuickLaunch('cloud_ramp')}
              className="px-4 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 transition flex items-center gap-1.5"
            >
              Stream Cloud-Ramp Scenario <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onNavigate('simulator')}
              className="px-4 py-2.5 rounded-lg border border-slate-500/30 text-xs font-medium hover:bg-slate-500/10 transition flex items-center gap-1.5"
            >
              <Sliders className="w-3.5 h-3.5" /> Open Simulator
            </button>
          </div>
        </div>
        <EmptyState
          title="No active or completed simulation selected"
          message="Select a run from the top bar or launch a new scenario. No placeholder values are displayed."
        />
      </div>
    );
  }

  const currentBeat = BEATS.reduce((best, b) =>
    Math.abs(b.t - scrollProgress) < Math.abs(best.t - scrollProgress) ? b : best
  );
  const runSrc = activeRun.mode === 'replay' ? 'NIST NZERTF Y2' : 'Synthetic Model';

  const nodeCard = () => {
    if (!selectedNode) return null;
    const rows: Record<string, { title: string; items: [string, string][] }> = {
      pv: {
        title: 'Solar PV Array',
        items: [
          ['Output', `${step.pv_w.toFixed(1)} W`],
          ['Irradiance', step.irradiance_wm2 != null ? `${step.irradiance_wm2.toFixed(1)} W/m²` : 'Unavailable'],
          ['Forecast h+1', `${step.pv_fc_h1_w.toFixed(1)} W`],
          ['Model', step.model_pv_version],
        ],
      },
      battery: {
        title: 'Battery Enclosure',
        items: [
          ['SOC / Energy', `${(step.soc_after * 100).toFixed(1)}% · ${step.battery_wh_after.toFixed(1)} Wh`],
          ['Applied B_t', `${step.applied_b_w >= 0 ? '+' : ''}${step.applied_b_w.toFixed(1)} W`],
          ['Requested B_t', `${step.requested_b_w >= 0 ? '+' : ''}${step.requested_b_w.toFixed(1)} W`],
          ['Mode', step.applied_b_w > 1 ? 'Discharging' : step.applied_b_w < -1 ? 'Charging' : 'Standby'],
        ],
      },
      load: {
        title: 'Building Load',
        items: [
          ['Total Load', `${step.load_w.toFixed(1)} W`],
          ['Critical / Flex', `${step.critical_load_w.toFixed(1)} / ${step.flexible_load_w.toFixed(1)} W`],
          ['Ambient Temp', step.ambient_temp_c != null ? `${step.ambient_temp_c.toFixed(1)} °C` : 'Unavailable'],
          ['Unserved', `${step.unserved_load_w.toFixed(2)} W`],
        ],
      },
      grid: {
        title: 'Simulated Grid Tie',
        items: [
          ['Exchange G_t', `${step.grid_w >= 0 ? '+' : ''}${step.grid_w.toFixed(1)} W`],
          ['Direction', step.grid_w > 1 ? 'Import (Sim)' : step.grid_w < -1 ? 'Export (Sim)' : 'Balanced'],
          ['Ramp', `${step.grid_ramp_w.toFixed(1)} W/min`],
          ['Exceedance', `${step.ramp_exceedance_w.toFixed(1)} W`],
        ],
      },
      bus: {
        title: 'Main Energy Bus',
        items: [
          ['Net Demand N', `${step.net_demand_w >= 0 ? '+' : ''}${step.net_demand_w.toFixed(1)} W`],
          ['Balance Error', `${step.energy_balance_error_w.toFixed(4)} W`],
          ['Reason', step.reason],
          ['Health', step.degraded_mode ? 'DEGRADED' : 'NOMINAL'],
        ],
      },
    };
    const info = rows[selectedNode];
    if (!info) return null;
    return (
      <div className="panel-elevated p-3 text-xs space-y-1.5 border border-cyan-500/30">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-[11px] uppercase tracking-wider text-cyan-400">{info.title}</span>
          <button onClick={() => setSelectedNode(null)} className="text-[10px] font-mono text-slate-400 hover:text-slate-200">
            Clear
          </button>
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11px]">
          {info.items.map(([k, v]) => (
            <div key={k} className="truncate">
              <span className="text-slate-400 block text-[9px] uppercase">{k}</span>
              <span>{v}</span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div ref={rootRef} className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
        <div className="gsap-hero-item">
          <KPICard label="Solar PV" value={step.pv_w.toFixed(1)} unit="W" sub={step.irradiance_wm2 != null ? `GHI ${step.irradiance_wm2.toFixed(0)} W/m²` : `Fc h+1 ${step.pv_fc_h1_w.toFixed(1)} W`} icon={Sun} tone="amber" />
        </div>
        <div className="gsap-hero-item">
          <KPICard label="Building Load" value={step.load_w.toFixed(1)} unit="W" sub={`Flex ${step.flexible_load_w.toFixed(1)} W`} icon={Zap} tone="sky" />
        </div>
        <div className="gsap-hero-item">
          <KPICard label="Net Demand" value={`${step.net_demand_w >= 0 ? '+' : ''}${step.net_demand_w.toFixed(1)}`} unit="W" sub="N = Load − PV" icon={Activity} tone="slate" />
        </div>
        <div className="gsap-hero-item">
          <KPICard label="Battery SOC" value={(step.soc_after * 100).toFixed(1)} unit="%" sub={`${step.battery_wh_after.toFixed(1)} Wh · B=${step.applied_b_w >= 0 ? '+' : ''}${step.applied_b_w.toFixed(0)}W`} icon={BatteryCharging} tone="green" />
        </div>
        <div className="gsap-hero-item">
          <KPICard label="Grid Exchange" value={`${step.grid_w >= 0 ? '+' : ''}${step.grid_w.toFixed(1)}`} unit="W" sub={step.grid_w > 0 ? 'Importing (Sim)' : step.grid_w < -1 ? 'Exporting (Sim)' : 'Balanced'} icon={UtilityPole} tone={step.grid_w > 0 ? 'cyan' : 'green'} />
        </div>
        <div className="gsap-hero-item">
          <KPICard label="System Health" value={step.degraded_mode ? 'DEGRADED' : 'NOMINAL'} sub={step.fault_flags ? step.fault_flags : `Step ${step.step} · ${step.time_utc.slice(11, 16)}Z`} icon={ShieldAlert} tone={step.degraded_mode ? 'rose' : step.deficit_detected ? 'amber' : 'green'} />
        </div>
      </div>

      <div ref={stageRef} className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-8 space-y-2 xl:sticky xl:top-16">
          <div className="h-[460px] lg:h-[520px] gsap-hero-item">
            <MicrogridScene3D
              step={step}
              selectedNode={selectedNode}
              onSelectNode={setSelectedNode}
              dark={dark}
              reducedMotion={reducedMotion}
              env={env}
              cameraPreset={activePreset}
              scrollProgress={followScroll && !reducedMotion ? scrollProgress : null}
              followScroll={followScroll && !reducedMotion}
              onUserOrbit={() => setFollowScroll(false)}
              onQuickWeather={onQuickWeather}
            />
          </div>

          <div className="panel px-2.5 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              {BEATS.map((b) => (
                <button
                  key={b.id}
                  onClick={() => {
                    setActivePreset(b.id);
                    setScrollProgress(b.t);
                    setFollowScroll(false);
                  }}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-mono border transition ${
                    currentBeat.id === b.id && followScroll
                      ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-700 dark:text-cyan-300 font-semibold'
                      : 'border-slate-500/25 hover:bg-slate-500/10 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
            <button
              onClick={() => setFollowScroll((v) => !v)}
              className={`px-2.5 py-1 rounded-md text-[10px] font-mono border flex items-center gap-1 transition ${
                followScroll
                  ? 'bg-amber-500/20 border-amber-500/45 text-amber-800 dark:text-amber-300 font-semibold'
                  : 'border-slate-500/25 text-slate-700 dark:text-slate-300 hover:bg-slate-500/10'
              }`}
            >
              <Compass className="w-3 h-3" /> {followScroll ? 'Scroll Camera ON' : 'Follow Scroll'}
            </button>
          </div>
        </div>

        <div className="xl:col-span-4 space-y-3">
          {nodeCard()}

          <div className="panel p-4 space-y-2">
            <div className="text-[10px] font-mono uppercase tracking-wider text-amber-400">
              {currentBeat.label} · Scroll Camera Beat
            </div>
            <h3 className="text-sm font-semibold">{currentBeat.title}</h3>
            <p className="text-xs text-slate-400 leading-relaxed">{currentBeat.detail}</p>
          </div>

          <ChartFrame
            title="Live Power Balance"
            subtitle={`Run ${activeRun.run_id} · Step ${step.step}`}
            source={runSrc}
            runStatus={activeRun.status}
            height={215}
          >
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartSlice} margin={{ top: 6, right: 8, left: 4, bottom: 18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={dark ? '#1e293b' : '#cbd5e1'} />
                <XAxis dataKey="t" tick={{ fontSize: 10 }} stroke="#64748b" label={{ value: 'Step (1-min)', position: 'insideBottom', offset: -10, fontSize: 10, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 10 }} stroke="#64748b" width={48} label={{ value: 'W', angle: -90, position: 'insideLeft', fontSize: 10, fill: '#64748b' }} />
                <Tooltip contentStyle={{ backgroundColor: dark ? '#0d141f' : '#ffffff', borderColor: dark ? '#334155' : '#cbd5e1', fontSize: 11 }} />
                <Legend wrapperStyle={{ fontSize: 10, paddingTop: 4 }} />
                <Area type="monotone" dataKey="pv" name="PV (W)" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.16} strokeWidth={1.6} isAnimationActive={false} />
                <Area type="monotone" dataKey="load" name="Load (W)" stroke="#0284c7" fill="#0284c7" fillOpacity={0.12} strokeWidth={1.6} isAnimationActive={false} />
                <Area type="monotone" dataKey="grid" name="Grid (W)" stroke="#10b981" fill="none" strokeWidth={1.4} strokeDasharray="4 2" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </ChartFrame>

          <div className="panel p-3.5 text-xs grid grid-cols-2 gap-2.5 font-mono">
            <div>
              <span className="text-slate-400 block text-[9px] uppercase">Decision Reason</span>
              <span className="text-[11px] break-all">{step.reason}</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[9px] uppercase">Ramp Exceedance</span>
              <span>{metrics?.cumulative_ramp_exceedance_w?.toFixed(1) ?? '0.0'} W</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[9px] uppercase">Throughput</span>
              <span>{metrics?.battery_throughput_wh?.toFixed(2) ?? '—'} Wh</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[9px] uppercase">Sun Elev / Az</span>
              <span>
                {(() => {
                  if (env.visualPreview) {
                    const ang = estimateSolarAngles(env.latitudeDeg, env.longitudeDeg, env.timeOfDay);
                    return `${ang.elev.toFixed(0)}° / ${ang.az.toFixed(0)}°`;
                  }
                  if (step.solar_elevation_deg != null) {
                    return `${step.solar_elevation_deg.toFixed(0)}° / ${step.solar_azimuth_deg?.toFixed(0)}°`;
                  }
                  const isReplay = activeRun.mode === 'replay';
                  const ang = estimateSolarAngles(
                    isReplay ? 39.1434 : env.latitudeDeg,
                    isReplay ? -77.2014 : env.longitudeDeg,
                    step.time_utc
                  );
                  return `${ang.elev.toFixed(0)}° / ${ang.az.toFixed(0)}°`;
                })()}
              </span>
            </div>
            <button
              onClick={() => onNavigate('control')}
              className="col-span-2 mt-1 py-1.5 rounded-md border border-cyan-500/30 text-cyan-400 hover:bg-cyan-500/10 text-[11px] transition"
            >
              Inspect All 11 Telemetry &amp; Weather Charts →
            </button>
          </div>
        </div>
      </div>

      <EnvironmentPanel
        env={env}
        locations={locations}
        isReplayMode={activeRun.mode === 'replay'}
        isLiveRunning={isLiveRunning}
        isPaused={isPaused}
        launching={launching}
        onChange={onChangeEnv}
        onApplyRun={onApplyEnvRun}
        onReset={onResetEnv}
        onPause={onPauseRun}
        onResume={onResumeRun}
        onStop={onStopRun}
      />

      <ParametersPanel activeRun={activeRun} step={step} manifest={manifest} metrics={metrics} />
    </div>
  );
};
