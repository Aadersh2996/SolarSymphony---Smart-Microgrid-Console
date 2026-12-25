import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import type { LucideIcon } from 'lucide-react';
import { AnimatedNumber } from './AnimatedNumber';

export type SourceKind =
  | 'configured'
  | 'override'
  | 'observed'
  | 'forecast'
  | 'calculated'
  | 'visual'
  | 'unavailable';

interface KPICardProps {
  label: string;
  value: string;
  unit?: string;
  sub?: string;
  delta?: string | null;
  sparkline?: number[];
  icon: LucideIcon;
  tone?: 'amber' | 'cyan' | 'green' | 'sky' | 'rose' | 'slate';
  liveDot?: boolean;
}

const TONES: Record<string, { icon: string; stroke: string; fill: string; bar: string }> = {
  amber: { icon: 'text-amber-400 bg-amber-500/15 border-amber-500/30', stroke: '#f59e0b', fill: 'rgba(245,158,11,0.16)', bar: 'bg-amber-500' },
  cyan: { icon: 'text-cyan-400 bg-cyan-500/15 border-cyan-500/30', stroke: '#06b6d4', fill: 'rgba(6,182,212,0.15)', bar: 'bg-cyan-500' },
  green: { icon: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30', stroke: '#10b981', fill: 'rgba(16,185,129,0.15)', bar: 'bg-emerald-500' },
  sky: { icon: 'text-sky-400 bg-sky-500/15 border-sky-500/30', stroke: '#0284c7', fill: 'rgba(2,132,199,0.15)', bar: 'bg-sky-500' },
  rose: { icon: 'text-rose-400 bg-rose-500/15 border-rose-500/30', stroke: '#f43f5e', fill: 'rgba(244,63,94,0.15)', bar: 'bg-rose-500' },
  slate: { icon: 'text-slate-400 bg-slate-500/15 border-slate-500/30', stroke: '#64748b', fill: 'rgba(100,116,139,0.14)', bar: 'bg-slate-400' },
};

function Sparkline({ data, stroke, fill }: { data: number[]; stroke: string; fill: string }) {
  if (!data || data.length < 2) return null;
  const w = 120;
  const h = 26;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = Math.max(1e-6, max - min);
  const coords = data.map((v, i) => ({
    x: (i / (data.length - 1)) * w,
    y: h - 3 - ((v - min) / span) * (h - 7),
  }));
  const pts = coords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`);
  const last = coords[coords.length - 1];
  const area = `0,${h} ${pts.join(' ')} ${w},${h}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-6 mt-2 overflow-visible" preserveAspectRatio="none" aria-hidden="true">
      <polygon points={area} fill={fill} />
      <polyline points={pts.join(' ')} fill="none" stroke={stroke} strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last.x} cy={last.y} r="2.2" fill={stroke} />
    </svg>
  );
}

export const KPICard: React.FC<KPICardProps> = ({
  label,
  value,
  unit,
  sub,
  delta,
  sparkline,
  icon: Icon,
  tone = 'slate',
  liveDot = false,
}) => {
  const t = TONES[tone] || TONES.slate;
  return (
    <div className="panel p-4 flex flex-col justify-between hover:-translate-y-0.5 hover:border-cyan-500/40">
      <div className={`absolute top-0 left-0 right-0 h-[2px] ${t.bar} opacity-75`} aria-hidden="true" />
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-[10px] uppercase tracking-[0.13em] font-semibold text-slate-400 flex items-center gap-1.5">
          {liveDot && <span className={`w-1.5 h-1.5 rounded-full ${t.bar} ss-live-dot`} />}
          {label}
        </span>
        <span className={`p-1.5 rounded-lg border shadow-sm ${t.icon}`}>
          <Icon className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-1.5">
        <div className="flex items-baseline gap-1 min-w-0">
          <span className="text-[22px] font-display font-bold tabular-nums tracking-tight leading-none truncate">
            <AnimatedNumber value={value} />
          </span>
          {unit && <span className="text-[10px] font-mono text-slate-400 shrink-0">{unit}</span>}
        </div>
        {delta && (
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-slate-500/10 border border-slate-500/20 text-slate-400 shrink-0 tabular-nums">
            {delta}
          </span>
        )}
      </div>
      {sparkline && sparkline.length >= 2 && <Sparkline data={sparkline} stroke={t.stroke} fill={t.fill} />}
      {sub && <div className="text-[10px] font-mono text-slate-400 mt-1.5 truncate">{sub}</div>}
    </div>
  );
};

export const SectionHeader: React.FC<{
  eyebrow?: string;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
}> = ({ eyebrow, title, subtitle, right }) => {
  const titleRef = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    const el = titleRef.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const tween = gsap.fromTo(
      el,
      { y: 8, opacity: 0.4 },
      { y: 0, opacity: 1, duration: 0.42, ease: 'power3.out', clearProps: 'transform,opacity' }
    );
    return () => {
      tween.kill();
    };
  }, [title]);

  return (
    <div className="panel p-5 flex flex-wrap items-center justify-between gap-3">
      <div className="absolute top-0 left-0 bottom-0 w-[3px] bg-gradient-to-b from-amber-500 via-cyan-400 to-emerald-400 opacity-85" aria-hidden="true" />
      <div className="min-w-0 pl-2">
        {eyebrow && (
          <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-amber-400 mb-1 flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            {eyebrow}
          </div>
        )}
        <h1 ref={titleRef} className="text-xl font-display font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="text-xs text-slate-400 mt-0.5 max-w-3xl">{subtitle}</p>}
      </div>
      {right && <div className="flex items-center gap-2 flex-wrap">{right}</div>}
    </div>
  );
};

