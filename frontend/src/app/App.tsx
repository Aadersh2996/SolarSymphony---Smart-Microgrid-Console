import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { AnimatePresence, motion } from 'framer-motion';
import {
  LayoutDashboard,
  Box,
  TrendingUp,
  Gauge,
  Sliders,
  CalendarClock,
  ShieldAlert,
  BarChart3,
  FlaskConical,
  Database,
  Cpu,
  SunMedium,
  Moon,
  Sparkles,
  Menu,
  X,
  CloudSun,
  PanelLeftClose,
  PanelLeftOpen,
  Presentation,
} from 'lucide-react';
import { api } from '../services/api';
import type { DemoPresetSpec } from '../services/plainEnglish';
import { cursorBus } from '../services/cursorBus';
import type {
  EnvironmentSettings,
  HealthResponse,
  LocationPreset,
  NavPage,
  RunCreatePayload,
  RunSummary,
  ScenarioSpec,
  StepRow,
} from '../services/types';
import { DEFAULT_ENV, EnvironmentPanel, WEATHER_PRESETS } from '../components/EnvironmentPanel';
import { BootSequence } from '../components/BootSequence';
import { ModeBadge, StreamPill } from '../components/UI';
import { SolarCursor } from '../components/SolarCursor';
import { MotionProvider, motionBus, useMotion, type QualityTier } from '../motion/MotionEngine';
import { OverviewPage } from '../features/OverviewPage';
import { PresenterPage } from '../features/PresenterPage';
import { ScenePage } from '../features/ScenePage';
import { ForecastPage } from '../features/ForecastPage';
import { ControlPage } from '../features/ControlPage';
import { SimulatorPage } from '../features/SimulatorPage';
import { DemandResponsePage } from '../features/DemandResponsePage';
import { FaultsPage } from '../features/FaultsPage';
import { ExperimentsPage } from '../features/ExperimentsPage';
import { ValidationStudioPage } from '../features/ValidationStudioPage';
import { DataModelsPage } from '../features/DataModelsPage';
import { SystemPage } from '../features/SystemPage';

interface NavGroup {
  title: string;
  items: { id: NavPage; label: string; icon: React.FC<any> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Operations',
    items: [
      { id: 'overview', label: 'Command Centre', icon: LayoutDashboard },
      { id: 'scene', label: 'Live Energy Scene', icon: Box },
      { id: 'simulator', label: 'Simulator / Twin', icon: Sliders },
    ],
  },
  {
    title: 'Intelligence',
    items: [
      { id: 'forecast', label: 'Forecast Studio', icon: TrendingUp },
      { id: 'control', label: 'Energy Control', icon: Gauge },
      { id: 'dr', label: 'Deficit & DR', icon: CalendarClock },
    ],
  },
  {
    title: 'Reliability',
    items: [{ id: 'faults', label: 'Fault Monitor', icon: ShieldAlert }],
  },
  {
    title: 'Research & Platform',
    items: [
      { id: 'experiments', label: 'Experiments', icon: BarChart3 },
      { id: 'validation', label: 'Conference Lab', icon: FlaskConical },
      { id: 'data', label: 'Data & Models', icon: Database },
      { id: 'system', label: 'System / Hardware', icon: Cpu },
    ],
  },
];

const SolarBrandMark: React.FC = () => (
  <svg width="26" height="26" viewBox="0 0 28 28" className="shrink-0" aria-hidden="true">
    <defs>
      <linearGradient id="ssLogoGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#fbbf24" />
        <stop offset="100%" stopColor="#06b6d4" />
      </linearGradient>
    </defs>
    <circle cx="14" cy="14" r="11.5" fill="none" stroke="url(#ssLogoGrad)" strokeWidth="1.6" opacity="0.88" />
    <circle cx="14" cy="14" r="7.2" fill="none" stroke="#f59e0b" strokeWidth="1.1" strokeDasharray="3 2.5" opacity="0.72" />
    <circle cx="14" cy="14" r="3.4" fill="#f59e0b" />
    <circle cx="22.8" cy="8.4" r="1.7" fill="#22d3ee" />
  </svg>
);

const VALID_PAGES: NavPage[] = [
  'overview',
  'scene',
  'forecast',
  'control',
  'simulator',
  'dr',
  'faults',
  'experiments',
  'validation',
  'data',
  'system',
];

