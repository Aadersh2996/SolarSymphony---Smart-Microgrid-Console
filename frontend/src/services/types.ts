export type OperatingMode = 'replay' | 'scenario' | 'hil' | 'physical';
export type ControllerName =
  | 'no_battery'
  | 'reactive_ramp'
  | 'fixed_reserve'
  | 'forecast_aware'
  | 'forecast_smoothing'
  | 'adaptive_reserve'
  | 'scenario_risk';

export type NavPage =
  | 'overview'
  | 'scene'
  | 'forecast'
  | 'control'
  | 'simulator'
  | 'dr'
  | 'faults'
  | 'experiments'
  | 'validation'
  | 'data'
  | 'system';

export interface StepRow {
  step: number;
  time_utc: string;
  pv_w: number;
  pv_used_w: number;
  curtailment_w: number;
  load_w: number;
  critical_load_w: number;
  flexible_load_w: number;
  unserved_load_w: number;
  critical_interrupted_w: number;
  net_demand_w: number;
  battery_wh_before: number;
  battery_wh_after: number;
  soc_after: number;
  requested_b_w: number;
  applied_b_w: number;
  grid_w: number;
  grid_ramp_w: number;
  ramp_exceedance_w: number;
  ramp_feasible_intersection_empty: boolean;
  clipped: boolean;
  energy_balance_error_w: number;
  pv_fc_h1_w: number;
  pv_fc_h1_lo_w: number;
  pv_fc_h1_hi_w: number;
  pv_fc_h5_w: number;
  pv_fc_h15_w: number;
  load_fc_h1_w: number;
  load_fc_h1_lo_w: number;
  load_fc_h1_hi_w: number;
  load_fc_h5_w: number;
  load_fc_h15_w: number;
  irradiance_wm2?: number | null;
  ambient_temp_c?: number | null;
  wind_speed_ms?: number | null;
  wind_direction_deg?: number | null;
  cloud_coverage_pct?: number | null;
  cloud_density?: number | null;
  solar_elevation_deg?: number | null;
  solar_azimuth_deg?: number | null;
  weather_source?: string | null;
  cumulative_pv_wh?: number | null;
  cumulative_load_wh?: number | null;
  cumulative_grid_import_wh?: number | null;
  cumulative_grid_export_wh?: number | null;
  discharge_reserve_wh: number;
  charge_headroom_wh: number;
  reserve_conflict: boolean;
  deficit_detected: boolean;
  deficit_peak_w: number;
  deficit_duration_min: number;
  deficit_energy_wh: number;
  active_tasks: string;
  deferred_tasks: string;
  quality: string;
  degraded_mode: boolean;
  recovery_streak: number;
  fault_flags: string;
  true_event_label: string;
  injected_fault_type: string;
  status: string;
  reason: string;
  rejected_messages: string;
  latency_ms: number;
  controller: string;
  mode: string;
  model_pv_version: string;
  model_load_version: string;
}

export interface RunSummary {
  run_id: string;
  status: string;
  mode: OperatingMode;
  controller: ControllerName;
  agent_mode: 'centralized' | 'coordinated';
  scenario_name: string | null;
  seed: number;
  created_utc: string;
  finished_utc: string | null;
  total_steps: number;
  completed_steps: number;
}

export interface ScenarioSpec {
  name: string;
  label: string;
  mode: string;
  duration_steps: number;
  initial_soc: number;
  seed: number;
  has_faults: boolean;
  has_tasks: boolean;
  grid_import_limit_w: number | null;
  is_synthetic: boolean;
}

export interface LocationPreset {
  label: string;
  latitude_deg: number;
  longitude_deg: number;
}

export interface EnvironmentSettings {
  visualPreview: boolean;
  timeOfDay: string;
  locationKey: string;
  latitudeDeg: number;
  longitudeDeg: number;
  irradianceMode: 'auto' | 'manual';
  irradianceWm2: number;
  cloudCoveragePct: number;
  cloudDensity: number;
  windSpeedMs: number;
  windDirectionDeg: number;
  ambientTempC: number;
  pvCapacityW: number;
  batteryCapacityWh: number;
  initialSocPct: number;
  baseLoadW: number;
  rampLimitWPerMin: number;
  gridMode: 'scenario' | 'limited' | 'disconnected';
  gridImportLimitW: number;
  syncToClock: boolean;
  playbackSpeed: number;
  replayDelayMs: number;
}

export interface RunCreatePayload {
  run_id?: string;
  mode: OperatingMode;
  controller: ControllerName;
  agent_mode: 'centralized' | 'coordinated';
  scenario_name?: string;
  split?: 'validation' | 'locked_test';
  start_offset_steps?: number;
  duration_steps: number;
  initial_soc: number;
  seed: number;
  ramp_limit_w_per_min: number;
  capacity_wh: number;
  grid_mode?: 'scenario' | 'limited' | 'disconnected';
  grid_import_limit_w?: number | null;
  enable_dr: boolean;
  enable_fault_checks: boolean;
  replay_delay_ms?: number;
  error_block_mode?: 'ordered' | 'regime' | 'permuted' | 'iid' | 'zero_error';
  enable_reserve_check?: boolean;
  throughput_budget_wh?: number | null;
  terminal_target_soc?: number | null;
  latitude_deg?: number | null;
  longitude_deg?: number | null;
  start_time_utc?: string | null;
  pv_capacity_w?: number | null;
  cloud_coverage_pct?: number | null;
  cloud_density?: number | null;
  wind_speed_ms?: number | null;
  wind_direction_deg?: number | null;
  ambient_temp_c?: number | null;
  base_load_w?: number | null;
  irradiance_override_wm2?: number | null;
}

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  schema_version: number;
  time_utc: string;
  active_runs: number;
  max_concurrent_runs: number;
  controllers: Record<string, string>;
  cuda: { available: boolean; device?: string; cuda_version?: string };
  esp32: {
    connected: boolean;
    port: string | null;
    baudrate: number;
    timeout_ms: number;
    pyserial_installed: boolean;
    hardware_validation_status: string;
    safety_note: string;
    last_error: string | null;
  };
  runtime: {
    os: string;
    python: string;
    packages: Record<string, string | null>;
  };
}
