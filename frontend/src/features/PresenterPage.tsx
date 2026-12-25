import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Cell,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Sun,
  Home,
  BatteryCharging,
  UtilityPole,
  Radio,
  PlayCircle,
  BarChart3,
  ShieldCheck,
  Play,
  Pause,
  RotateCcw,
  Sparkles,
  Check,
  Loader2,
  Clock,
  CloudSun,
  ChevronDown,
  ChevronUp,
  Info,
  ArrowRight,
  SlidersHorizontal,
  Zap,
  ShieldAlert,
  PlugZap,
  Timer,
} from 'lucide-react';
import { api } from '../services/api';
import { getChartPalette } from '../services/chartTheme';
import { HomeEnergyFlow } from '../scene/HomeEnergyFlow';
import {
  buildStoryHeadline,
  friendlyController,
  friendlyReason,
  friendlyRunTitle,
  GUIDED_PRESETS,
  STRATEGY_META,
  type DemoPresetSpec,
} from '../services/plainEnglish';
import type { ControllerName, RunCreatePayload, RunSummary, StepRow } from '../services/types';

type PresenterTab = 'now' | 'try' | 'results' | 'safety';

interface Props {
  activeRun: RunSummary | null;
  steps: StepRow[];
  metrics: any;
  currentStepIdx: number;
  playing: boolean;
  launching: boolean;
  dark: boolean;
  reducedMotion: boolean;
  onTogglePlay: () => void;
  onResetStep: () => void;
  onScrubStep: (idx: number) => void;
  onLaunch: (payload: RunCreatePayload) => Promise<void>;
  onLaunchPreset: (preset: DemoPresetSpec) => void;
  onExitPresenter: () => void;
}

const TABS: { id: PresenterTab; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'now', label: 'Right Now', icon: Radio },
  { id: 'try', label: 'Try It Yourself', icon: PlayCircle },
  { id: 'results', label: 'What Happened', icon: BarChart3 },
  { id: 'safety', label: 'Extra Features', icon: ShieldCheck },
];

const CTRL_ORDER: ControllerName[] = [
  'no_battery',
  'reactive_ramp',
  'fixed_reserve',
  'forecast_aware',
  'forecast_smoothing',
  'adaptive_reserve',
  'scenario_risk',
];

const CTRL_COLORS: Record<ControllerName, string> = {
  no_battery: '#64748b',
  reactive_ramp: '#0284c7',
  fixed_reserve: '#7c3aed',
  forecast_aware: '#ea580c',
  forecast_smoothing: '#d97706',
  adaptive_reserve: '#10b981',
  scenario_risk: '#0891b2',
};

const PRESET_ICONS: Record<string, React.FC<{ className?: string }>> = {
  cloud_ramp: CloudSun,
  real_day: Home,
  demand_spike: Zap,
  grid_outage_islanded: PlugZap,
  genuine_cloud_vs_fault: ShieldAlert,
  flexible_pump_beneficial: Timer,
};

const DURATIONS = [
  { label: '1 hour', steps: 60 },
  { label: '3 hours', steps: 180 },
  { label: '6 hours', steps: 360 },
  { label: 'Full day', steps: 1440 },
];

function formatClock(iso: string): string {
  try {
    return iso.slice(11, 16) + ' UTC';
  } catch {
    return iso;
  }
}

