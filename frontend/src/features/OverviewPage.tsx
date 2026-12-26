import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Clock,
  Cpu,
  Play,
  Pause,
  RotateCcw,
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
import { getChartPalette } from '../services/chartTheme';
import {
  buildStoryHeadline,
  friendlyController,
  friendlyReason,
  friendlyRunTitle,
  GUIDED_PRESETS,
  type DemoPresetSpec,
} from '../services/plainEnglish';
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
  playing: boolean;
  onTogglePlay: () => void;
  onResetStep: () => void;
  onScrubStep: (idx: number) => void;
  onChangeEnv: (next: EnvironmentSettings) => void;
  onApplyEnvRun: () => void;
  onQuickWeather: (presetKey: string) => void;
  onResetEnv: () => void;
  onPauseRun: () => void;
  onResumeRun: () => void;
  onStopRun: () => void;
  onNavigate: (p: NavPage) => void;
  onQuickLaunch: (scenario: string) => void;
  presenter?: boolean;
  onLaunchPreset?: (preset: DemoPresetSpec) => void;
  enableBloom?: boolean;
  enableVignette?: boolean;
  enableGrade?: boolean;
  dpr?: [number, number];
  bloomIntensityDark?: number;
  bloomIntensityLight?: number;
  envScale?: number;
  exposure?: number;
  rainCount?: number;
  particleCount?: number;
  qualityLabel?: string;
  grassCount?: number;
  shadowMapSize?: number;
}

const BEATS: { id: CameraPreset; label: string; title: string; detail: string; t: number }[] = [
  { id: 'overview', label: '01 Campus', title: 'Microgrid Overview', detail: 'Coordinated single-building solar, storage, smart bus, and simulated grid tie.', t: 0.0 },
  { id: 'solar', label: '02 Solar PV', title: 'Irradiance & Rooftop Array', detail: 'Solar position, atmospheric sky dome, drifting clouds, and monocrystalline modules.', t: 0.28 },
  { id: 'battery', label: '03 Storage', title: 'LiFePO4 Battery Enclosure', detail: 'Independent energy bounds, directional efficiency (η=0.95), and live SOC gauge.', t: 0.54 },
  { id: 'building', label: '04 Building', title: 'Demand & Inverter Interface', detail: 'Wall-mounted combiner/inverter telemetry, HVAC fan load, and architectural lighting.', t: 0.76 },
  { id: 'grid', label: '05 Grid Tie', title: 'Transformer & Utility Link', detail: 'Simulated grid import/export and ramp-band enforcement across catenary lines.', t: 0.94 },
];