function readHashPage(): NavPage {
  if (typeof window === 'undefined') return 'overview';
  const h = window.location.hash.replace(/^#\/?/, '').trim() as NavPage;
  return VALID_PAGES.includes(h) ? h : 'overview';
}

const AppShell: React.FC<{ page: NavPage; setPage: (p: NavPage) => void }> = ({ page, setPage }) => {
  const { reducedMotion, setReducedMotion, qualityTier, setQualityTier, tierCfg, markBootDone } = useMotion();
  const [dark, setDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('solarsymphony-theme') !== 'light';
    } catch {
      return true;
    }
  });
  const [compactNav, setCompactNav] = useState<boolean>(() => {
    try {
      return localStorage.getItem('solarsymphony-sidebar-compact') === 'true';
    } catch {
      return false;
    }
  });
  const [presenter, setPresenter] = useState<boolean>(() => {
    try {
      return localStorage.getItem('solarsymphony-presenter') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState<boolean>(false);
  const [envDrawerOpen, setEnvDrawerOpen] = useState<boolean>(false);
  const [initProgress, setInitProgress] = useState<number>(0.15);
  const [apiReady, setApiReady] = useState<boolean>(false);
  const [bootReplayKey, setBootReplayKey] = useState<number>(0);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [connected, setConnected] = useState<boolean>(false);
  const [scenarios, setScenarios] = useState<ScenarioSpec[]>([]);
  const [locations, setLocations] = useState<Record<string, LocationPreset>>({});
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [manifest, setManifest] = useState<any>(null);
  const [steps, setSteps] = useState<StepRow[]>([]);
  const [metrics, setMetrics] = useState<any>(null);
  const [events, setEvents] = useState<any>(null);
  const [launching, setLaunching] = useState<boolean>(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const [env, setEnv] = useState<EnvironmentSettings>(DEFAULT_ENV);
  const [currentStepIdx, setCurrentStepIdx] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(false);
  const [speed, setSpeed] = useState<number>(4);

  const [liveStatus, setLiveStatus] = useState<string>('completed');
  const [livePaused, setLivePaused] = useState<boolean>(false);
  const [wsState, setWsState] = useState<'idle' | 'open' | 'reconnecting' | 'closed'>('idle');
  const wsRef = useRef<WebSocket | null>(null);
  const streamingRunIdRef = useRef<string | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptsRef = useRef<number>(0);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const waveRef = useRef<HTMLDivElement | null>(null);
  const sweepRef = useRef<HTMLDivElement | null>(null);
  const bgDarkRef = useRef<HTMLDivElement | null>(null);
  const bgLightRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem('solarsymphony-theme', dark ? 'dark' : 'light');
    } catch {
    }
  }, [dark]);

  useEffect(() => {
    try {
      localStorage.setItem('solarsymphony-sidebar-compact', String(compactNav));
    } catch {
    }
  }, [compactNav]);

  useEffect(() => {
    try {
      localStorage.setItem('solarsymphony-presenter', String(presenter));
    } catch {
    }
  }, [presenter]);

  useEffect(() => {
    cursorBus.setLoading(launching);
  }, [launching]);

  useEffect(() => {
    if (reducedMotion) return;
    const xDark = bgDarkRef.current ? gsap.quickTo(bgDarkRef.current, 'x', { duration: 0.75, ease: 'power3.out', force3D: true }) : null;
    const yDark = bgDarkRef.current ? gsap.quickTo(bgDarkRef.current, 'y', { duration: 0.75, ease: 'power3.out', force3D: true }) : null;
    const xLight = bgLightRef.current ? gsap.quickTo(bgLightRef.current, 'x', { duration: 0.75, ease: 'power3.out', force3D: true }) : null;
    const yLight = bgLightRef.current ? gsap.quickTo(bgLightRef.current, 'y', { duration: 0.75, ease: 'power3.out', force3D: true }) : null;

    let rafId = 0;
    let lastEvt: MouseEvent | null = null;
    const flush = () => {
      rafId = 0;
      const e = lastEvt;
      if (!e) return;
      const nx = (e.clientX / window.innerWidth - 0.5) * -14;
      const ny = (e.clientY / window.innerHeight - 0.5) * -9;
      xDark?.(nx);
      yDark?.(ny);
      xLight?.(nx);
      yLight?.(ny);
      const el = (e.target as HTMLElement | null)?.closest('.panel') as HTMLElement | null;
      if (el) {
        const rect = el.getBoundingClientRect();
        el.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
        el.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
      }
    };
    const onMove = (e: MouseEvent) => {
      lastEvt = e;
      if (!rafId) rafId = window.requestAnimationFrame(flush);
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', onMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [reducedMotion]);

  const toggleTheme = (e: React.MouseEvent<HTMLButtonElement>) => {
    const nextDark = !dark;
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> };
    };
    if (reducedMotion || !doc.startViewTransition) {
      setDark(nextDark);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );
    const vt = doc.startViewTransition(() => {
      document.documentElement.classList.toggle('dark', nextDark);
      setDark(nextDark);
    });
    vt.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 580,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          pseudoElement: '::view-transition-new(root)',
        }
      );
    }).catch(() => {});
  };

  useEffect(() => {
    if (reducedMotion) return;
    motionBus.emitPulse(`route:${page}`);
    if (sweepRef.current) {
      gsap.fromTo(
        sweepRef.current,
        { scaleX: 0, opacity: 1 },
        {
          scaleX: 1,
          duration: 0.42,
          ease: 'power3.out',
          onComplete: () => {
            if (sweepRef.current) {
              gsap.to(sweepRef.current, { opacity: 0, duration: 0.28, ease: 'power1.out' });
            }
          },
        }
      );
    }
    if (waveRef.current && tierCfg.enableEnergyWave) {
      gsap.fromTo(
        waveRef.current,
        { xPercent: -120, opacity: 0.85 },
        { xPercent: 160, opacity: 0, duration: 0.56, ease: 'power3.inOut' }
      );
    }
  }, [page, reducedMotion, tierCfg.enableEnergyWave]);

  useEffect(() => {
    if (envDrawerOpen && drawerRef.current && !reducedMotion) {
      const ctx = gsap.context(() => {
        gsap.fromTo(drawerRef.current, { x: 48, opacity: 0 }, { x: 0, opacity: 1, duration: 0.32, ease: 'power3.out' });
      }, drawerRef);
      return () => ctx.revert();
    }
  }, [envDrawerOpen, reducedMotion]);

  useEffect(() => {
    return () => {
      if (wsRef.current) wsRef.current.close();
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
    };
  }, []);

  const refreshMeta = useCallback(async () => {
    try {
      const h = await api.health();
      setHealth(h);
      setInitProgress((p) => Math.max(p, 0.4));
      const sc = await api.scenarios();
      setScenarios(sc.scenarios);
      if (sc.locations) setLocations(sc.locations);
      setInitProgress((p) => Math.max(p, 0.7));
      const rs = await api.runs(250);
      setRuns(rs.runs);
      setInitProgress(1);
      setApiReady(true);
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

  const loadRunData = useCallback(async (runId: string, preserveIdx = false) => {
    try {
      const [det, ser, met] = await Promise.all([
        api.runDetail(runId).catch(() => null),
        api.runSeries(runId, 1440),
        api.runMetrics(runId).catch(() => null),
      ]);
      const rows = ser.rows || [];
      setSteps(rows);
      setManifest(det?.manifest || null);
      setMetrics(met?.metrics || null);
      setEvents(met?.events || null);
      setLiveStatus(det?.status || 'completed');
      setLivePaused(!!det?.paused);
      if (preserveIdx) {
        setCurrentStepIdx(Math.max(0, rows.length - 1));
      } else {
        let bestIdx = Math.max(0, rows.length - 1);
        let maxPv = -1;
        for (let i = 0; i < rows.length; i++) {
          if ((rows[i].pv_w || 0) > maxPv) {
            maxPv = rows[i].pv_w || 0;
            bestIdx = i;
          }
        }
        setCurrentStepIdx(maxPv > 5 ? bestIdx : Math.floor(rows.length / 2));
      }
    } catch (e: any) {
      setBannerError(`Failed loading run ${runId}: ${e?.message}`);
    }
  }, []);

  useEffect(() => {
    if (activeRunId && wsState !== 'open' && streamingRunIdRef.current !== activeRunId) {
      loadRunData(activeRunId);
    }
  }, [activeRunId, loadRunData, wsState]);

  useEffect(() => {
    if (!playing || steps.length === 0 || liveStatus === 'running') return;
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
  }, [playing, speed, steps.length, liveStatus]);

  const openRunStream = useCallback((runId: string, resetList = true) => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const wsUrl = `${proto}://127.0.0.1:8000/runs/${encodeURIComponent(runId)}/ws`;
    streamingRunIdRef.current = runId;
    setWsState('reconnecting');
    if (resetList) {
      reconnectAttemptsRef.current = 0;
      setSteps([]);
      setCurrentStepIdx(0);
      setMetrics(null);
      setEvents(null);
    }
    setLiveStatus('running');
    setLivePaused(false);

    let terminal = false;
    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;
      ws.onopen = () => {
        reconnectAttemptsRef.current = 0;
        setWsState('open');
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.paused !== undefined) setLivePaused(!!msg.paused);
          if (msg.step) {
            setSteps((prev) => {
              const last = prev[prev.length - 1];
              if (last && last.step === msg.step.step) return prev;
              const next = [...prev, msg.step];
              setCurrentStepIdx(next.length - 1);
              return next;
            });
          }
          if (msg.status === 'completed' || msg.status === 'stopped' || msg.status === 'failed') {
            terminal = true;
            streamingRunIdRef.current = null;
            setLiveStatus(msg.status);
            setWsState('closed');
            ws.close();
            refreshMeta().then(() => loadRunData(runId, true));
          }
        } catch {
        }
      };
      const scheduleReconnect = () => {
        if (terminal || reconnectAttemptsRef.current >= 6) {
          setWsState('closed');
          return;
        }
        const delayMs = Math.min(8000, 1000 * 2 ** reconnectAttemptsRef.current);
        reconnectAttemptsRef.current += 1;
        setWsState('reconnecting');
        reconnectTimerRef.current = window.setTimeout(() => {
          api
            .runDetail(runId)
            .then((det) => {
              if (det.status === 'running') {
                openRunStream(runId, false);
              } else {
                streamingRunIdRef.current = null;
                setLiveStatus(det.status);
                setWsState('closed');
                loadRunData(runId, true);
              }
            })
            .catch(() => {
              scheduleReconnect();
            });
        }, delayMs);
      };
      ws.onerror = () => scheduleReconnect();
      ws.onclose = () => {
        if (!terminal) scheduleReconnect();
      };
    } catch {
      setWsState('closed');
    }
  }, [loadRunData, refreshMeta]);

  const handleLaunch = async (payload: RunCreatePayload, streamLive = true) => {
    setLaunching(true);
    setBannerError(null);
    setPlaying(false);
    try {
      const created = await api.createRun({
        ...payload,
        replay_delay_ms: streamLive ? payload.replay_delay_ms ?? env.replayDelayMs : 0,
      });
      const rid = created.run_id;
      const shouldStream = streamLive && (payload.replay_delay_ms ?? env.replayDelayMs) > 0;
      if (shouldStream) {
        streamingRunIdRef.current = rid;
      }
      setActiveRunId(rid);
      await refreshMeta();
      if (shouldStream) {
        openRunStream(rid, true);
      } else {
        for (let i = 0; i < 120; i++) {
          await new Promise((r) => setTimeout(r, 250));
          const st = await api.runDetail(rid);
          if (st.status === 'completed' || st.status === 'stopped') break;
          if (st.status === 'failed') throw new Error(st.error || 'Run failed');
        }
        await refreshMeta();
        await loadRunData(rid, true);
      }
      setEnvDrawerOpen(false);
      setPage('overview');
    } catch (e: any) {
      setBannerError(e?.message || 'Run launch failed');
    } finally {
      setLaunching(false);
    }
  };

  const applyEnvRun = () => {
    const startIso = `2026-06-01T${env.timeOfDay || '07:00'}:00+00:00`;
    setEnv((prev) => ({ ...prev, visualPreview: false }));
    handleLaunch(
      {
        mode: 'scenario',
        scenario_name: 'cloud_ramp',
        controller: 'adaptive_reserve',
        agent_mode: 'coordinated',
        duration_steps: 240,
        initial_soc: env.initialSocPct / 100,
        seed: 102,
        ramp_limit_w_per_min: env.rampLimitWPerMin,
        capacity_wh: env.batteryCapacityWh,
        grid_mode: env.gridMode,
        grid_import_limit_w:
          env.gridMode === 'limited'
            ? env.gridImportLimitW
            : env.gridMode === 'disconnected'
            ? 0
            : null,
        enable_dr: true,
        enable_fault_checks: true,
        replay_delay_ms: env.replayDelayMs,
        latitude_deg: env.latitudeDeg,
        longitude_deg: env.longitudeDeg,
        start_time_utc: startIso,
        pv_capacity_w: env.pvCapacityW,
        cloud_coverage_pct: env.cloudCoveragePct,
        cloud_density: env.cloudDensity,
        wind_speed_ms: env.windSpeedMs,
        wind_direction_deg: env.windDirectionDeg,
        ambient_temp_c: env.ambientTempC,
        base_load_w: env.baseLoadW,
        irradiance_override_wm2: env.irradianceMode === 'manual' ? env.irradianceWm2 : null,
      },
      env.replayDelayMs > 0
    );
  };

  const handleQuickWeather = (presetKey: string) => {
    const p = WEATHER_PRESETS.find((w) => w.key === presetKey);
    if (!p) return;
    setEnv((prev) => ({ ...prev, ...p.patch, visualPreview: true }));
  };

  const handlePause = async () => {
    if (!activeRunId) return;
    try {
      await api.pauseRun(activeRunId);
      setLivePaused(true);
    } catch (e: any) {
      setBannerError(e?.message);
    }
  };

  const handleResume = async () => {
    if (!activeRunId) return;
    try {
      await api.resumeRun(activeRunId);
      setLivePaused(false);
    } catch (e: any) {
      setBannerError(e?.message);
    }
  };

  const handleStop = async () => {
    if (!activeRunId) return;
    try {
      await api.stopRun(activeRunId);
    } catch (e: any) {
      setBannerError(e?.message);
    }
  };

  const quickLaunch = (scenario: string) => {
    handleLaunch({
      mode: 'scenario',
      scenario_name: scenario,
      controller: 'adaptive_reserve',
      agent_mode: 'coordinated',
      duration_steps: 240,
      initial_soc: 0.52,
      seed: 102,
      ramp_limit_w_per_min: 100,
      capacity_wh: 500,
      enable_dr: true,
      enable_fault_checks: true,
      replay_delay_ms: 40,
    });
  };

  const launchPreset = (preset: DemoPresetSpec) => {
    handleLaunch({
      mode: preset.mode,
      scenario_name: preset.mode === 'scenario' ? preset.scenario_name : undefined,
      split: 'locked_test',
      controller: preset.controller,
      agent_mode: 'coordinated',
      duration_steps: preset.duration_steps,
      initial_soc: 0.52,
      seed: 102,
      ramp_limit_w_per_min: 100,
      capacity_wh: 500,
      enable_dr: true,
      enable_fault_checks: true,
      replay_delay_ms: 40,
    });
  };

  const activeRun = runs.find((r) => r.run_id === activeRunId) || null;
  const activeStep = steps[currentStepIdx] || steps[steps.length - 1] || null;
  const isLiveRunning = liveStatus === 'running';

  return (
    <div className={`relative min-h-screen flex ${reducedMotion ? 'reduce-motion' : ''} ${presenter ? 'presenter-mode' : ''}`}>
      <BootSequence
        dark={dark}
        reducedMotion={reducedMotion}
        initProgress={initProgress}
        apiReady={apiReady}
        replayKey={bootReplayKey}
        onComplete={markBootDone}
      />
      <SolarCursor dark={dark} reducedMotion={reducedMotion} enableTrail={tierCfg.enableCursorTrail} />
      <div ref={sweepRef} className="horizon-sweep opacity-0" aria-hidden="true" />
      <div
        ref={waveRef}
        className="fixed inset-y-0 left-0 w-1/3 z-[90] pointer-events-none opacity-0"
        style={{
          background: dark
            ? 'linear-gradient(90deg, transparent, rgba(34,211,238,0.14), rgba(245,158,11,0.08), transparent)'
            : 'linear-gradient(90deg, transparent, rgba(2,132,199,0.10), rgba(245,158,11,0.08), transparent)',
        }}
        aria-hidden="true"
      />

      <div
        ref={bgDarkRef}
        className="app-bg-layer"
        style={{ backgroundImage: "url('/bg-dark.jpg')", opacity: dark ? 0.92 : 0 }}
        aria-hidden="true"
      />
      <div
        ref={bgLightRef}
        className="app-bg-layer"
        style={{ backgroundImage: "url('/bg-light.jpg')", opacity: dark ? 0 : 0.92 }}
        aria-hidden="true"
      />
      <div className="app-bg-scrim" aria-hidden="true" />

      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/45 backdrop-blur-[2px] lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 sidebar-glass flex flex-col transition-[transform,width] duration-300 ease-out lg:relative lg:z-20 lg:translate-x-0 ${
          compactNav ? 'lg:w-[72px]' : 'w-64'
        } ${mobileOpen ? 'translate-x-0 w-64' : '-translate-x-full'}`}
        aria-label="Primary navigation"
      >
        <div className="h-[2px] w-full bg-gradient-to-r from-amber-500 via-cyan-400 to-emerald-400 opacity-80 shrink-0" aria-hidden="true" />
        <div className={`p-3.5 border-b border-slate-500/20 flex items-center ${compactNav ? 'lg:justify-center' : 'justify-between'}`}>
          <button
            type="button"
            onClick={() => setBootReplayKey((k) => k + 1)}
            title="Replay boot sequence"
            className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-85 transition"
          >
            <SolarBrandMark />
            <div className={compactNav ? 'lg:hidden min-w-0' : 'min-w-0'}>
              <div className="font-display font-bold tracking-tight text-[15px] leading-none truncate">
                SolarSymphony
              </div>
              <div className="text-[9px] font-mono text-slate-600 dark:text-slate-400 mt-1 uppercase tracking-[0.14em] truncate">
                Microgrid Console
              </div>
            </div>
          </button>
          <button
            className="lg:hidden p-1 rounded hover:bg-slate-500/15"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 px-2 py-2.5 space-y-3 overflow-y-auto">
          {NAV_GROUPS.map((grp) => (
            <div key={grp.title} className="space-y-0.5">
              <div className={`px-2.5 pb-1 text-[9px] font-mono uppercase tracking-[0.15em] text-slate-500 dark:text-slate-400/80 ${compactNav ? 'lg:hidden' : ''}`}>
                {grp.title}
              </div>
              {grp.items.map(({ id, label, icon: Icon }) => {
                const active = page === id;
                return (
                  <button
                    key={id}
                    onClick={() => {
                      setPresenter(false);
                      setPage(id);
                      setMobileOpen(false);
                    }}
                    title={compactNav ? label : undefined}
                    className={`group relative w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[12px] font-medium transition ${
                      compactNav ? 'lg:justify-center' : ''
                    } ${
                      active
                        ? 'text-amber-950 dark:text-amber-200 font-semibold'
                        : 'text-slate-800 dark:text-slate-300 hover:bg-white/40 dark:hover:bg-slate-800/45 border border-transparent'
                    }`}
                    aria-current={active ? 'page' : undefined}
                  >
                    {active && (
                      <motion.span
                        layoutId="active-nav-pill"
                        transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                        className="absolute inset-0 rounded-lg bg-amber-500/20 dark:bg-cyan-500/15 border border-amber-500/40 dark:border-cyan-400/35 shadow-sm -z-0"
                      >
                        <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-amber-500 dark:bg-cyan-400" />
                      </motion.span>
                    )}
                    <Icon
                      className={`relative z-10 w-4 h-4 shrink-0 transition-transform group-hover:scale-110 ${
                        active ? 'text-amber-600 dark:text-cyan-300' : ''
                      }`}
                      aria-hidden="true"
                    />
                    <span className={`relative z-10 truncate ${compactNav ? 'lg:hidden' : ''}`}>{label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-2.5 border-t border-slate-500/20 bg-white/30 dark:bg-slate-950/35 space-y-2">
          <div className={`text-[9.5px] font-mono text-slate-700 dark:text-slate-300 space-y-0.5 ${compactNav ? 'lg:hidden' : ''}`}>
            <div>SIGN: B&gt;0 Discharge · G&gt;0 Import</div>
            <div>RIG: 500 Wh · ±400 W · η=0.95/dir</div>
            <div className="text-amber-800 dark:text-amber-300 font-semibold">ESP32 HIL: Offline (Unvalidated)</div>
          </div>
          <button
            onClick={() => setCompactNav((c) => !c)}
            className="hidden lg:flex w-full items-center justify-center gap-1.5 py-1.5 rounded-md ss-btn-ghost text-[10px] font-mono"
            title={compactNav ? 'Expand navigation rail' : 'Collapse navigation rail'}
            aria-label={compactNav ? 'Expand navigation rail' : 'Collapse navigation rail'}
          >
            {compactNav ? <PanelLeftOpen className="w-3.5 h-3.5" /> : <PanelLeftClose className="w-3.5 h-3.5" />}
            {!compactNav && <span>Compact Rail</span>}
          </button>
        </div>
      </aside>

      <div className="relative z-10 flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-14 px-4 header-glass flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              className="lg:hidden p-1.5 rounded-md ss-btn-ghost"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <ModeBadge mode={activeRun?.mode || 'scenario'} connected={connected} />
            <StreamPill status={livePaused ? 'paused' : liveStatus} wsState={wsState} />
            {runs.length > 0 && (
              <select
                value={activeRunId || ''}
                onChange={(e) => {
                  if (wsRef.current) wsRef.current.close();
                  if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
                  setWsState('idle');
                  setActiveRunId(e.target.value);
                }}
                className="hidden sm:block max-w-[250px] px-2.5 py-1 ss-input text-[11px] font-mono truncate"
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

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => setPresenter((v) => !v)}
              className={`px-2.5 py-1.5 rounded-md border text-[11px] font-mono flex items-center gap-1.5 transition ${
                presenter
                  ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 font-semibold'
                  : 'ss-btn-ghost'
              }`}
              title="Toggle plain-English Presenter Mode for demos"
              aria-label="Toggle Presenter Mode"
            >
              <Presentation className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{presenter ? 'Presenter On' : 'Presenter'}</span>
            </button>
            <button
              onClick={() => setEnvDrawerOpen((o) => !o)}
              className={`px-2.5 py-1.5 rounded-md border text-[11px] font-mono flex items-center gap-1.5 transition ${
                envDrawerOpen
                  ? 'border-amber-500/60 bg-amber-500/20 text-amber-900 dark:text-amber-300 font-semibold'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-300 hover:bg-amber-500/20'
              }`}
              title="Open Environment & Weather Controls"
              aria-label="Open Environment Controls"
            >
              <CloudSun className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Env &amp; Weather</span>
            </button>
            <button
              onClick={() => {
                const order: QualityTier[] = ['ultra', 'high', 'balanced', 'performance'];
                setQualityTier(order[(order.indexOf(qualityTier) + 1) % order.length]);
              }}
              className="hidden sm:flex px-2 py-1.5 rounded-md ss-btn-ghost text-[10px] font-mono uppercase items-center gap-1"
              title="Cycle WebGL & motion quality tier"
              aria-label="Cycle rendering quality tier"
            >
              <span>FX:</span>
              <span
                className={
                  qualityTier === 'ultra'
                    ? 'text-amber-400 font-semibold'
                    : qualityTier === 'high'
                    ? 'text-emerald-400 font-semibold'
                    : qualityTier === 'balanced'
                    ? 'text-cyan-400 font-semibold'
                    : 'text-slate-400 font-semibold'
                }
              >
                {qualityTier === 'balanced' ? 'BAL' : qualityTier === 'performance' ? 'PERF' : qualityTier.toUpperCase()}
              </span>
            </button>
            <button
              onClick={() => setReducedMotion((m) => !m)}
              className={`px-2 py-1.5 rounded-md border text-[11px] font-mono flex items-center gap-1 transition ${
                reducedMotion
                  ? 'border-cyan-500/50 bg-cyan-500/20 text-cyan-800 dark:text-cyan-300'
                  : 'ss-btn-ghost'
              }`}
              title="Toggle reduced motion"
              aria-label="Toggle reduced motion"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">{reducedMotion ? 'Motion Off' : 'Motion On'}</span>
            </button>
            <button
              onClick={toggleTheme}
              className="p-1.5 rounded-md ss-btn-ghost active:scale-90"
              title="Toggle dark/light theme"
              aria-label="Toggle dark/light theme"
            >
              {dark ? <SunMedium className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-slate-700" />}
            </button>
          </div>
        </header>

        {envDrawerOpen && (
          <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[3px]">
            <div
              ref={drawerRef}
              data-lenis-prevent
              className="drawer-scroll w-full max-w-2xl h-full overflow-y-auto p-4 bg-slate-100/95 dark:bg-[#070d18]/95 border-l border-slate-500/25 shadow-2xl space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="text-xs font-mono uppercase tracking-[0.14em] text-amber-600 dark:text-amber-400 font-semibold">
                  Environment &amp; Weather Drawer
                </div>
                <button
                  onClick={() => setEnvDrawerOpen(false)}
                  className="p-1.5 rounded-md ss-btn-ghost"
                  aria-label="Close Environment Controls"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <EnvironmentPanel
                env={env}
                locations={locations}
                isReplayMode={activeRun?.mode === 'replay'}
                isLiveRunning={isLiveRunning}
                isPaused={livePaused}
                launching={launching}
                onChange={setEnv}
                onApplyRun={applyEnvRun}
                onReset={() => setEnv(DEFAULT_ENV)}
                onPause={handlePause}
                onResume={handleResume}
                onStop={handleStop}
              />
            </div>
          </div>
        )}

        {bannerError && (
          <div className="mx-4 mt-3 px-4 py-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-400 text-xs font-mono">
            {bannerError}
          </div>
        )}

        <main className="flex-1 p-4 md:p-5 overflow-x-hidden">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={presenter ? 'presenter' : page}
              initial={reducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: reducedMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
            >
              {presenter ? (
                <PresenterPage
                  activeRun={activeRun}
                  steps={steps}
                  metrics={metrics}
                  currentStepIdx={currentStepIdx}
                  playing={playing}
                  launching={launching}
                  dark={dark}
                  reducedMotion={reducedMotion}
                  onTogglePlay={() => setPlaying((p) => !p)}
                  onResetStep={() => {
                    setPlaying(false);
                    setCurrentStepIdx(0);
                  }}
                  onScrubStep={(idx) => {
                    setPlaying(false);
                    setCurrentStepIdx(idx);
                  }}
                  onLaunch={(p) => handleLaunch(p, true)}
                  onLaunchPreset={launchPreset}
                  onExitPresenter={() => setPresenter(false)}
                />
              ) : (
                <>
              {page === 'overview' && (
                <OverviewPage
                  activeRun={activeRun}
                  manifest={manifest}
                  steps={steps}
                  metrics={metrics}
                  currentStepIdx={currentStepIdx}
                  dark={dark}
                  reducedMotion={reducedMotion}
                  env={env}
                  locations={locations}
                  isLiveRunning={isLiveRunning}
                  isPaused={livePaused}
                  launching={launching}
                  playing={playing}
                  onTogglePlay={() => setPlaying((p) => !p)}
                  onResetStep={() => {
                    setPlaying(false);
                    setCurrentStepIdx(0);
                  }}
                  onScrubStep={(idx) => {
                    setPlaying(false);
                    setCurrentStepIdx(idx);
                  }}
                  onChangeEnv={setEnv}
                  onApplyEnvRun={applyEnvRun}
                  onQuickWeather={handleQuickWeather}
                  onResetEnv={() => setEnv(DEFAULT_ENV)}
                  onPauseRun={handlePause}
                  onResumeRun={handleResume}
                  onStopRun={handleStop}
                  onNavigate={setPage}
                  onQuickLaunch={quickLaunch}
                  presenter={presenter}
                  onLaunchPreset={launchPreset}
                  enableBloom={tierCfg.enableBloom}
                  enableVignette={tierCfg.enableVignette}
                  enableGrade={tierCfg.enableGrade}
                  dpr={tierCfg.dpr}
                  bloomIntensityDark={tierCfg.bloomIntensityDark}
                  bloomIntensityLight={tierCfg.bloomIntensityLight}
                  envScale={tierCfg.envScale}
                  exposure={tierCfg.exposure}
                  rainCount={tierCfg.rainCount}
                  particleCount={tierCfg.particleCount}
                  qualityLabel={qualityTier}
                  grassCount={tierCfg.grassCount}
                  shadowMapSize={tierCfg.shadowMapSize}
                />
              )}
              {page === 'scene' && (
                <ScenePage
                  step={activeStep}
                  dark={dark}
                  reducedMotion={reducedMotion}
                  runId={activeRunId}
                  env={env}
                  onQuickWeather={handleQuickWeather}
                  enableBloom={tierCfg.enableBloom}
                  enableVignette={tierCfg.enableVignette}
                  enableGrade={tierCfg.enableGrade}
                  dpr={tierCfg.dpr}
                  bloomIntensityDark={tierCfg.bloomIntensityDark}
                  bloomIntensityLight={tierCfg.bloomIntensityLight}
                  envScale={tierCfg.envScale}
                  exposure={tierCfg.exposure}
                  rainCount={tierCfg.rainCount}
                  particleCount={tierCfg.particleCount}
                  qualityLabel={qualityTier}
                  grassCount={tierCfg.grassCount}
                  shadowMapSize={tierCfg.shadowMapSize}
                />
              )}
              {page === 'forecast' && <ForecastPage dark={dark} />}
              {page === 'control' && (
                <ControlPage
                  activeRun={activeRun}
                  manifest={manifest}
                  steps={steps}
                  metrics={metrics}
                  dark={dark}
                />
              )}
              {page === 'simulator' && (
                <SimulatorPage
                  scenarios={scenarios}
                  launching={launching}
                  presenter={presenter}
                  onLaunch={(p) => handleLaunch(p, true)}
                  totalSteps={steps.length}
                  currentStepIdx={currentStepIdx}
                  playing={playing}
                  speed={speed}
                  onTogglePlay={() => setPlaying((p) => !p)}
                  onStepForward={() => setCurrentStepIdx((i) => Math.min(steps.length - 1, i + 1))}
                  onResetPlay={() => {
                    setPlaying(false);
                    setCurrentStepIdx(0);
                  }}
                  onChangeSpeed={setSpeed}
                  onScrub={(idx) => {
                    setPlaying(false);
                    setCurrentStepIdx(idx);
                  }}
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
              {page === 'validation' && <ValidationStudioPage dark={dark} />}
              {page === 'data' && <DataModelsPage />}
              {page === 'system' && <SystemPage health={health} connected={connected} />}
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        <footer className="px-4 md:px-5 py-2 border-t border-slate-500/15 header-glass flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="inline-flex items-center gap-1.5">
              <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-emerald-400 ss-live-dot' : 'bg-rose-400'}`} />
              <span>{connected ? 'API 127.0.0.1:8000' : 'API Offline'}</span>
            </span>
            <span className="hidden sm:inline">·</span>
            <span className="hidden sm:inline">Location: Chennai (13.08°N, 80.27°E)</span>
            <span className="hidden md:inline">·</span>
            <span className="hidden md:inline">FX: {qualityTier.toUpperCase()}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden lg:inline">N = Load − PV · B&gt;0 Dis · G&gt;0 Imp</span>
            <span className="text-amber-600 dark:text-amber-300/90">Simulated Plant · ESP32 HIL Offline</span>
          </div>
        </footer>
      </div>
    </div>
  );
};

export const App: React.FC = () => {
  const [page, setPageState] = useState<NavPage>(() => readHashPage());

  const setPage = useCallback((next: NavPage) => {
    setPageState(next);
    const nextHash = `#${next}`;
    if (window.location.hash !== nextHash) {
      window.history.pushState(null, '', nextHash);
    }
  }, []);

  useEffect(() => {
    const onHashOrPop = () => {
      setPageState(readHashPage());
    };
    window.addEventListener('hashchange', onHashOrPop);
    window.addEventListener('popstate', onHashOrPop);
    return () => {
      window.removeEventListener('hashchange', onHashOrPop);
      window.removeEventListener('popstate', onHashOrPop);
    };
  }, []);

  return (
    <MotionProvider activeRoute={page} setActiveRoute={setPage}>
      <AppShell page={page} setPage={setPage} />
    </MotionProvider>
  );
};