export const PresenterPage: React.FC<Props> = ({
  activeRun,
  steps,
  metrics,
  currentStepIdx,
  playing,
  launching,
  dark,
  reducedMotion,
  onTogglePlay,
  onResetStep,
  onScrubStep,
  onLaunch,
  onLaunchPreset,
  onExitPresenter,
}) => {
  const [tab, setTab] = useState<PresenterTab>('now');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('cloud_ramp');
  const [selectedCtrl, setSelectedCtrl] = useState<ControllerName>('scenario_risk');
  const [duration, setDuration] = useState<number>(180);
  const [showTech, setShowTech] = useState<boolean>(false);
  const [experimentSummary, setExperimentSummary] = useState<any>(null);
  const [forecastPreview, setForecastPreview] = useState<any[]>([]);

  const cp = getChartPalette(dark);
  const step = steps[currentStepIdx] || steps[steps.length - 1] || null;
  const preset = GUIDED_PRESETS.find((p) => p.id === selectedPresetId) || GUIDED_PRESETS[0];

  useEffect(() => {
    api.experiments().then((d) => setExperimentSummary(d.summary)).catch(() => {});
    api.modelPreview('pv_w', 90).then((d) => setForecastPreview(d.rows || [])).catch(() => {});
  }, []);

  const powerData = useMemo(() => {
    const stride = Math.max(1, Math.floor(steps.length / 96));
    return steps
      .filter((_, i) => i % stride === 0 || i === steps.length - 1)
      .map((r) => ({
        minute: r.step,
        Sunlight: Number(r.pv_w.toFixed(1)),
        Usage: Number(r.load_w.toFixed(1)),
        Grid: Number(r.grid_w.toFixed(1)),
      }));
  }, [steps]);

  const compareRows = useMemo(() => {
    const dailySummary: Record<string, any> =
      experimentSummary?.historical_daily_comparison?.summary_by_controller || {};
    return CTRL_ORDER.map((k) => {
      const entry = dailySummary[k];
      if (!entry) return null;
      return {
        key: k,
        name: STRATEGY_META[k].short,
        worstRamp: Number((entry.mean_worst_ramp_w ?? 0).toFixed(1)),
        color: CTRL_COLORS[k],
      };
    }).filter(Boolean) as { key: ControllerName; name: string; worstRamp: number; color: string }[];
  }, [experimentSummary]);

  const fcData = useMemo(
    () =>
      forecastPreview.slice(0, 75).map((r, i) => ({
        minute: i,
        Actual: Number(Number(r.h1_true).toFixed(1)),
        Forecast: Number(Number(r.h1_pred).toFixed(1)),
        range: [Number(Number(r.h1_lo).toFixed(1)), Number(Number(r.h1_hi).toFixed(1))],
      })),
    [forecastPreview]
  );

  const cloudDet =
    experimentSummary?.fault_tolerance_evaluation?.fault_genuine_cloud_vs_fault_chkON?.detection;
  const falseAlarmPct =
    typeof cloudDet?.genuine_change_false_alarm_rate === 'number'
      ? `${(cloudDet.genuine_change_false_alarm_rate * 100).toFixed(1)}%`
      : null;
  const cloudStepsTested =
    typeof cloudDet?.tn === 'number' && typeof cloudDet?.fp === 'number'
      ? cloudDet.tn + cloudDet.fp
      : null;

  const deficitSteps = steps.filter((s) => s.deficit_detected).length;
  const faultSteps = steps.filter(
    (s) => s.degraded_mode || (s.fault_flags && s.fault_flags.length > 0)
  ).length;
  const activeTaskSteps = steps.filter((s) => s.active_tasks && s.active_tasks.length > 0).length;
  const deferredTaskSteps = steps.filter(
    (s) => s.deferred_tasks && s.deferred_tasks.length > 0
  ).length;

  const handleLaunchCustom = async () => {
    await onLaunch({
      mode: preset.mode,
      controller: selectedCtrl,
      agent_mode: 'coordinated',
      scenario_name: preset.mode === 'scenario' ? preset.scenario_name : undefined,
      split: 'locked_test',
      duration_steps: duration,
      initial_soc: 0.5,
      seed: 42,
      ramp_limit_w_per_min: 100,
      capacity_wh: 500,
      enable_dr: true,
      enable_fault_checks: true,
      replay_delay_ms: 40,
    });
    setTab('now');
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Presenter Tab Bar */}
      <div className="panel px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 border transition ${
                  active
                    ? 'border-emerald-500/55 bg-emerald-500/20 text-emerald-800 dark:text-emerald-200'
                    : 'ss-btn-ghost'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={onExitPresenter}
          className="px-3 py-1.5 rounded-lg ss-btn-ghost text-[11px] font-mono inline-flex items-center gap-1.5"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Exit Presenter
        </button>
      </div>

      {/* TAB 1 — RIGHT NOW */}
      {tab === 'now' &&
        (!activeRun || !step ? (
          <div className="panel p-10 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-400 flex items-center justify-center mx-auto">
              <Sun className="w-7 h-7" />
            </div>
            <h2 className="text-2xl font-display font-bold tracking-tight">
              Welcome to SolarSymphony
            </h2>
            <p className="text-sm text-slate-400 max-w-xl mx-auto">
              Start a guided demo to see how rooftop solar, a smart battery, and the simulated power
              grid stay balanced smoothly — even when clouds roll in.
            </p>
            <button
              type="button"
              disabled={launching}
              onClick={() => onLaunchPreset(GUIDED_PRESETS[0])}
              className="px-6 py-3 rounded-lg ss-btn-primary text-sm font-semibold inline-flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4" />
              Start Passing Clouds Demo
            </button>
          </div>
        ) : (
          (() => {
            const story = buildStoryHeadline(step);
            const solarShare =
              step.load_w > 1 ? Math.min(100, Math.round((step.pv_w / step.load_w) * 100)) : 100;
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
              <div className="space-y-5">
                {/* Friendly Story Banner */}
                <div
                  className={`panel border-l-4 ${toneBorder[story.tone]} px-6 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4`}
                >
                  <div className="space-y-1.5 min-w-0">
                    <div
                      className={`text-[10px] font-mono uppercase tracking-[0.14em] font-semibold flex flex-wrap items-center gap-2 ${toneEyebrow[story.tone]}`}
                    >
                      <span>{friendlyRunTitle(activeRun)}</span>
                      <span className="opacity-50">·</span>
                      <span>{friendlyController(activeRun.controller)}</span>
                      <span className="opacity-50">·</span>
                      <span>{formatClock(step.time_utc)}</span>
                    </div>
                    <h1 className="text-2xl md:text-3xl font-display font-bold tracking-tight leading-snug">
                      {story.title}
                    </h1>
                    <p className="text-sm md:text-base text-slate-600 dark:text-slate-300 max-w-3xl leading-relaxed">
                      {story.detail}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={onResetStep}
                      className="p-2.5 rounded-lg ss-btn-ghost"
                      title="Start over"
                      aria-label="Reset playback to start"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={onTogglePlay}
                      className="px-5 py-2.5 rounded-lg ss-btn-primary text-sm font-semibold inline-flex items-center gap-2"
                    >
                      {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      {playing ? 'Pause Story' : 'Play Live'}
                    </button>
                  </div>
                </div>

                {/* Animated Home Energy Flow */}
                <div className="panel p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-display font-semibold tracking-tight">
                        How Energy Is Moving Right Now
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5">{friendlyReason(step.reason)}</p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold ${
                        step.degraded_mode
                          ? 'border-rose-500/45 bg-rose-500/15 text-rose-500 dark:text-rose-300'
                          : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {step.degraded_mode ? 'Safety Fallback Active' : 'All Sensors Healthy'}
                    </span>
                  </div>

                  <div className="min-h-[300px]">
                    <HomeEnergyFlow step={step} dark={dark} reducedMotion={reducedMotion} />
                  </div>

                  <div className="pt-3 border-t border-slate-500/20 flex flex-col sm:flex-row sm:items-center gap-3">
                    <span className="text-xs font-medium text-slate-400 shrink-0">
                      Move through the day:
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(0, steps.length - 1)}
                      value={Math.min(currentStepIdx, Math.max(0, steps.length - 1))}
                      onChange={(e) => onScrubStep(Number(e.target.value))}
                      className="w-full accent-amber-500 cursor-pointer"
                      aria-label="Timeline slider"
                    />
                    <span className="text-xs font-mono font-semibold tabular-nums shrink-0">
                      Minute {currentStepIdx + 1} of {steps.length}
                    </span>
                  </div>
                </div>

                {/* 4 Big Friendly KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="panel p-5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-400">
                        Sunlight Making Power
                      </span>
                      <span className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center">
                        <Sun className="w-4 h-4" />
                      </span>
                    </div>
                    <div className="text-4xl font-display font-bold tabular-nums tracking-tight">
                      {Math.round(step.pv_w)}{' '}
                      <span className="text-base font-mono text-slate-400">W</span>
                    </div>
                    <p className="text-xs text-slate-400">
                      Covers <strong>{solarShare}%</strong> of building demand right now
                    </p>
                  </div>

                  <div className="panel p-5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-400">Building Usage</span>
                      <span className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center">
                        <Home className="w-4 h-4" />
                      </span>
                    </div>
                    <div className="text-4xl font-display font-bold tabular-nums tracking-tight">
                      {Math.round(step.load_w)}{' '}
                      <span className="text-base font-mono text-slate-400">W</span>
                    </div>
                    <p className="text-xs text-slate-400">
                      Lights, appliances, and heating/cooling combined
                    </p>
                  </div>

                  <div className="panel p-5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-400">Battery Level</span>
                      <span className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
                        <BatteryCharging className="w-4 h-4" />
                      </span>
                    </div>
                    <div className="text-4xl font-display font-bold tabular-nums tracking-tight">
                      {Math.round(step.soc_after * 100)}
                      <span className="text-base font-mono text-slate-400">%</span>
                    </div>
                    <p className="text-xs text-slate-400">
                      {step.applied_b_w > 2
                        ? `Helping out with ${Math.round(step.applied_b_w)} W right now`
                        : step.applied_b_w < -2
                        ? `Saving ${Math.round(Math.abs(step.applied_b_w))} W for later`
                        : 'Standing by smoothly'}
                    </p>
                  </div>

                  <div className="panel p-5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-400">Grid Smoothness</span>
                      <span className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 flex items-center justify-center">
                        <UtilityPole className="w-4 h-4" />
                      </span>
                    </div>
                    <div className="text-3xl font-display font-bold tabular-nums tracking-tight">
                      {metrics
                        ? metrics.ramp_violation_count === 0
                          ? 'Smooth'
                          : `${metrics.ramp_violation_count} bumps`
                        : '—'}
                    </div>
                    <p className="text-xs text-slate-400">
                      {metrics
                        ? metrics.ramp_violation_count === 0
                          ? 'Zero sudden jumps over the safe limit this run'
                          : 'Some jumps exceeded the configured ramp limit'
                        : 'Tracking stability across the run'}
                    </p>
                  </div>
                </div>

                {/* Quick Demo Switcher */}
                <div className="panel p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-display font-semibold">
                      Want to show a different story?
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Switch scenarios in one click — runs live on the Python simulation engine.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {GUIDED_PRESETS.slice(0, 3).map((gp) => (
                      <button
                        key={gp.id}
                        type="button"
                        disabled={launching}
                        onClick={() => onLaunchPreset(gp)}
                        className="px-3.5 py-2 rounded-lg ss-btn-ghost text-xs font-semibold disabled:opacity-50"
                      >
                        {gp.title}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setTab('try')}
                      className="px-3.5 py-2 rounded-lg ss-btn-primary text-xs font-semibold inline-flex items-center gap-1"
                    >
                      More Demos <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })()
        ))}

      {/* TAB 2 — TRY IT YOURSELF */}
      {tab === 'try' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-2xl font-display font-bold tracking-tight">Try a Live Demo</h1>
            <p className="text-sm text-slate-400 mt-1">
              Pick a situation, choose a battery strategy, and launch a real simulation run.
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-slate-400">
              1. Pick a situation
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {GUIDED_PRESETS.map((p) => {
                const active = selectedPresetId === p.id;
                const Icon = PRESET_ICONS[p.id] || Sparkles;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedPresetId(p.id);
                      setDuration(p.duration_steps);
                      setSelectedCtrl(p.controller);
                    }}
                    className={`panel p-5 text-left transition space-y-2.5 ${
                      active
                        ? 'border-cyan-500/60 ring-1 ring-cyan-500/40'
                        : 'hover:border-slate-400/45'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`p-2 rounded-lg border ${
                          active
                            ? 'bg-cyan-500/20 border-cyan-500/45 text-cyan-400'
                            : 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                        {p.badge}
                      </span>
                    </div>
                    <div className="text-sm font-display font-semibold">{p.title}</div>
                    <p className="text-xs text-slate-400 leading-relaxed">{p.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="panel p-5 space-y-5">
            <div className="space-y-2.5">
              <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-slate-400">
                2. Choose how the battery behaves
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {CTRL_ORDER.map((key) => {
                  const info = STRATEGY_META[key];
                  const active = selectedCtrl === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedCtrl(key)}
                      className={`p-3.5 rounded-lg border text-left transition space-y-1 ${
                        active
                          ? 'border-emerald-500/55 bg-emerald-500/15'
                          : 'panel-elevated hover:border-slate-500/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-display font-semibold">{info.short}</span>
                        {active && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug">{info.tagline}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-slate-400 mr-1">
                  3. Duration:
                </span>
                {DURATIONS.map((d) => (
                  <button
                    key={d.steps}
                    type="button"
                    onClick={() => setDuration(d.steps)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                      duration === d.steps
                        ? 'border-amber-500/55 bg-amber-500/20 text-amber-800 dark:text-amber-300'
                        : 'ss-btn-ghost'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={launching}
                onClick={handleLaunchCustom}
                className="px-6 py-3 rounded-lg ss-btn-primary text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 shrink-0"
              >
                {launching ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Running Demo...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Start Demo: {preset.title}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3 — WHAT HAPPENED */}
      {tab === 'results' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h1 className="text-2xl font-display font-bold tracking-tight">What Happened</h1>
              <p className="text-sm text-slate-400 mt-1">
                Live summary for <strong>{friendlyRunTitle(activeRun)}</strong> and 14-day locked
                benchmark results.
              </p>
            </div>
            {metrics && (
              <div className="flex flex-wrap gap-2 text-xs font-mono">
                <span className="px-3 py-1 rounded-full border border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300">
                  PV {Math.round(metrics.pv_energy_wh)} Wh
                </span>
                <span className="px-3 py-1 rounded-full border border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300">
                  Load {Math.round(metrics.load_energy_wh)} Wh
                </span>
                <span className="px-3 py-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  Util {Math.round(metrics.renewable_utilisation_pct)}%
                </span>
              </div>
            )}
          </div>

          <div className="panel p-5 space-y-3">
            <div>
              <h2 className="text-base font-display font-semibold">
                Sunlight vs. Building Usage vs. Grid Exchange
              </h2>
              <p className="text-xs text-slate-400">
                Minute-by-minute power flow from the currently selected run (W).
              </p>
            </div>
            <div className="h-[290px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={powerData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
                  <XAxis
                    dataKey="minute"
                    tick={{ fontSize: 10, fill: cp.axis }}
                    stroke={cp.axis}
                    tickFormatter={(v) => `${v}m`}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: cp.axis }}
                    stroke={cp.axis}
                    width={52}
                    tickFormatter={(v) => `${v}W`}
                  />
                  <Tooltip contentStyle={cp.tooltipStyle} />
                  <Legend wrapperStyle={cp.legendStyle} />
                  <Area
                    type="monotone"
                    dataKey="Sunlight"
                    name="Solar PV (W)"
                    stroke={cp.pv}
                    fill={cp.pv}
                    fillOpacity={0.18}
                    strokeWidth={2}
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="Usage"
                    name="Building Usage (W)"
                    stroke={cp.load}
                    fill={cp.load}
                    fillOpacity={0.14}
                    strokeWidth={2}
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="Grid"
                    name="Grid Exchange (W)"
                    stroke={cp.battery}
                    fill="none"
                    strokeWidth={1.8}
                    strokeDasharray="4 3"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="panel p-5 space-y-3">
              <div>
                <h2 className="text-base font-display font-semibold">
                  14-Day Grid Smoothness Comparison
                </h2>
                <p className="text-xs text-slate-400">
                  Mean worst 1-minute ramp across 14 locked NIST winter days (lower is smoother).
                </p>
              </div>
              {compareRows.length > 0 ? (
                <div className="h-[240px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={compareRows} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} />
                      <YAxis
                        tick={{ fontSize: 10, fill: cp.axis }}
                        stroke={cp.axis}
                        width={52}
                        tickFormatter={(v) => `${v}W`}
                      />
                      <Tooltip contentStyle={cp.tooltipStyle} />
                      <Bar
                        dataKey="worstRamp"
                        name="Mean Worst Ramp (W/min)"
                        radius={[6, 6, 0, 0]}
                        isAnimationActive={false}
                      >
                        {compareRows.map((entry) => (
                          <Cell key={entry.key} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-[240px] flex items-center justify-center text-xs text-slate-400 panel-elevated">
                  Loading 14-day experiment summary...
                </div>
              )}
            </div>

            <div className="panel p-5 space-y-3">
              <div>
                <h2 className="text-base font-display font-semibold">
                  Looking Ahead (Solar Forecast h+1)
                </h2>
                <p className="text-xs text-slate-400">
                  Actual vs. predicted PV with shaded conformal prediction interval.
                </p>
              </div>
              {fcData.length > 0 ? (
                <div className="h-[240px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={fcData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
                      <XAxis
                        dataKey="minute"
                        tick={{ fontSize: 10, fill: cp.axis }}
                        stroke={cp.axis}
                        tickFormatter={(v) => `${v}m`}
                      />
                      <YAxis
                        tick={{ fontSize: 10, fill: cp.axis }}
                        stroke={cp.axis}
                        width={52}
                        tickFormatter={(v) => `${v}W`}
                      />
                      <Tooltip contentStyle={cp.tooltipStyle} />
                      <Legend wrapperStyle={cp.legendStyle} />
                      <Area
                        type="monotone"
                        dataKey="range"
                        fill={cp.pv}
                        fillOpacity={0.22}
                        stroke="none"
                        name="90% Interval (W)"
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="Actual"
                        stroke={cp.label}
                        strokeWidth={1.8}
                        dot={false}
                        name="Actual PV (W)"
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="Forecast"
                        stroke={cp.pv}
                        strokeWidth={1.8}
                        strokeDasharray="4 3"
                        dot={false}
                        name="Forecast (W)"
                        isAnimationActive={false}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-[240px] flex items-center justify-center text-xs text-slate-400 panel-elevated">
                  Loading locked-test forecast preview...
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4 — EXTRA FEATURES */}
      {tab === 'safety' && (
        <div className="space-y-5">
          <div>
            <h1 className="text-2xl font-display font-bold tracking-tight">Extra Smart Features</h1>
            <p className="text-sm text-slate-400 mt-1">
              Beyond ramp smoothing, SolarSymphony schedules flexible appliances and validates its
              own sensors continuously.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="panel p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-display font-semibold">Smart Appliance Timing</h2>
                  <p className="text-xs text-slate-400">
                    Defers non-urgent tasks away from tight windows
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                When the 15-minute forecast anticipates a deficit, flexible loads pause briefly and
                complete before their deadline — protecting critical loads without interruptions.
              </p>
              <div className="grid grid-cols-3 gap-3">
                <div className="panel-elevated p-3 text-center">
                  <div className="text-2xl font-display font-bold tabular-nums">{deficitSteps}</div>
                  <div className="text-[10px] font-mono text-slate-400 mt-0.5">Dip Warnings</div>
                </div>
                <div className="panel-elevated p-3 text-center">
                  <div className="text-2xl font-display font-bold tabular-nums text-amber-400">
                    {deferredTaskSteps}
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 mt-0.5">Paused Safely</div>
                </div>
                <div className="panel-elevated p-3 text-center">
                  <div className="text-2xl font-display font-bold tabular-nums text-emerald-400">
                    {activeTaskSteps}
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 mt-0.5">Active Steps</div>
                </div>
              </div>
            </div>

            <div className="panel p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-display font-semibold">Automatic Safety Check</h2>
                  <p className="text-xs text-slate-400">
                    Distinguishes passing clouds from faulty sensors
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Sharp PV drops from moving clouds are physically expected. Health checks isolate
                missing, biased, stuck, or stale sensor streams before entering degraded fallback.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div className="panel-elevated p-3 flex items-center gap-2.5 border border-emerald-500/30">
                  <CloudSun className="w-5 h-5 text-emerald-400 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold">Real Clouds Ignored</div>
                    <div className="text-[11px] font-mono text-emerald-400">
                      {falseAlarmPct !== null
                        ? `${falseAlarmPct} false alarms${cloudStepsTested !== null ? ` (${cloudStepsTested} steps)` : ''}`
                        : 'Not evaluated yet'}
                    </div>
                  </div>
                </div>
                <div className="panel-elevated p-3 text-center">
                  <div className="text-2xl font-display font-bold tabular-nums">{faultSteps}</div>
                  <div className="text-[10px] font-mono text-slate-400 mt-0.5">Alerts This Run</div>
                </div>
              </div>
            </div>
          </div>

          <div className="panel p-4 flex items-start gap-3 border-l-4 border-l-amber-500">
            <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-400 leading-relaxed">
              <strong className="text-slate-800 dark:text-slate-100">Honesty Note:</strong>{' '}
              SolarSymphony runs a deterministic physics-based simulator locally using public-domain
              NIST NZERTF Year 2 data and synthetic scenarios. Grid exchange is{' '}
              <strong>simulated</strong>, and optional ESP32 hardware remains disconnected and
              unvalidated.
            </div>
          </div>

          <div className="panel overflow-hidden">
            <button
              type="button"
              onClick={() => setShowTech((v) => !v)}
              className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-slate-500/5 transition"
            >
              <div>
                <div className="text-sm font-display font-semibold">
                  Under the Hood (For Technical Judges)
                </div>
                <div className="text-xs text-slate-400">
                  Expand exact run ID, energy conservation error, and average solve latency.
                </div>
              </div>
              {showTech ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>
            {showTech && (
              <div className="px-5 pb-5 pt-3 border-t border-slate-500/20 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs font-mono">
                <div>
                  <span className="text-[10px] uppercase text-slate-400 block">Run ID</span>
                  <span className="break-all font-semibold">{activeRun?.run_id || '—'}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-slate-400 block">Controller</span>
                  <span className="font-semibold">{activeRun?.controller || '—'}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-slate-400 block">Max Balance Err</span>
                  <span className="font-semibold">
                    {metrics ? `${Number(metrics.max_energy_balance_error_w).toFixed(6)} W` : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-slate-400 block">Avg Latency</span>
                  <span className="font-semibold">
                    {metrics ? `${Number(metrics.latency_mean_ms).toFixed(2)} ms/step` : '—'}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
