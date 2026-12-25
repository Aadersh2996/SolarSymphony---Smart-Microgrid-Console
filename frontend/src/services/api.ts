import type { HealthResponse, LocationPreset, RunCreatePayload, RunSummary, ScenarioSpec, StepRow } from './types';

const BASE = import.meta.env.VITE_API_BASE_URL || '/api';

async function fetchJSON<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  if (!resp.ok) {
    let msg = `HTTP ${resp.status}`;
    try {
      const err = await resp.json();
      msg = err?.detail?.message || err?.message || msg;
    } catch {
    }
    throw new Error(msg);
  }
  return resp.json() as Promise<T>;
}

export const api = {
  health: () => fetchJSON<HealthResponse>('/health'),
  scenarios: () => fetchJSON<{ scenarios: ScenarioSpec[]; locations?: Record<string, LocationPreset> }>('/scenarios'),
  datasets: () => fetchJSON<{ manifests: any[]; audit_report: any }>('/datasets'),
  models: () => fetchJSON<{ available: boolean; registry: any; gru_training_curves?: any }>('/models'),
  modelPreview: (target: 'pv_w' | 'load_w' | 'net_demand_w', limit = 360) =>
    fetchJSON<{ target: string; model_name: string; split: string; rows: any[] }>(
      `/models/preview/${target}?limit=${limit}`
    ),
  experiments: () => fetchJSON<{ summary: any; daily_rows: any[]; figures: string[] }>('/experiments'),
  validation: () =>
    fetchJSON<{
      available: boolean;
      running: boolean;
      last_error: string | null;
      summary: any;
      daily_rows: any[];
      figures: string[];
    }>('/validation'),
  runValidation: (days = 14, rampLimit = 50, budgetWh = 150) =>
    fetchJSON<{ status: string }>(`/validation/run?days=${days}&ramp_limit=${rampLimit}&budget_wh=${budgetWh}`, {
      method: 'POST',
    }),
  validationFigureUrl: (filename: string) => `${BASE}/validation/figures/${encodeURIComponent(filename)}`,
  runs: (limit = 250) => fetchJSON<{ runs: RunSummary[] }>(`/runs?limit=${limit}`),
  runDetail: (runId: string) => fetchJSON<any>(`/runs/${encodeURIComponent(runId)}`),
  runSeries: (runId: string, limit = 1440) =>
    fetchJSON<{ run_id: string; total_rows: number; rows: StepRow[] }>(
      `/runs/${encodeURIComponent(runId)}/series?limit=${limit}`
    ),
  runMetrics: (runId: string) =>
    fetchJSON<{ run_id: string; metrics: any; events: any }>(
      `/runs/${encodeURIComponent(runId)}/metrics`
    ),
  createRun: (payload: RunCreatePayload) =>
    fetchJSON<{ run_id: string; status: string }>('/runs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  stopRun: (runId: string) =>
    fetchJSON<any>(`/runs/${encodeURIComponent(runId)}/stop`, { method: 'POST' }),
  pauseRun: (runId: string) =>
    fetchJSON<any>(`/runs/${encodeURIComponent(runId)}/pause`, { method: 'POST' }),
  resumeRun: (runId: string) =>
    fetchJSON<any>(`/runs/${encodeURIComponent(runId)}/resume`, { method: 'POST' }),
  figureUrl: (filename: string) => `${BASE}/figures/${encodeURIComponent(filename)}`,
};
