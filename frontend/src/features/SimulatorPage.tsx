import React, { useState } from 'react';
import { Play, Pause, SkipForward, RotateCcw, Database, Sparkles } from 'lucide-react';
import { SectionHeader } from '../components/UI';
import type { ControllerName, OperatingMode, RunCreatePayload, ScenarioSpec } from '../services/types';

interface Props {
  scenarios: ScenarioSpec[];
  launching: boolean;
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
  const [controller, setController] = useState<ControllerName>('adaptive_reserve');
  const [agentMode, setAgentMode] = useState<'centralized' | 'coordinated'>('coordinated');
  const [split, setSplit] = useState<'validation' | 'locked_test'>('locked_test');
  const [duration, setDuration] = useState<number>(360);
  const [initialSoc, setInitialSoc] = useState<number>(0.5);
  const [seed, setSeed] = useState<number>(42);
  const [rampLim, setRampLim] = useState<number>(100);
  const [enableDR, setEnableDR] = useState<boolean>(true);
  const [enableFaults, setEnableFaults] = useState<boolean>(true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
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
      capacity_wh: 500,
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
              <option value="adaptive_reserve">adaptive_reserve (Error Blocks)</option>
              <option value="forecast_aware">forecast_aware (15-Step MPC)</option>
              <option value="fixed_reserve">fixed_reserve</option>
              <option value="reactive_ramp">reactive_ramp</option>
              <option value="no_battery">no_battery (Untreated Baseline)</option>
            </select>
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
