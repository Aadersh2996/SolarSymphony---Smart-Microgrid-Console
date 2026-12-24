import React from 'react';
import { Sliders, Play, Pause, Square, RotateCcw, Eye } from 'lucide-react';
import type { EnvironmentSettings, LocationPreset } from '../services/types';

export const DEFAULT_ENV: EnvironmentSettings = {
  visualPreview: false,
  timeOfDay: '12:00',
  locationKey: 'bengaluru',
  latitudeDeg: 12.9716,
  longitudeDeg: 77.5946,
  irradianceMode: 'auto',
  irradianceWm2: 780,
  cloudCoveragePct: 20,
  cloudDensity: 0.5,
  windSpeedMs: 3.5,
  windDirectionDeg: 235,
  ambientTempC: 27,
  pvCapacityW: 420,
  initialSocPct: 50,
  baseLoadW: 180,
  rampLimitWPerMin: 100,
  playbackSpeed: 4,
  replayDelayMs: 60,
};

export const WEATHER_PRESETS: { key: string; label: string; patch: Partial<EnvironmentSettings> }[] = [
  { key: 'clear', label: 'Clear Sky', patch: { timeOfDay: '12:30', cloudCoveragePct: 5, cloudDensity: 0.25, windSpeedMs: 2.0, ambientTempC: 29, irradianceMode: 'auto' } },
  { key: 'partly', label: 'Partly Cloudy', patch: { timeOfDay: '13:15', cloudCoveragePct: 45, cloudDensity: 0.55, windSpeedMs: 4.8, ambientTempC: 27, irradianceMode: 'auto' } },
  { key: 'overcast', label: 'Overcast', patch: { timeOfDay: '11:30', cloudCoveragePct: 90, cloudDensity: 0.80, windSpeedMs: 6.5, ambientTempC: 24, irradianceMode: 'auto' } },
  { key: 'stormy', label: 'Stormy', patch: { timeOfDay: '14:00', cloudCoveragePct: 98, cloudDensity: 0.96, windSpeedMs: 14.0, ambientTempC: 21, irradianceMode: 'auto' } },
  { key: 'sunrise', label: 'Sunrise', patch: { timeOfDay: '06:15', cloudCoveragePct: 22, cloudDensity: 0.4, windSpeedMs: 2.4, ambientTempC: 21, irradianceMode: 'auto' } },
  { key: 'sunset', label: 'Sunset', patch: { timeOfDay: '17:50', cloudCoveragePct: 30, cloudDensity: 0.45, windSpeedMs: 3.2, ambientTempC: 25, irradianceMode: 'auto' } },
  { key: 'night', label: 'Night', patch: { timeOfDay: '22:00', cloudCoveragePct: 18, cloudDensity: 0.5, windSpeedMs: 2.8, ambientTempC: 20, irradianceMode: 'auto' } },
];

interface Props {
  env: EnvironmentSettings;
  locations: Record<string, LocationPreset>;
  isReplayMode: boolean;
  isLiveRunning: boolean;
  isPaused: boolean;
  launching: boolean;
  onChange: (next: EnvironmentSettings) => void;
  onApplyRun: () => void;
  onReset: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
}

