import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Box,
  TrendingUp,
  Gauge,
  Sliders,
  CalendarClock,
  ShieldAlert,
  BarChart3,
  Database,
  Cpu,
  SunMedium,
  Moon,
  Sparkles,
  Menu,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import type {
  HealthResponse,
  NavPage,
  RunCreatePayload,
  RunSummary,
  ScenarioSpec,
  StepRow,
} from '../services/types';
import { ModeBadge } from '../components/UI';
import { OverviewPage } from '../features/OverviewPage';
import { ScenePage } from '../features/ScenePage';
import { ForecastPage } from '../features/ForecastPage';
import { ControlPage } from '../features/ControlPage';
import { SimulatorPage } from '../features/SimulatorPage';
import { DemandResponsePage } from '../features/DemandResponsePage';
import { FaultsPage } from '../features/FaultsPage';
import { ExperimentsPage } from '../features/ExperimentsPage';
import { DataModelsPage } from '../features/DataModelsPage';
import { SystemPage } from '../features/SystemPage';

const NAV_ITEMS: { id: NavPage; label: string; icon: React.FC<any> }[] = [
  { id: 'overview', label: 'Command Centre', icon: LayoutDashboard },
  { id: 'scene', label: 'Live Energy Scene', icon: Box },
  { id: 'forecast', label: 'Forecast Studio', icon: TrendingUp },
  { id: 'control', label: 'Energy Control', icon: Gauge },
  { id: 'simulator', label: 'Simulator / Twin', icon: Sliders },
  { id: 'dr', label: 'Deficit & DR', icon: CalendarClock },
  { id: 'faults', label: 'Fault Monitor', icon: ShieldAlert },
  { id: 'experiments', label: 'Experiments', icon: BarChart3 },
  { id: 'data', label: 'Data & Models', icon: Database },
  { id: 'system', label: 'System / Hardware', icon: Cpu },
];

