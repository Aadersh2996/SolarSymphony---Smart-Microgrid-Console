import React, { useState } from 'react';
import { Play, Pause, SkipForward, RotateCcw, Database, Sparkles } from 'lucide-react';
import { SectionHeader } from '../components/UI';
import { GUIDED_PRESETS } from '../services/plainEnglish';
import type { ControllerName, OperatingMode, RunCreatePayload, ScenarioSpec } from '../services/types';

interface Props {
  scenarios: ScenarioSpec[];
  launching: boolean;
  presenter?: boolean;
  onLaunch: (payload: RunCreatePayload) => Promise<void>;
  totalSteps: number;
  currentStepIdx: number;
  playing: boolean;
  speed: number;
  onTogglePlay: () => void;
  onStepForward: () => void;
  onResetPlay: () => void;
  onChangeSpeed: (s: number) => void;
  onScrub: (idx: number) => void;
}

export const SimulatorPage: React.FC<Props> = ({
  scenarios,
  launching,
  presenter = false,
  onLaunch,
  totalSteps,
  currentStepIdx,
  playing,
  speed,
  onTogglePlay,
  onStepForward,
  onResetPlay,
  onChangeSpeed,
  onScrub,
}) => {
  const [mode, setMode] = useState<OperatingMode>('scenario');
  const [scenarioName, setScenarioName] = useState<string>('cloud_ramp');
  const [controller, setController] = useState<ControllerName>('scenario_risk');
  const [agentMode, setAgentMode] = useState<'centralized' | 'coordinated'>('coordinated');
  const [split, setSplit] = useState<'validation' | 'locked_test'>('locked_test');
  const [duration, setDuration] = useState<number>(360);
  const [initialSoc, setInitialSoc] = useState<number>(0.5);
  const [seed, setSeed] = useState<number>(42);
  const [rampLim, setRampLim] = useState<number>(50);
  const [capacityWh, setCapacityWh] = useState<number>(500);
  const [gridMode, setGridMode] = useState<'scenario' | 'limited' | 'disconnected'>('scenario');
  const [gridImportLimitW, setGridImportLimitW] = useState<number>(300);
  const [errorBlockMode, setErrorBlockMode] = useState<'ordered' | 'regime' | 'permuted' | 'iid' | 'zero_error'>('regime');
  const [throughputBudgetWh, setThroughputBudgetWh] = useState<string>('');
  const [enableDR, setEnableDR] = useState<boolean>(true);
  const [enableFaults, setEnableFaults] = useState<boolean>(true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedBudget = throughputBudgetWh.trim() ? Number(throughputBudgetWh) : null;
    onLaunch({
      mode,
      controller,
      agent_mode: agentMode,
      scenario_name: mode === 'scenario' ? scenarioName : undefined,
      split,
      duration_steps: duration,
      initial_soc: initialSoc,
      seed,
      ramp_limit_w_per_min: rampLim,
      capacity_wh: capacityWh,
      grid_mode: gridMode,
      grid_import_limit_w:
        gridMode === 'limited' ? gridImportLimitW : gridMode === 'disconnected' ? 0 : null,
      error_block_mode: errorBlockMode,
      throughput_budget_wh: parsedBudget && parsedBudget > 0 ? parsedBudget : null,
      enable_dr: enableDR,
      enable_fault_checks: enableFaults,
    });
  };

  const progressPct = totalSteps > 1 ? (currentStepIdx / (totalSteps - 1)) * 100 : 0;

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Deterministic Simulation Deck · Simulated Plant"
        title="Simulator & Replay Lab"
        subtitle="Launch reproducible seeded synthetic scenarios or locked historical NIST NZERTF Year 2 replays."
      />

      <div className="panel p-4 border-l-4 border-l-amber-500">
        <div className="text-xs font-display font-semibold">Digital Twin / Simulator Qualification Notice</div>
        <p className="text-[11px] text-slate-400 mt-1">
          This interface operates a deterministic Python microgrid simulator under historical replay or
          seeded synthetic scenarios. It is <strong>not</strong> a validated physical digital twin of real
          building hardware.
        </p>
      </div>

      {presenter && (
        <div className="panel p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-sm font-display font-semibold">Guided Demo Presets</h2>
              <p className="text-[11px] text-slate-400">
                One-click scenarios mapped to live backend simulations and checksummed NIST replay data.
              </p>
            </div>
            <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              Presenter Mode
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {GUIDED_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={launching}
                onClick={() =>
                  onLaunch({
                    mode: p.mode,
                    controller: p.controller,
                    agent_mode: 'coordinated',
                    scenario_name: p.mode === 'scenario' ? p.scenario_name : undefined,
                    split: 'locked_test',
                    duration_steps: p.duration_steps,
                    initial_soc: 0.52,
                    seed: 102,
                    ramp_limit_w_per_min: 100,
                    capacity_wh: 500,
                    enable_dr: true,
                    enable_fault_checks: true,
                  })
                }
                className="panel-elevated p-3.5 text-left hover:border-cyan-500/45 transition disabled:opacity-50 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-display font-semibold">{p.title}</span>
                  <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300 shrink-0">
                    {p.badge}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">{p.subtitle}</p>
                <div className="text-[10px] font-mono text-slate-500 pt-0.5">
                  {p.mode === 'replay' ? 'NIST Y2 Replay' : p.scenario_name} · {p.duration_steps} min · {p.controller}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {totalSteps > 0 && (
        <div className="panel p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-display font-semibold">Interactive Timeline Playback</h2>
              <div className="text-[10px] font-mono text-slate-400">
                Step {currentStepIdx} / {totalSteps - 1} · {progressPct.toFixed(1)}% · dt = 60 s
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={onResetPlay} className="p-1.5 rounded-md ss-btn-ghost" aria-label="Reset playback">
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button onClick={onTogglePlay} className="px-3.5 py-1.5 rounded-md bg-cyan-500/20 border border-cyan-500/45 text-cyan-400 text-xs font-mono flex items-center gap-1.5 font-semibold">
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {playing ? 'Pause' : 'Play'}
              </button>
              <button onClick={onStepForward} className="p-1.5 rounded-md ss-btn-ghost" aria-label="Step forward 1 minute">
                <SkipForward className="w-3.5 h-3.5" />
              </button>
              <select value={speed} onChange={(e) => onChangeSpeed(Number(e.target.value))} className="px-2 py-1.5 ss-input text-xs font-mono" aria-label="Replay speed">
                <option value={1}>1x</option>
                <option value={4}>4x</option>
                <option value={10}>10x</option>
                <option value={30}>30x</option>
              </select>
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(0, totalSteps - 1)}
            value={currentStepIdx}
            onChange={(e) => onScrub(Number(e.target.value))}
            className="w-full"
            aria-label="Timeline step scrubber"
          />
        </div>
      )}

      <form onSubmit={handleSubmit} className="panel p-5 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setMode('scenario')}
            className={`p-3.5 rounded-lg border text-left transition flex items-start gap-3 ${
              mode === 'scenario'
                ? 'border-amber-500/55 bg-amber-500/15'
                : 'panel-elevated hover:border-slate-500/35'
            }`}
          >
            <Sparkles className={`w-4 h-4 mt-0.5 shrink-0 ${mode === 'scenario' ? 'text-amber-400' : 'text-slate-400'}`} />
            <div>
              <div className="text-xs font-display font-semibold">Synthetic Scenario</div>
              <div className="text-[11px] text-slate-400">Seeded physical solar, cloud, fault, and DR test traces.</div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMode('replay')}
            className={`p-3.5 rounded-lg border text-left transition flex items-start gap-3 ${
              mode === 'replay'
                ? 'border-cyan-500/55 bg-cyan-500/15'
                : 'panel-elevated hover:border-slate-500/35'
            }`}
          >
            <Database className={`w-4 h-4 mt-0.5 shrink-0 ${mode === 'replay' ? 'text-cyan-400' : 'text-slate-400'}`} />
            <div>
              <div className="text-xs font-display font-semibold">Historical Replay (NIST NZERTF Y2)</div>
              <div className="text-[11px] text-slate-400">Real checksummed 1-min PV and load telemetry (scaled ×0.04).</div>
            </div>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          {mode === 'scenario' ? (
            <label className="space-y-1">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">Scenario Trace</span>
              <select value={scenarioName} onChange={(e) => setScenarioName(e.target.value)} className="w-full p-2 ss-input font-mono">
                {scenarios.map((s) => (
                  <option key={s.name} value={s.name}>{s.label}</option>
                ))}
              </select>
            </label>
          ) : (
            <label className="space-y-1">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">Chronological Split</span>
              <select value={split} onChange={(e) => setSplit(e.target.value as 'validation' | 'locked_test')} className="w-full p-2 ss-input font-mono">
                <option value="locked_test">locked_test (Dec 2015–Feb 2016)</option>
                <option value="validation">validation (Nov–Dec 2015)</option>
              </select>
            </label>
          )}

          <label className="space-y-1">
            <span className="text-[10px] font-mono uppercase text-slate-400 block">Controller Policy</span>
            <select value={controller} onChange={(e) => setController(e.target.value as ControllerName)} className="w-full p-2 ss-input font-mono">
              <option value="scenario_risk">scenario_risk (CVaR Rollout — New)</option>
              <option value="adaptive_reserve">adaptive_reserve (Error Blocks)</option>
              <option value="forecast_smoothing">forecast_smoothing (Gate Off Baseline)</option>
              <option value="forecast_aware">forecast_aware (15-Step MPC L-BFGS-B)</option>
              <option value="fixed_reserve">fixed_reserve</option>
              <option value="reactive_ramp">reactive_ramp</option>
              <option value="no_battery">no_battery (Untreated Baseline)</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-mono uppercase text-slate-400 block">Error-Block Control Mode</span>
            <select value={errorBlockMode} onChange={(e) => setErrorBlockMode(e.target.value as 'ordered' | 'regime' | 'permuted' | 'iid' | 'zero_error')} className="w-full p-2 ss-input font-mono">
              <option value="regime">regime (Causal Night/Steady/Ramp Conditioning)</option>
              <option value="ordered">ordered (Preserve Temporal Structure)</option>
              <option value="permuted">permuted (Break Horizon Correlation)</option>
              <option value="iid">iid (Bootstrap With Replacement)</option>
              <option value="zero_error">zero_error (Point Forecast Only)</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-mono uppercase text-slate-400 block">Throughput Budget (Wh, opt.)</span>
            <input type="number" min={1} max={10000} placeholder="Unlimited" value={throughputBudgetWh} onChange={(e) => setThroughputBudgetWh(e.target.value)} className="w-full p-2 ss-input font-mono" />
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-mono uppercase text-slate-400 block">Architecture</span>
            <select value={agentMode} onChange={(e) => setAgentMode(e.target.value as 'centralized' | 'coordinated')} className="w-full p-2 ss-input font-mono">
              <option value="coordinated">Coordinated Multi-Agent (Typed)</option>
              <option value="centralized">Centralized Controller</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-mono uppercase text-slate-400 block">Duration (minutes)</span>
            <input type="number" min={15} max={2880} value={duration} onChange={(e) => setDuration(Number(e.target.value))} className="w-full p-2 ss-input font-mono" />
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-mono uppercase text-slate-400 block">Initial SOC ({(initialSoc * 100).toFixed(0)}%)</span>
            <input type="range" min={0.15} max={0.85} step={0.01} value={initialSoc} onChange={(e) => setInitialSoc(Number(e.target.value))} className="w-full mt-2.5" />
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-mono uppercase text-slate-400 block">Random Seed</span>
            <input type="number" min={0} value={seed} onChange={(e) => setSeed(Number(e.target.value))} className="w-full p-2 ss-input font-mono" />
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-mono uppercase text-slate-400 block">Grid Ramp Assumption (W/min)</span>
            <input type="number" min={10} max={1000} value={rampLim} onChange={(e) => setRampLim(Number(e.target.value))} className="w-full p-2 ss-input font-mono" />
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-mono uppercase text-slate-400 block">Battery Capacity (Wh)</span>
            <input type="number" min={100} max={100000} step={50} value={capacityWh} onChange={(e) => setCapacityWh(Math.max(100, Number(e.target.value) || 500))} className="w-full p-2 ss-input font-mono" />
          </label>

          <label className="space-y-1">
            <span className="text-[10px] font-mono uppercase text-slate-400 block">Grid Supply Mode</span>
            <select value={gridMode} onChange={(e) => setGridMode(e.target.value as 'scenario' | 'limited' | 'disconnected')} className="w-full p-2 ss-input font-mono">
              <option value="scenario">Connected · scenario limit</option>
              <option value="limited">Connected · import cap (W)</option>
              <option value="disconnected">Disconnected · islanded</option>
            </select>
          </label>

          {gridMode === 'limited' && (
            <label className="space-y-1">
              <span className="text-[10px] font-mono uppercase text-slate-400 block">Grid Import Cap (W)</span>
              <input type="number" min={0} max={100000} step={25} value={gridImportLimitW} onChange={(e) => setGridImportLimitW(Math.max(0, Number(e.target.value) || 0))} className="w-full p-2 ss-input font-mono" />
            </label>
          )}

          <div className="md:col-span-2 flex flex-wrap items-end gap-5 pb-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={enableDR} onChange={(e) => setEnableDR(e.target.checked)} className="accent-cyan-400" />
              <span>Enable Flexible Load Scheduling</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={enableFaults} onChange={(e) => setEnableFaults(e.target.checked)} className="accent-cyan-400" />
              <span>Enable Fault Quality Checks</span>
            </label>
          </div>
        </div>
        <button
          type="submit"
          disabled={launching}
          className="px-5 py-2.5 rounded-lg ss-btn-primary font-semibold text-xs disabled:opacity-50"
        >
          {launching ? 'Running Simulation...' : 'Execute & Save Reproducible Run'}
        </button>
      </form>
    </div>
  );
};