export const EnvironmentPanel: React.FC<Props> = ({
  env,
  locations,
  isReplayMode,
  isLiveRunning,
  isPaused,
  launching,
  onChange,
  onApplyRun,
  onReset,
  onPause,
  onResume,
  onStop,
}) => {
  const set = <K extends keyof EnvironmentSettings>(k: K, v: EnvironmentSettings[K]) =>
    onChange({ ...env, [k]: v });

  const locEntries = Object.entries(locations).length
    ? Object.entries(locations)
    : [['bengaluru', { label: 'Bengaluru, India', latitude_deg: 12.9716, longitude_deg: 77.5946 }] as [string, LocationPreset]];

  return (
    <div className="panel p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-amber-500" />
          <div>
            <h2 className="text-sm font-semibold">Environment Controls</h2>
            <p className="text-[11px] text-slate-400">
              {isReplayMode
                ? 'Active run is historical NIST replay (read-only). Applying creates a new synthetic scenario run.'
                : 'Drives documented clear-sky, cloud-attenuation, and PV temperature-derating physics on Apply.'}
            </p>
          </div>
        </div>

        <label className="flex items-center gap-2 px-2.5 py-1 rounded-md border border-slate-400/30 bg-slate-500/5 text-[11px] font-mono cursor-pointer">
          <Eye className="w-3.5 h-3.5 text-cyan-400" />
          <input
            type="checkbox"
            checked={env.visualPreview}
            onChange={(e) => set('visualPreview', e.target.checked)}
            className="accent-cyan-500"
          />
          <span>Visual Preview {env.visualPreview ? '(VISUAL ONLY)' : '(OFF)'}</span>
        </label>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {WEATHER_PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => onChange({ ...env, ...p.patch, visualPreview: true })}
            className="px-2.5 py-1 rounded-md border border-slate-400/30 text-[11px] font-mono hover:bg-amber-500/15 hover:border-amber-500/40 transition"
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
        <label className="space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400">Time of Day (HH:MM UTC)</span>
          <input
            type="time"
            value={env.timeOfDay}
            onChange={(e) => set('timeOfDay', e.target.value)}
            className="w-full px-2 py-1.5 rounded-md border border-slate-400/35 bg-white dark:bg-slate-900 font-mono text-xs"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400">Location Preset</span>
          <select
            value={env.locationKey}
            onChange={(e) => {
              const key = e.target.value;
              const match = locations[key];
              onChange({
                ...env,
                locationKey: key,
                latitudeDeg: match ? match.latitude_deg : env.latitudeDeg,
                longitudeDeg: match ? match.longitude_deg : env.longitudeDeg,
              });
            }}
            className="w-full px-2 py-1.5 rounded-md border border-slate-400/35 bg-white dark:bg-slate-900 font-mono text-xs"
          >
            {locEntries.map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400">Latitude (°)</span>
          <input
            type="number"
            min={-90}
            max={90}
            step={0.01}
            value={env.latitudeDeg}
            onChange={(e) => set('latitudeDeg', Number(e.target.value))}
            className="w-full px-2 py-1.5 rounded-md border border-slate-400/35 bg-white dark:bg-slate-900 font-mono text-xs"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400">Longitude (°)</span>
          <input
            type="number"
            min={-180}
            max={180}
            step={0.01}
            value={env.longitudeDeg}
            onChange={(e) => set('longitudeDeg', Number(e.target.value))}
            className="w-full px-2 py-1.5 rounded-md border border-slate-400/35 bg-white dark:bg-slate-900 font-mono text-xs"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400">Irradiance Source</span>
          <select
            value={env.irradianceMode}
            onChange={(e) => set('irradianceMode', e.target.value as 'auto' | 'manual')}
            className="w-full px-2 py-1.5 rounded-md border border-slate-400/35 bg-white dark:bg-slate-900 font-mono text-xs"
          >
            <option value="auto">Auto (Solar + Cloud Model)</option>
            <option value="manual">Manual Override (W/m²)</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400">Irradiance (W/m²)</span>
          <input
            type="number"
            min={0}
            max={1400}
            disabled={env.irradianceMode === 'auto'}
            value={env.irradianceWm2}
            onChange={(e) => set('irradianceWm2', Number(e.target.value))}
            className="w-full px-2 py-1.5 rounded-md border border-slate-400/35 bg-white dark:bg-slate-900 font-mono text-xs disabled:opacity-45"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400">Cloud Coverage ({env.cloudCoveragePct.toFixed(0)}%)</span>
          <input
            type="range"
            min={0}
            max={100}
            value={env.cloudCoveragePct}
            onChange={(e) => set('cloudCoveragePct', Number(e.target.value))}
            className="w-full accent-sky-500 mt-1.5"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400">Cloud Density ({env.cloudDensity.toFixed(2)})</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={env.cloudDensity}
            onChange={(e) => set('cloudDensity', Number(e.target.value))}
            className="w-full accent-slate-500 mt-1.5"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400">Wind Speed ({env.windSpeedMs.toFixed(1)} m/s)</span>
          <input
            type="range"
            min={0}
            max={25}
            step={0.5}
            value={env.windSpeedMs}
            onChange={(e) => set('windSpeedMs', Number(e.target.value))}
            className="w-full accent-cyan-500 mt-1.5"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400">Wind Direction (°)</span>
          <select
            value={env.windDirectionDeg}
            onChange={(e) => set('windDirectionDeg', Number(e.target.value))}
            className="w-full px-2 py-1.5 rounded-md border border-slate-400/35 bg-white dark:bg-slate-900 font-mono text-xs"
          >
            <option value={0}>N (0°)</option>
            <option value={45}>NE (45°)</option>
            <option value={90}>E (90°)</option>
            <option value={135}>SE (135°)</option>
            <option value={180}>S (180°)</option>
            <option value={235}>SW (235°)</option>
            <option value={270}>W (270°)</option>
            <option value={315}>NW (315°)</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400">Ambient Temp (°C)</span>
          <input
            type="number"
            min={-30}
            max={55}
            value={env.ambientTempC}
            onChange={(e) => set('ambientTempC', Number(e.target.value))}
            className="w-full px-2 py-1.5 rounded-md border border-slate-400/35 bg-white dark:bg-slate-900 font-mono text-xs"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400">PV Capacity (W)</span>
          <input
            type="number"
            min={50}
            max={50000}
            step={10}
            value={env.pvCapacityW}
            onChange={(e) => set('pvCapacityW', Number(e.target.value))}
            className="w-full px-2 py-1.5 rounded-md border border-slate-400/35 bg-white dark:bg-slate-900 font-mono text-xs"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400">Initial SOC ({env.initialSocPct}%)</span>
          <input
            type="range"
            min={15}
            max={85}
            value={env.initialSocPct}
            onChange={(e) => set('initialSocPct', Number(e.target.value))}
            className="w-full accent-emerald-500 mt-1.5"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400">Demand Profile Preset</span>
          <select
            value={env.baseLoadW >= 320 ? 'commercial' : env.baseLoadW <= 120 ? 'light' : 'residential'}
            onChange={(e) => {
              const v = e.target.value;
              set('baseLoadW', v === 'commercial' ? 360 : v === 'light' ? 95 : 180);
            }}
            className="w-full px-2 py-1.5 rounded-md border border-slate-400/35 bg-white dark:bg-slate-900 font-mono text-xs"
          >
            <option value="light">Light Residential (~95 W base)</option>
            <option value="residential">Dual-Peak Building (~180 W base)</option>
            <option value="commercial">Commercial Office (~360 W base)</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400">Base Load (W)</span>
          <input
            type="number"
            min={10}
            max={10000}
            step={10}
            value={env.baseLoadW}
            onChange={(e) => set('baseLoadW', Number(e.target.value))}
            className="w-full px-2 py-1.5 rounded-md border border-slate-400/35 bg-white dark:bg-slate-900 font-mono text-xs"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400">Grid Ramp Limit (W/min)</span>
          <input
            type="number"
            min={0}
            max={5000}
            step={5}
            value={env.rampLimitWPerMin}
            onChange={(e) => set('rampLimitWPerMin', Number(e.target.value))}
            className="w-full px-2 py-1.5 rounded-md border border-slate-400/35 bg-white dark:bg-slate-900 font-mono text-xs"
          />
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-mono uppercase text-slate-400">Live Stream Delay (ms/step)</span>
          <select
            value={env.replayDelayMs}
            onChange={(e) => set('replayDelayMs', Number(e.target.value))}
            className="w-full px-2 py-1.5 rounded-md border border-slate-400/35 bg-white dark:bg-slate-900 font-mono text-xs"
          >
            <option value={0}>Fast (0 ms)</option>
            <option value={40}>25 step/s (40 ms)</option>
            <option value={100}>10 step/s (100 ms)</option>
            <option value={250}>4 step/s (250 ms)</option>
            <option value={500}>2 step/s (500 ms)</option>
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-500/15">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={launching}
            onClick={onApplyRun}
            className="px-3.5 py-2 rounded-md bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 transition disabled:opacity-50 flex items-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5" /> {launching ? 'Starting Stream...' : 'Apply & Stream Run'}
          </button>
          <button
            type="button"
            onClick={onReset}
            className="px-3 py-2 rounded-md border border-slate-400/35 text-xs font-medium hover:bg-slate-500/10 flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {isLiveRunning && !isPaused && (
            <button
              type="button"
              onClick={onPause}
              className="px-2.5 py-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/15 text-cyan-400 text-[11px] font-mono flex items-center gap-1"
            >
              <Pause className="w-3 h-3" /> Pause
            </button>
          )}
          {isLiveRunning && isPaused && (
            <button
              type="button"
              onClick={onResume}
              className="px-2.5 py-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/15 text-emerald-400 text-[11px] font-mono flex items-center gap-1"
            >
              <Play className="w-3 h-3" /> Resume
            </button>
          )}
          {isLiveRunning && (
            <button
              type="button"
              onClick={onStop}
              className="px-2.5 py-1.5 rounded-md border border-rose-500/40 bg-rose-500/15 text-rose-400 text-[11px] font-mono flex items-center gap-1"
            >
              <Square className="w-3 h-3" /> Stop
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