export const App: React.FC = () => {
  const [page, setPage] = useState<NavPage>('overview');
  const [dark, setDark] = useState<boolean>(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [mobileOpen, setMobileOpen] = useState<boolean>(false);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [connected, setConnected] = useState<boolean>(false);
  const [scenarios, setScenarios] = useState<ScenarioSpec[]>([]);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [steps, setSteps] = useState<StepRow[]>([]);
  const [metrics, setMetrics] = useState<any>(null);
  const [events, setEvents] = useState<any>(null);
  const [launching, setLaunching] = useState<boolean>(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const [currentStepIdx, setCurrentStepIdx] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(false);
  const [speed, setSpeed] = useState<number>(4);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  const refreshMeta = useCallback(async () => {
    try {
      const [h, sc, rs] = await Promise.all([api.health(), api.scenarios(), api.runs(250)]);
      setHealth(h);
      setScenarios(sc.scenarios);
      setRuns(rs.runs);
      setConnected(true);
      setBannerError(null);
      if (!activeRunId && rs.runs.length > 0) {
        const preferred =
          rs.runs.find((r) => r.run_id === 'cmp_day00_adaptive_reserve' && r.status === 'completed') ||
          rs.runs.find((r) => r.run_id === 'dr_demo_flexible_pump_beneficial' && r.status === 'completed') ||
          rs.runs.find((r) => r.status === 'completed' && r.mode === 'replay') ||
          rs.runs.find((r) => r.status === 'completed') ||
          rs.runs[0];
        setActiveRunId(preferred.run_id);
      }
    } catch (e: any) {
      setConnected(false);
      setBannerError(`Local API unreachable: ${e?.message || 'connection refused'}`);
    }
  }, [activeRunId]);

  useEffect(() => {
    refreshMeta();
    const id = setInterval(refreshMeta, 8000);
    return () => clearInterval(id);
  }, [refreshMeta]);

  const loadRunData = useCallback(async (runId: string) => {
    try {
      const [ser, met] = await Promise.all([
        api.runSeries(runId, 1440),
        api.runMetrics(runId).catch(() => null),
      ]);
      const rows = ser.rows || [];
      setSteps(rows);
      setMetrics(met?.metrics || null);
      setEvents(met?.events || null);
      // Default to peak-solar active step so 3D scene immediately shows live PV, battery & grid flows
      let bestIdx = Math.max(0, rows.length - 1);
      let maxPv = -1;
      for (let i = 0; i < rows.length; i++) {
        if ((rows[i].pv_w || 0) > maxPv) {
          maxPv = rows[i].pv_w || 0;
          bestIdx = i;
        }
      }
      setCurrentStepIdx(maxPv > 5 ? bestIdx : Math.floor(rows.length / 2));
    } catch (e: any) {
      setBannerError(`Failed loading run ${runId}: ${e?.message}`);
    }
  }, []);

  useEffect(() => {
    if (activeRunId) loadRunData(activeRunId);
  }, [activeRunId, loadRunData]);

  useEffect(() => {
    if (!playing || steps.length === 0) return;
    const intervalMs = Math.max(40, Math.round(500 / speed));
    const t = setInterval(() => {
      setCurrentStepIdx((prev) => {
        if (prev >= steps.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => clearInterval(t);
  }, [playing, speed, steps.length]);

  const handleLaunch = async (payload: RunCreatePayload) => {
    setLaunching(true);
    setBannerError(null);
    try {
      const created = await api.createRun(payload);
      const rid = created.run_id;
      for (let i = 0; i < 120; i++) {
        await new Promise((r) => setTimeout(r, 250));
        const st = await api.runDetail(rid);
        if (st.status === 'completed' || st.status === 'stopped') break;
        if (st.status === 'failed') throw new Error(st.error || 'Run failed');
      }
      await refreshMeta();
      setActiveRunId(rid);
      await loadRunData(rid);
      setPage('overview');
    } catch (e: any) {
      setBannerError(e?.message || 'Run launch failed');
    } finally {
      setLaunching(false);
    }
  };

  const quickLaunch = (scenario: string) => {
    handleLaunch({
      mode: 'scenario',
      scenario_name: scenario,
      controller: 'adaptive_reserve',
      agent_mode: 'coordinated',
      duration_steps: 480,
      initial_soc: 0.52,
      seed: 102,
      ramp_limit_w_per_min: 100,
      capacity_wh: 500,
      enable_dr: true,
      enable_fault_checks: true,
    });
  };

  const activeRun = runs.find((r) => r.run_id === activeRunId) || null;
  const activeStep = steps[currentStepIdx] || steps[steps.length - 1] || null;

  return (
    <div className={`relative min-h-screen flex ${reducedMotion ? 'reduce-motion' : ''}`}>
      {/* Full-site Dark / Light Background Artwork (cropped from frontend/bg/) */}
      <div
        className="app-bg-layer"
        style={{ backgroundImage: "url('/bg-dark.jpg')", opacity: dark ? 1 : 0 }}
        aria-hidden="true"
      />
      <div
        className="app-bg-layer"
        style={{ backgroundImage: "url('/bg-light.jpg')", opacity: dark ? 0 : 1 }}
        aria-hidden="true"
      />
      <div className="app-bg-scrim" aria-hidden="true" />

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 sidebar-glass flex flex-col transition-transform lg:relative lg:z-20 lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Primary navigation"
      >
        <div className="p-4 border-b border-slate-500/25 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shadow-sm" />
              <span className="font-bold tracking-tight text-base">SolarSymphony</span>
            </div>
            <div className="text-[10px] font-mono text-slate-700 dark:text-slate-300 mt-0.5 uppercase">
              Smart Microgrid Console
            </div>
          </div>
          <button
            className="lg:hidden p-1 rounded hover:bg-slate-500/10"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-2.5 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => {
                setPage(id);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition ${
                page === id
                  ? 'bg-amber-500/25 text-amber-900 dark:text-amber-300 border border-amber-500/45 shadow-sm backdrop-blur-sm'
                  : 'text-slate-900 dark:text-slate-200 hover:bg-white/40 dark:hover:bg-slate-800/45 border border-transparent'
              }`}
              aria-current={page === id ? 'page' : undefined}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-500/25 bg-white/35 dark:bg-slate-950/35 text-[10px] font-mono text-slate-800 dark:text-slate-200 space-y-1">
          <div>SIGN: B&gt;0 Discharge · G&gt;0 Import</div>
          <div>RIG: 500 Wh · ±400 W · η=0.95/dir</div>
          <div className="text-amber-900 dark:text-amber-300 font-semibold">ESP32 HIL: Offline (Not Validated)</div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-14 px-4 header-glass flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              className="lg:hidden p-1.5 rounded border border-slate-500/30"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <ModeBadge mode={activeRun?.mode || 'scenario'} connected={connected} />
            {runs.length > 0 && (
              <select
                value={activeRunId || ''}
                onChange={(e) => setActiveRunId(e.target.value)}
                className="hidden sm:block max-w-[300px] px-2.5 py-1.5 rounded-md border border-slate-500/40 bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100 text-[11px] font-mono truncate focus:ring-1 focus:ring-cyan-400"
                aria-label="Select simulation run"
              >
                {(() => {
                  const drRuns = runs.filter((r) => r.run_id.startsWith('dr_') || (r.scenario_name || '').includes('pump'));
                  const faultRuns = runs.filter((r) => r.run_id.startsWith('fault_') || (r.scenario_name || '').includes('fault') || (r.scenario_name || '').includes('genuine_cloud'));
                  const cmpRuns = runs.filter((r) => r.run_id.startsWith('cmp_') || r.run_id.startsWith('agent_') || r.run_id.startsWith('ablation_'));
                  const scenRuns = runs.filter((r) => r.run_id.startsWith('scen_') && !drRuns.includes(r) && !faultRuns.includes(r));
                  const used = new Set([...drRuns, ...faultRuns, ...cmpRuns, ...scenRuns].map((r) => r.run_id));
                  const otherRuns = runs.filter((r) => !used.has(r.run_id));
                  const renderOpts = (arr: RunSummary[]) =>
                    arr.map((r) => (
                      <option key={r.run_id} value={r.run_id}>
                        {r.run_id} ({r.status})
                      </option>
                    ));
                  return (
                    <>
                      {drRuns.length > 0 && <optgroup label="Demand Response / Flexible Tasks">{renderOpts(drRuns)}</optgroup>}
                      {faultRuns.length > 0 && <optgroup label="Fault Injection & Recovery">{renderOpts(faultRuns)}</optgroup>}
                      {cmpRuns.length > 0 && <optgroup label="Locked-Test Historical Replay">{renderOpts(cmpRuns)}</optgroup>}
                      {scenRuns.length > 0 && <optgroup label="Synthetic Stress Scenarios">{renderOpts(scenRuns)}</optgroup>}
                      {otherRuns.length > 0 && <optgroup label="Sensitivity Sweep & Other Runs">{renderOpts(otherRuns)}</optgroup>}
                    </>
                  );
                })()}
              </select>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setReducedMotion((m) => !m)}
              className={`px-2 py-1 rounded-md border text-[11px] font-mono flex items-center gap-1 transition ${
                reducedMotion
                  ? 'border-cyan-500/50 bg-cyan-500/20 text-cyan-800 dark:text-cyan-300'
                  : 'border-slate-500/35 bg-white/35 dark:bg-slate-900/35 text-slate-800 dark:text-slate-200 hover:bg-white/55 dark:hover:bg-slate-800/55'
              }`}
              title="Toggle reduced motion"
              aria-label="Toggle reduced motion"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{reducedMotion ? 'Motion Off' : 'Motion On'}</span>
            </button>
            <button
              onClick={() => setDark((d) => !d)}
              className="p-1.5 rounded-md border border-slate-500/35 bg-white/35 dark:bg-slate-900/35 text-slate-800 dark:text-slate-200 hover:bg-white/55 dark:hover:bg-slate-800/55 transition"
              title="Toggle dark/light theme"
              aria-label="Toggle dark/light theme"
            >
              {dark ? <SunMedium className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {bannerError && (
          <div className="mx-4 mt-3 px-4 py-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-400 text-xs font-mono">
            {bannerError}
          </div>
        )}

        <main className="flex-1 p-4 md:p-5 overflow-x-hidden">
          {page === 'overview' && (
            <OverviewPage
              activeRun={activeRun}
              steps={steps}
              metrics={metrics}
              currentStepIdx={currentStepIdx}
              dark={dark}
              reducedMotion={reducedMotion}
              onNavigate={setPage}
              onQuickLaunch={quickLaunch}
            />
          )}
          {page === 'scene' && (
            <ScenePage
              step={activeStep}
              dark={dark}
              reducedMotion={reducedMotion}
              runId={activeRunId}
            />
          )}
          {page === 'forecast' && <ForecastPage dark={dark} />}
          {page === 'control' && <ControlPage steps={steps} metrics={metrics} dark={dark} />}
          {page === 'simulator' && (
            <SimulatorPage
              scenarios={scenarios}
              launching={launching}
              onLaunch={handleLaunch}
              totalSteps={steps.length}
              currentStepIdx={currentStepIdx}
              playing={playing}
              speed={speed}
              onTogglePlay={() => setPlaying((p) => !p)}
              onStepForward={() => setCurrentStepIdx((p) => Math.min(steps.length - 1, p + 1))}
              onResetPlay={() => {
                setPlaying(false);
                setCurrentStepIdx(0);
              }}
              onChangeSpeed={setSpeed}
              onScrub={setCurrentStepIdx}
            />
          )}
          {page === 'dr' && (
            <DemandResponsePage
              steps={steps}
              metrics={metrics}
              dark={dark}
              activeRunId={activeRunId}
              availableRunIds={runs.map((r) => r.run_id)}
              onSelectRun={setActiveRunId}
            />
          )}
          {page === 'faults' && (
            <FaultsPage
              steps={steps}
              metrics={metrics}
              events={events}
              dark={dark}
              activeRunId={activeRunId}
              availableRunIds={runs.map((r) => r.run_id)}
              onSelectRun={setActiveRunId}
            />
          )}
          {page === 'experiments' && <ExperimentsPage dark={dark} />}
          {page === 'data' && <DataModelsPage />}
          {page === 'system' && <SystemPage health={health} connected={connected} />}
        </main>
      </div>
    </div>
  );
};