export const SourceChip: React.FC<{ kind: SourceKind }> = ({ kind }) => {
  const styles: Record<SourceKind, { label: string; cls: string }> = {
    configured: { label: 'CONFIGURED', cls: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30' },
    override: { label: 'OVERRIDE', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35' },
    observed: { label: 'OBSERVED', cls: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/35' },
    forecast: { label: 'FORECAST', cls: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/35' },
    calculated: { label: 'CALCULATED', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35' },
    visual: { label: 'VISUAL ONLY', cls: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/35' },
    unavailable: { label: 'UNAVAILABLE', cls: 'bg-slate-500/10 text-slate-400 border-slate-500/20' },
  };
  const s = styles[kind];
  return (
    <span className={`inline-block px-1.5 py-0.5 rounded border text-[9px] font-mono font-semibold tracking-wider ${s.cls}`}>
      {s.label}
    </span>
  );
};

export const ModeBadge: React.FC<{ mode: string; connected: boolean }> = ({ mode, connected }) => {
  if (!connected) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono font-semibold border border-rose-500/40 bg-rose-500/10 text-rose-400">
        <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
        API DISCONNECTED
      </span>
    );
  }
  const map: Record<string, { label: string; cls: string }> = {
    replay: { label: 'HISTORICAL REPLAY · SIMULATED', cls: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-400' },
    scenario: { label: 'SYNTHETIC SCENARIO · SIMULATED', cls: 'border-amber-500/40 bg-amber-500/10 text-amber-400' },
    hil: { label: 'HIL · SIMULATED PLANT', cls: 'border-violet-500/40 bg-violet-500/10 text-violet-400' },
    physical: { label: 'PHYSICAL TELEMETRY', cls: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400' },
  };
  const info = map[mode] || map.scenario;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono font-semibold border ${info.cls}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {info.label}
    </span>
  );
};

export const StreamPill: React.FC<{ status: string; wsState: string }> = ({ status, wsState }) => {
  const active = wsState === 'open' && status === 'running';
  const paused = status === 'paused';
  const cls = active
    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
    : paused
    ? 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300'
    : 'border-slate-500/30 bg-slate-500/10 text-slate-600 dark:text-slate-300';
  const label = active
    ? 'LIVE STREAM'
    : paused
    ? 'PAUSED'
    : status === 'completed'
    ? 'COMPLETED'
    : wsState === 'reconnecting'
    ? 'RECONNECTING'
    : status.toUpperCase();
  return (
    <span className={`hidden md:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-mono font-semibold ${cls}`}>
      <span className={`w-1.5 h-1.5 rounded-full bg-current ${active ? 'ss-live-dot' : ''}`} />
      {label}
    </span>
  );
};

export const ChartFrame: React.FC<{
  title: string;
  subtitle?: string;
  source?: string;
  runStatus?: string;
  emptyMessage?: string;
  height?: number;
  children?: React.ReactNode;
}> = ({ title, subtitle, source, runStatus, emptyMessage, height = 220, children }) => (
  <div className="panel p-4 flex flex-col gap-3">
    <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-500/15">
      <div className="min-w-0">
        <h2 className="text-[13.5px] font-display font-semibold tracking-tight truncate">{title}</h2>
        {subtitle && <p className="text-[11px] text-slate-400 truncate mt-0.5">{subtitle}</p>}
      </div>
      <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
        {source && (
          <span className="px-2 py-0.5 rounded-full border border-slate-400/25 bg-slate-500/10 text-[9px] font-mono uppercase tracking-wider text-slate-400">
            {source}
          </span>
        )}
        {runStatus && (
          <span className="px-2 py-0.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 text-[9px] font-mono uppercase tracking-wider text-cyan-400 font-semibold">
            {runStatus}
          </span>
        )}
      </div>
    </div>
    {emptyMessage ? (
      <div
        style={{ height }}
        className="flex items-center justify-center rounded-xl border border-dashed border-slate-400/30 bg-slate-500/5 text-xs font-mono text-slate-400 text-center px-4"
      >
        {emptyMessage}
      </div>
    ) : (
      <div style={{ height }} className="w-full">{children}</div>
    )}
  </div>
);

export const EmptyState: React.FC<{ title: string; message: string; action?: React.ReactNode }> = ({
  title,
  message,
  action,
}) => (
  <div className="panel p-8 text-center flex flex-col items-center justify-center gap-2">
    <div className="text-sm font-display font-semibold">{title}</div>
    <p className="text-xs text-slate-400 max-w-md">{message}</p>
    {action && <div className="mt-2">{action}</div>}
  </div>
);
