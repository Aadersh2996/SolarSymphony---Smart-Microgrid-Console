import React from 'react';
import type { LucideIcon } from 'lucide-react';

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
  <div className="panel p-4 flex flex-col justify-between transition hover:border-cyan-500/35">
    <div className="flex items-center justify-between gap-2 mb-2">
      <span className="text-[11px] uppercase tracking-wider font-medium text-slate-400">{label}</span>
      <span className={`p-1.5 rounded-md border ${TONES[tone]}`}>
        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
      </span>
    </div>
    <div className="flex items-baseline gap-1.5">
      <span className="text-2xl font-mono font-semibold tabular-nums tracking-tight">{value}</span>
      {unit && <span className="text-xs font-mono text-slate-400">{unit}</span>}
    </div>
    {sub && <div className="text-[11px] text-slate-400 mt-1.5 truncate">{sub}</div>}
  </div>
);

export const ModeBadge: React.FC<{ mode: string; connected: boolean }> = ({ mode, connected }) => {
  if (!connected) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold border border-rose-500/40 bg-rose-500/10 text-rose-400">
        <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
        API DISCONNECTED
      </span>
    );
  }
  const map: Record<string, { label: string; cls: string }> = {
    replay: {
      label: 'HISTORICAL REPLAY · SIMULATED PLANT',
      cls: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-400',
    },
    scenario: {
      label: 'SYNTHETIC SCENARIO · SIMULATED',
      cls: 'border-amber-500/40 bg-amber-500/10 text-amber-400',
    },
    hil: {
      label: 'HIL · SIMULATED PLANT',
      cls: 'border-violet-500/40 bg-violet-500/10 text-violet-400',
    },
    physical: {
      label: 'PHYSICAL TELEMETRY',
      cls: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400',
    },
  };
  const info = map[mode] || map.scenario;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold border ${info.cls}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {info.label}
    </span>
  );
};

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