function fmtDelta(cur: number, prev: number | undefined, unit: string): string | null {
  if (prev === undefined || !Number.isFinite(prev)) return null;
  const d = cur - prev;
  if (Math.abs(d) < 0.05) return `0.0 ${unit}`;
  return `${d > 0 ? '+' : ''}${d.toFixed(1)} ${unit}`;
}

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
  playing,
  onTogglePlay,
  onResetStep,
  onScrubStep,
  onChangeEnv,
  onApplyEnvRun,
  onQuickWeather,
  onResetEnv,
  onPauseRun,
  onResumeRun,
  onStopRun,
  onNavigate,
  onQuickLaunch,
  presenter = false,
  onLaunchPreset,
  enableBloom,
  enableVignette,
  enableGrade,
  dpr,
  bloomIntensityDark,
  bloomIntensityLight,
  envScale,
  exposure,
  rainCount,
  particleCount,
  qualityLabel,
  grassCount,
  shadowMapSize,
}) => {
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [followScroll, setFollowScroll] = useState<boolean>(true);
  const [scrollProgress, setScrollProgress] = useState<number>(0);
  const [activePreset, setActivePreset] = useState<CameraPreset>('overview');
  const stageRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const cp = getChartPalette(dark);

  const step = steps[currentStepIdx] || steps[steps.length - 1] || null;
  const prev15 = currentStepIdx >= 15 ? steps[currentStepIdx - 15] : undefined;
  const sparkSlice = useMemo(
    () => steps.slice(Math.max(0, currentStepIdx - 42), currentStepIdx + 1),
    [steps, currentStepIdx]
  );

  const recentEvents = useMemo(() => {
    const out: { step: number; kind: string; text: string; tone: string }[] = [];
    const windowRows = steps.slice(Math.max(0, currentStepIdx - 60), currentStepIdx + 1);
    for (let i = windowRows.length - 1; i >= 0 && out.length < 5; i--) {
      const r = windowRows[i];
      if (r.degraded_mode) {
        out.push({ step: r.step, kind: 'DEGRADED', text: r.fault_flags || 'Fallback active', tone: 'text-rose-400 border-rose-500/35 bg-rose-500/10' });
      } else if (r.ramp_exceedance_w > 0.5) {
        out.push({ step: r.step, kind: 'RAMP EXC', text: `${r.ramp_exceedance_w.toFixed(1)} W over band`, tone: 'text-amber-400 border-amber-500/35 bg-amber-500/10' });
      } else if (r.deficit_detected) {
        out.push({ step: r.step, kind: 'DEFICIT', text: `Peak ${r.deficit_peak_w.toFixed(0)} W projected`, tone: 'text-amber-400 border-amber-500/35 bg-amber-500/10' });
      } else if (r.clipped) {
        out.push({ step: r.step, kind: 'CLIPPED', text: `Req ${r.requested_b_w.toFixed(0)} → App ${r.applied_b_w.toFixed(0)} W`, tone: 'text-cyan-400 border-cyan-500/35 bg-cyan-500/10' });
      }
    }
    return out;
  }, [steps, currentStepIdx]);

  const chartSlice = steps.slice(Math.max(0, currentStepIdx - 120), currentStepIdx + 1).map((r) => ({
    t: r.step,
    pv: r.pv_w,
    load: r.load_w,
    net: r.net_demand_w,
    grid: r.grid_w,
  }));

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

  useEffect(() => {
    if (reducedMotion || !rootRef.current) return;
    const ctx = gsap.context(() => {
      gsap.from('.gsap-hero-item', {
        y: 12,
        opacity: 0,
        duration: 0.45,
        stagger: 0.045,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      });
    }, rootRef);
    return () => ctx.revert();
  }, [reducedMotion, activeRun?.run_id]);

  if (!activeRun || !step) {
    return (
      <div className="space-y-6">
        <div className="panel p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-amber-400 mb-2">
              SolarSymphony · Operations Console
            </div>
            <h1 className="text-2xl font-display font-semibold tracking-tight">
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
              className="px-4 py-2.5 rounded-lg ss-btn-primary font-semibold text-xs flex items-center gap-1.5"
            >
              Stream Cloud-Ramp Scenario <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onNavigate('simulator')}
              className="px-4 py-2.5 rounded-lg ss-btn-ghost text-xs font-medium flex items-center gap-1.5"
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
  const battMode = step.applied_b_w > 1 ? 'DISCHARGING' : step.applied_b_w < -1 ? 'CHARGING' : 'STANDBY';
  const gridDir = step.grid_w > 1 ? 'IMPORT (SIM)' : step.grid_w < -1 ? 'EXPORT (SIM)' : 'BALANCED';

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
          ['Mode', battMode],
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
          ['Direction', gridDir],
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
      <div className="panel-elevated p-3 text-xs space-y-1.5 border border-cyan-500/35">
        <div className="flex items-center justify-between">
          <span className="font-display font-semibold text-[11px] uppercase tracking-wider text-cyan-400">{info.title}</span>
          <button onClick={() => setSelectedNode(null)} className="text-[10px] font-mono text-slate-400 hover:text-cyan-400">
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
    <div ref={rootRef} className="space-y-4">
      {presenter && (() => {
        const story = buildStoryHeadline(step);
        const toneBorder: Record<string, string> = {
          sun: 'border-l-amber-500',
          calm: 'border-l-emerald-500',
          backup: 'border-l-cyan-500',
          alert: 'border-l-rose-500',
        };
        const toneEyebrow: Record<string, string> = {
          sun: 'text-amber-500 dark:text-amber-400',
          calm: 'text-emerald-600 dark:text-emerald-400',
          backup: 'text-cyan-600 dark:text-cyan-400',
          alert: 'text-rose-600 dark:text-rose-400',
        };
        return (
          <div className={`panel border-l-4 ${toneBorder[story.tone]} px-5 py-4 space-y-3`}>
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className={`text-[10px] font-mono uppercase tracking-[0.14em] font-semibold flex flex-wrap items-center gap-2 ${toneEyebrow[story.tone]}`}>
                  <span>Presenter Mode</span>
                  <span className="opacity-50">·</span>
                  <span>{friendlyRunTitle(activeRun)}</span>
                  <span className="opacity-50">·</span>
                  <span>{friendlyController(activeRun.controller)}</span>
                  <span className="opacity-50">·</span>
                  <span>{step.time_utc.slice(11, 16)} UTC</span>
                </div>
                <h1 className="text-xl md:text-2xl font-display font-bold tracking-tight leading-snug">
                  {story.title}
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-300 max-w-3xl leading-relaxed">
                  {story.detail} <span className="text-slate-500 dark:text-slate-400">{friendlyReason(step.reason)}</span>
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onResetStep}
                  className="p-2 rounded-lg ss-btn-ghost"
                  title="Jump to start"
                  aria-label="Reset presenter playback"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onTogglePlay}
                  className="px-4 py-2 rounded-lg ss-btn-primary text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {playing ? 'Pause Story' : 'Play Live'}
                </button>
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-500/20 flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mr-1.5">
                Quick Demos:
              </span>
              {GUIDED_PRESETS.slice(0, 5).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={launching}
                  onClick={() => onLaunchPreset?.(preset)}
                  className="px-2.5 py-1 rounded-md ss-btn-ghost text-[11px] font-medium disabled:opacity-50"
                >
                  {preset.title}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onNavigate('simulator')}
                className="px-2.5 py-1 rounded-md border border-cyan-500/40 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 text-[11px] font-medium inline-flex items-center gap-1 hover:bg-cyan-500/20 transition"
              >
                All Demos <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        );
      })()}

      <div className="panel px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
            <Clock className="w-3.5 h-3.5 text-amber-400" />
            <span>{step.time_utc.slice(0, 19).replace('T', ' ')} UTC</span>
          </span>
          <span className="text-slate-400 hidden sm:inline">·</span>
          <span className="flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
            <span className="text-slate-400">Controller:</span>
            <span className="font-semibold text-cyan-400">{activeRun.controller}</span>
          </span>
          <span className="text-slate-400 hidden md:inline">·</span>
          <span className="hidden md:inline text-slate-400">
            BESS: <span className="text-emerald-400 font-semibold">{battMode}</span>
          </span>
          <span className="text-slate-400 hidden lg:inline">·</span>
          <span className="hidden lg:inline text-slate-400">
            Grid: <span className="text-cyan-400 font-semibold">{gridDir}</span>
          </span>
        </div>
        <div className="text-[10px] text-slate-400">
          {activeRun.run_id} · Step {step.step} / {Math.max(0, steps.length - 1)}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
        <div className="gsap-hero-item">
          <KPICard
            label="Solar PV"
            value={step.pv_w.toFixed(1)}
            unit="W"
            delta={fmtDelta(step.pv_w, prev15?.pv_w, 'W')}
            sparkline={sparkSlice.map((r) => r.pv_w)}
            sub={step.irradiance_wm2 != null ? `GHI ${step.irradiance_wm2.toFixed(0)} W/m²` : `Fc h+1 ${step.pv_fc_h1_w.toFixed(1)} W`}
            icon={Sun}
            tone="amber"
            liveDot={isLiveRunning}
          />
        </div>
        <div className="gsap-hero-item">
          <KPICard
            label="Building Load"
            value={step.load_w.toFixed(1)}
            unit="W"
            delta={fmtDelta(step.load_w, prev15?.load_w, 'W')}
            sparkline={sparkSlice.map((r) => r.load_w)}
            sub={`Flex ${step.flexible_load_w.toFixed(1)} W`}
            icon={Zap}
            tone="sky"
          />
        </div>
        <div className="gsap-hero-item">
          <KPICard
            label="Net Demand"
            value={`${step.net_demand_w >= 0 ? '+' : ''}${step.net_demand_w.toFixed(1)}`}
            unit="W"
            delta={fmtDelta(step.net_demand_w, prev15?.net_demand_w, 'W')}
            sparkline={sparkSlice.map((r) => r.net_demand_w)}
            sub="N = Load − PV"
            icon={Activity}
            tone="slate"
          />
        </div>
        <div className="gsap-hero-item">
          <KPICard
            label="Battery SOC"
            value={(step.soc_after * 100).toFixed(1)}
            unit="%"
            delta={fmtDelta(step.soc_after * 100, prev15 ? prev15.soc_after * 100 : undefined, '%')}
            sparkline={sparkSlice.map((r) => r.soc_after * 100)}
            sub={`${step.battery_wh_after.toFixed(1)} Wh · B=${step.applied_b_w >= 0 ? '+' : ''}${step.applied_b_w.toFixed(0)}W`}
            icon={BatteryCharging}
            tone="green"
          />
        </div>
        <div className="gsap-hero-item">
          <KPICard
            label="Grid Exchange"
            value={`${step.grid_w >= 0 ? '+' : ''}${step.grid_w.toFixed(1)}`}
            unit="W"
            delta={fmtDelta(step.grid_w, prev15?.grid_w, 'W')}
            sparkline={sparkSlice.map((r) => r.grid_w)}
            sub={step.grid_w > 0 ? 'Importing (Sim)' : step.grid_w < -1 ? 'Exporting (Sim)' : 'Balanced'}
            icon={UtilityPole}
            tone={step.grid_w > 0 ? 'cyan' : 'green'}
          />
        </div>
        <div className="gsap-hero-item">
          <KPICard
            label="System Health"
            value={step.degraded_mode ? 'DEGRADED' : 'NOMINAL'}
            sub={step.fault_flags ? step.fault_flags : `Step ${step.step} · ${step.time_utc.slice(11, 16)}Z`}
            icon={ShieldAlert}
            tone={step.degraded_mode ? 'rose' : step.deficit_detected ? 'amber' : 'green'}
            liveDot={step.degraded_mode}
          />
        </div>
      </div>

      <div ref={stageRef} className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-8 space-y-2 xl:sticky xl:top-16">
          <div className="h-[465px] lg:h-[530px] gsap-hero-item">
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
              enableBloom={enableBloom}
              enableVignette={enableVignette}
              enableGrade={enableGrade}
              dpr={dpr}
              bloomIntensityDark={bloomIntensityDark}
              bloomIntensityLight={bloomIntensityLight}
              envScale={envScale}
              exposure={exposure}
              rainCount={rainCount}
              particleCount={particleCount}
              qualityLabel={qualityLabel}
              grassCount={grassCount}
              shadowMapSize={shadowMapSize}
            />
          </div>

          <div className="panel px-3 py-2 flex items-center gap-2.5">
            <button
              type="button"
              onClick={onResetStep}
              className="p-1.5 rounded-md ss-btn-ghost"
              title="Jump to step 0"
              aria-label="Reset playback to start"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              className="px-3 py-1 rounded-md ss-btn-primary text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {playing ? 'Pause' : 'Play'}
            </button>
            <input
              type="range"
              min={0}
              max={Math.max(0, steps.length - 1)}
              value={Math.min(currentStepIdx, Math.max(0, steps.length - 1))}
              onChange={(e) => onScrubStep(Number(e.target.value))}
              className="flex-1 accent-indigo-500 cursor-pointer"
              aria-label="Simulation timeline scrubber"
            />
            <span className="text-[10px] font-mono text-slate-400 tabular-nums shrink-0">
              Step {currentStepIdx} / {Math.max(0, steps.length - 1)}
            </span>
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
                      : 'ss-btn-ghost'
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
                  : 'ss-btn-ghost'
              }`}
            >
              <Compass className="w-3 h-3" /> {followScroll ? 'Scroll Camera ON' : 'Follow Scroll'}
            </button>
          </div>
        </div>

        <div className="xl:col-span-4 space-y-3">
          {nodeCard()}

          <div className="panel p-4 space-y-1.5">
            <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-amber-400">
              {currentBeat.label} · Scroll Camera Beat
            </div>
            <h3 className="text-sm font-display font-semibold">{currentBeat.title}</h3>
            <p className="text-xs text-slate-400 leading-relaxed">{currentBeat.detail}</p>
          </div>

          <ChartFrame
            title="Live Power Balance"
            subtitle={`Run ${activeRun.run_id} · Step ${step.step}`}
            source={runSrc}
            runStatus={activeRun.status}
            height={230}
          >
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartSlice} margin={{ top: 6, right: 8, left: 4, bottom: 26 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
                <XAxis dataKey="t" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} label={{ value: 'Step (1-min)', position: 'insideBottom', offset: -12, fontSize: 10, fill: cp.label }} />
                <YAxis tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={48} label={{ value: 'W', angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.label }} />
                <Tooltip contentStyle={cp.tooltipStyle} cursor={cp.cursorStyle} />
                <Legend verticalAlign="top" height={24} wrapperStyle={{ ...cp.legendStyle, paddingTop: 0 }} />
                <Area type="monotone" dataKey="pv" name="PV (W)" stroke={cp.pv} fill={cp.pv} fillOpacity={0.16} strokeWidth={1.7} isAnimationActive={false} />
                <Area type="monotone" dataKey="load" name="Load (W)" stroke={cp.load} fill={cp.load} fillOpacity={0.12} strokeWidth={1.7} isAnimationActive={false} />
                <Area type="monotone" dataKey="grid" name="Grid (W)" stroke={cp.battery} fill="none" strokeWidth={1.45} strokeDasharray="4 2" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </ChartFrame>

          <div className="panel p-3.5 text-xs space-y-2.5">
            <div className="grid grid-cols-2 gap-2.5 font-mono">
              <div>
                <span className="text-slate-400 block text-[9px] uppercase">Decision Reason</span>
                {presenter ? (
                  <div className="space-y-0.5">
                    <span className="text-[11px] font-sans leading-snug block">
                      {friendlyReason(step.reason)}
                    </span>
                    <span className="text-[9px] text-slate-500 break-all block">{step.reason}</span>
                  </div>
                ) : (
                  <span className="text-[11px] break-all">{step.reason}</span>
                )}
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
            </div>

            <div className="border-t border-slate-500/15 pt-2">
              <div className="text-[9px] font-mono uppercase tracking-wider text-slate-400 mb-1.5">
                Recent Activity Feed (last 60 min)
              </div>
              {recentEvents.length === 0 ? (
                <div className="text-[10px] font-mono text-emerald-400">
                  Nominal dispatch — no clipped actions, ramp exceedances, or faults in window.
                </div>
              ) : (
                <div className="space-y-1">
                  {recentEvents.map((ev, i) => (
                    <div key={`${ev.step}-${i}`} className="flex items-center justify-between gap-2 text-[10px] font-mono">
                      <span className={`px-1.5 py-0.5 rounded border text-[8.5px] font-semibold shrink-0 ${ev.tone}`}>
                        {ev.kind}
                      </span>
                      <span className="truncate text-slate-600 dark:text-slate-300 flex-1">{ev.text}</span>
                      <span className="text-slate-400 shrink-0">#{ev.step}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              onClick={() => onNavigate('control')}
              className="w-full py-1.5 rounded-md border border-cyan-500/35 text-cyan-400 hover:bg-cyan-500/10 text-[11px] font-mono transition"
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
