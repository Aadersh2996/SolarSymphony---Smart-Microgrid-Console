import React from 'react';
import { Cpu, Usb, ShieldCheck, AlertTriangle } from 'lucide-react';
import type { HealthResponse } from '../services/types';

interface Props {
  health: HealthResponse | null;
  connected: boolean;
}

export const SystemPage: React.FC<Props> = ({ health, connected }) => (
  <div className="space-y-5">
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className="panel p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Cpu className="w-4 h-4 text-cyan-400" />
          <h2 className="text-sm font-semibold">Local Backend &amp; Compute Runtime</h2>
        </div>
        <div className="space-y-2 text-xs font-mono">
          <div className="flex justify-between border-b border-slate-500/15 pb-1.5">
            <span className="text-slate-400">API Status</span>
            <span className={connected ? 'text-emerald-400' : 'text-rose-400'}>
              {connected ? 'ONLINE (127.0.0.1:8000)' : 'DISCONNECTED'}
            </span>
          </div>
          <div className="flex justify-between border-b border-slate-500/15 pb-1.5">
            <span className="text-slate-400">Schema / Version</span>
            <span>v{health?.version ?? '—'} (schema {health?.schema_version ?? '—'})</span>
          </div>
          <div className="flex justify-between border-b border-slate-500/15 pb-1.5">
            <span className="text-slate-400">Active Runs / Max</span>
            <span>{health?.active_runs ?? 0} / {health?.max_concurrent_runs ?? 2}</span>
          </div>
          <div className="flex justify-between border-b border-slate-500/15 pb-1.5">
            <span className="text-slate-400">Python Runtime</span>
            <span>{health?.runtime?.python ?? '—'}</span>
          </div>
          <div className="flex justify-between pb-1">
            <span className="text-slate-400">GPU / CUDA</span>
            <span className={health?.cuda?.available ? 'text-emerald-400' : 'text-amber-400'}>
              {health?.cuda?.available ? `${health.cuda.device} (CUDA ${health.cuda.cuda_version})` : 'CPU fallback'}
            </span>
          </div>
        </div>
      </div>

      <div className="panel p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Usb className="w-4 h-4 text-amber-400" />
          <h2 className="text-sm font-semibold">Optional ESP32 / HIL Serial Adapter</h2>
        </div>
        <div className="panel-elevated p-3 border border-amber-500/30 flex items-start gap-2 text-xs">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold text-amber-400">DISCONNECTED — NOT PHYSICALLY VALIDATED</div>
            <p className="text-[11px] text-slate-400 mt-1">
              {health?.esp32?.safety_note ||
                'Hardware control remains offline/disabled by default. Low-voltage isolated demonstrator only; no utility mains connection.'}
            </p>
          </div>
        </div>
        <div className="space-y-2 text-xs font-mono">
          <div className="flex justify-between border-b border-slate-500/15 pb-1.5">
            <span className="text-slate-400">Serial Port</span>
            <span>{health?.esp32?.port || 'None configured'}</span>
          </div>
          <div className="flex justify-between border-b border-slate-500/15 pb-1.5">
            <span className="text-slate-400">Baud / Timeout</span>
            <span>{health?.esp32?.baudrate ?? 115200} / {health?.esp32?.timeout_ms ?? 500} ms</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">pyserial Installed</span>
            <span>{health?.esp32?.pyserial_installed ? 'Yes' : 'No (optional)'}</span>
          </div>
        </div>
      </div>
    </div>

    <div className="panel p-5 space-y-2">
      <div className="flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 text-emerald-400" />
        <h2 className="text-sm font-semibold">Newline-Delimited JSON HIL Protocol Contract</h2>
      </div>
      <pre className="panel-elevated p-3 text-[11px] font-mono overflow-x-auto text-cyan-800 dark:text-cyan-300">
{`// Host -> ESP32 (one line)
{"v":1,"run_id":"hil_01","step":42,"pv_w":100.0,"load_w":300.0,"battery_wh":250.0,"previous_grid_w":150.0,"ramp_limit_w":100.0}

// ESP32 -> Host (one line)
{"v":1,"run_id":"hil_01","step":42,"battery_w":50.000,"reason":"ramp_limit","status":"ok"}`}
      </pre>
    </div>
  </div>
);
