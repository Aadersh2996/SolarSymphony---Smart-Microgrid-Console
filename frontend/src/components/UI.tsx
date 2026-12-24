import React from 'react';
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
  icon: LucideIcon;
  tone?: 'amber' | 'cyan' | 'green' | 'sky' | 'rose' | 'slate';
}

const TONES: Record<string, string> = {
  amber: 'text-amber-400 bg-amber-500/10 border-amber-500/25',
  cyan: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/25',
  green: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
  sky: 'text-sky-400 bg-sky-500/10 border-sky-500/25',
  rose: 'text-rose-400 bg-rose-500/10 border-rose-500/25',
  slate: 'text-slate-400 bg-slate-500/10 border-slate-500/25',
};

export const KPICard: React.FC<KPICardProps> = ({ label, value, unit, sub, icon: Icon, tone = 'slate' }) => (
  <div className="panel p-3.5 flex flex-col justify-between hover:-translate-y-0.5 hover:border-cyan-500/40">
    <div className="flex items-center justify-between gap-2 mb-1.5">
      <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">{label}</span>
      <span className={`p-1.5 rounded-md border ${TONES[tone]}`}>
        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
      </span>
    </div>
    <div className="flex items-baseline gap-1">
      <span className="text-xl font-mono font-semibold tabular-nums tracking-tight">
        <AnimatedNumber value={value} />
      </span>
      {unit && <span className="text-[11px] font-mono text-slate-400">{unit}</span>}
    </div>
    {sub && <div className="text-[10px] font-mono text-slate-400 mt-1 truncate">{sub}</div>}
  </div>
);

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
    replay: { label: 'HISTORICAL REPLAY · SIMULATED PLANT', cls: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-400' },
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
  const label = active ? 'LIVE STREAM' : paused ? 'PAUSED' : status === 'completed' ? 'COMPLETED' : wsState === 'reconnecting' ? 'RECONNECTING' : status.toUpperCase();
  return (
    <span className={`hidden md:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-mono font-semibold ${cls}`}>
      <span className={`w-1.5 h-1.5 rounded-full bg-current ${active ? 'animate-pulse' : ''}`} />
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
  <div className="panel p-4 flex flex-col gap-2">
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold truncate">{title}</h2>
        {subtitle && <p className="text-[11px] text-slate-400 truncate">{subtitle}</p>}
      </div>
      <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
        {source && (
          <span className="px-1.5 py-0.5 rounded border border-slate-400/25 bg-slate-500/10 text-[9px] font-mono uppercase text-slate-400">
            {source}
          </span>
        )}
        {runStatus && (
          <span className="px-1.5 py-0.5 rounded border border-cyan-500/25 bg-cyan-500/10 text-[9px] font-mono uppercase text-cyan-400">
            {runStatus}
          </span>
        )}
      </div>
    </div>
    {emptyMessage ? (
      <div style={{ height }} className="flex items-center justify-center rounded-lg border border-dashed border-slate-400/30 bg-slate-500/5 text-xs font-mono text-slate-400 text-center px-4">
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
    <div className="text-sm font-semibold">{title}</div>
    <p className="text-xs text-slate-400 max-w-md">{message}</p>
    {action && <div className="mt-2">{action}</div>}
  </div>
);
