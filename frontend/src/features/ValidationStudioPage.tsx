import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
  ScatterChart,
  Scatter,
  ZAxis,
} from 'recharts';
import {
  FlaskConical,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Activity,
  Gauge,
  Cpu,
  ExternalLink,
  RefreshCw,
  X,
  GitBranch,
} from 'lucide-react';
import { api } from '../services/api';
import { getChartPalette } from '../services/chartTheme';
import { ChartFrame, EmptyState, KPICard, SectionHeader } from '../components/UI';

interface Props {
  dark: boolean;
}

type SweepTab = 'capacity' | 'ramp' | 'soc' | 'degradation';

const CTRL_HEX: Record<string, string> = {
  no_battery: '#64748b',
  reactive_ramp: '#0284c7',
  fixed_reserve: '#7c3aed',
  forecast_aware: '#ea580c',
  forecast_smoothing: '#d97706',
  adaptive_reserve: '#0d9488',
  scenario_risk_ordered: '#10b981',
  scenario_risk_regime: '#0891b2',
  scenario_risk_permuted: '#f43f5e',
  scenario_risk_zero_error: '#6366f1',
};

const STATUS_BADGE: Record<string, string> = {
  PASS: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-500 dark:text-emerald-300',
  REVISE: 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300',
  INCONCLUSIVE: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300',
  FAIL: 'border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-300',
};

export const ValidationStudioPage: React.FC<Props> = ({ dark }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [triggering, setTriggering] = useState(false);
  const [mechIdx, setMechIdx] = useState(0);
  const [sweepTab, setSweepTab] = useState<SweepTab>('capacity');
  const [lightbox, setLightbox] = useState<string | null>(null);
  const cp = getChartPalette(dark);

  const load = useCallback(async () => {
    try {
      const resp = await api.validation();
      setData(resp);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!data?.running) return;
    const t = window.setInterval(load, 2500);
    return () => window.clearInterval(t);
  }, [data?.running, load]);

  const handleRerun = async () => {
    setTriggering(true);
    try {
      await api.runValidation(14, 50, 150);
      await load();
    } catch {
      // handled via last_error / UI status
    } finally {
      setTriggering(false);
    }
  };

  const summary = data?.summary;
  const proto = summary?.protocol;
  const ctrlMap: Record<string, any> = summary?.summary_by_controller || {};
  const srSum = ctrlMap.scenario_risk_ordered;
  const totalPhysViol = Object.values(ctrlMap).reduce(
    (acc: number, v: any) => acc + Number(v.total_physical_violations ?? 0),
    0
  );
  const mechanisms: any[] = summary?.mechanism_traces || [];
  const activeMech = mechanisms[Math.min(mechIdx, Math.max(0, mechanisms.length - 1))] || null;

  const mechChartData = useMemo(() => {
    if (!activeMech) return [];
    return (activeMech.candidate_actions_w || []).map((a: number, idx: number) => ({
      action: a,
      score: activeMech.candidate_scores?.[idx] ?? 0,
      cvar: activeMech.candidate_cvar_w?.[idx] ?? 0,
      throughput: activeMech.candidate_throughput_wh?.[idx] ?? 0,
      terminal: activeMech.candidate_terminal_wh?.[idx] ?? 0,
      admissible: activeMech.admissible?.[idx] ?? true,
    }));
  }, [activeMech]);

  const tradeoffSeries = useMemo(() => {
    const byCtrl: Record<string, any[]> = {};
    for (const row of summary?.budget_tradeoff_curve || []) {
      byCtrl[row.controller] = byCtrl[row.controller] || [];
      byCtrl[row.controller].push({
        x: row.mean_throughput_wh,
        y: row.mean_cum_ramp_exc_w,
        budget: row.budget_wh,
        worstRamp: row.mean_worst_ramp_w,
      });
    }
    return Object.entries(byCtrl).map(([ctrl, pts]) => ({
      ctrl,
      pts: pts.sort((a, b) => a.x - b.x),
    }));
  }, [summary?.budget_tradeoff_curve]);

  const ciBars = useMemo(() => {
    const cis = summary?.day_block_bootstrap_cis || {};
    return Object.entries(cis).map(([k, v]: [string, any]) => ({
      pair: k.replace('_vs_scenario_risk_ordered', '').replace(/_/g, ' '),
      delta: v.mean_delta_b_minus_a,
      lo: v.ci95_low,
      hi: v.ci95_high,
      improved: v.b_improved_days,
      tied: v.b_tied_days,
      worsened: v.b_worsened_days,
    }));
  }, [summary?.day_block_bootstrap_cis]);

  const sweepChartData = useMemo(() => {
    const rob = summary?.robustness || {};
    const rows =
      sweepTab === 'capacity'
        ? rob.capacity_sweep || []
        : sweepTab === 'ramp'
        ? rob.ramp_limit_sweep || []
        : sweepTab === 'soc'
        ? rob.initial_soc_sweep || []
        : rob.forecast_degradation_sweep || [];
    const keyField =
      sweepTab === 'capacity'
        ? 'capacity_wh'
        : sweepTab === 'ramp'
        ? 'ramp_limit_w_per_min'
        : sweepTab === 'soc'
        ? 'initial_soc'
        : 'degradation';
    const grouped: Record<string, any> = {};
    for (const r of rows) {
      const k = String(r[keyField]);
      if (!grouped[k]) grouped[k] = { x: k };
      grouped[k][r.controller] = r.cum_ramp_exc_w;
    }
    return Object.values(grouped);
  }, [summary?.robustness, sweepTab]);

  if (loading) {
    return (
      <div className="panel p-8 text-center font-mono text-xs text-slate-400">
        Loading conference validation suite…
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="space-y-4">
        <SectionHeader
          eyebrow="Conference Validation Lab · Real Data"
          title="Scenario-Risk Validation & Matched-Budget Studio"
          subtitle="Run the full Milestone 1–4 validation pipeline against NIST NZERTF Y2 locked_test data."
          right={
            <button
              onClick={handleRerun}
              disabled={triggering || data?.running}
              className="px-4 py-2 rounded-lg ss-btn-primary text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${data?.running ? 'animate-spin' : ''}`} />
              {data?.running ? 'Validation Running…' : 'Run 14-Day Validation'}
            </button>
          }
        />
        <EmptyState
          title={data?.running ? 'Validation suite is running right now…' : 'No validation results generated yet'}
          message={
            data?.last_error ||
            'Execute `python -m microgrid.cli validate` or click Run 14-Day Validation above to compute real matched-budget comparisons, bootstrap CIs, mechanism traces, and 7 figures.'
          }
        />
      </div>
    );
  }

  const m1 = summary.milestone1_audit;

  return (
    <div className="space-y-4">
      <SectionHeader
        eyebrow="Conference Validation Lab · Milestones 1–4 · Zero Mock Data"
        title="Scenario-Risk CVaR Control & Matched-Budget Studio"
        subtitle={`NIST NZERTF Y2 locked_test (${proto?.eval_days} days) · Ramp limit ${proto?.primary_ramp_limit_w_per_min} W/min · Shared throughput budget ${proto?.matched_throughput_budget_wh_per_day} Wh/day · Terminal target ${proto?.terminal_target_wh} Wh`}
        right={
          <button
            onClick={handleRerun}
            disabled={triggering || data?.running}
            className="px-3.5 py-2 rounded-lg ss-btn-primary text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${data?.running ? 'animate-spin' : ''}`} />
            {data?.running ? 'Re-running…' : 'Re-run Suite'}
          </button>
        }
      />

      {/* Protocol KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
        <KPICard label="Locked Days" value={String(proto?.eval_days ?? 0)} unit="days" sub={`Elapsed ${summary.elapsed_seconds}s`} icon={FlaskConical} tone="cyan" />
        <KPICard label="Ramp Limit" value={String(proto?.primary_ramp_limit_w_per_min ?? 50)} unit="W/min" sub="Shared assumption" icon={Gauge} tone="amber" />
        <KPICard label="Budget Cap" value={String(proto?.matched_throughput_budget_wh_per_day ?? 150)} unit="Wh/d" sub="Hard cap enforced" icon={Activity} tone="sky" />
        <KPICard label="Phys. Violations" value={String(totalPhysViol)} sub="Across all policies" icon={ShieldCheck} tone={totalPhysViol === 0 ? 'green' : 'rose'} />
        <KPICard label="Shifts vs Reactive" value={String(srSum?.total_changed_vs_reactive ?? 0)} unit="steps" sub="scenario_risk ordered" icon={GitBranch} tone="cyan" />
        <KPICard label="P95 Solve Time" value={srSum?.p95_latency_ms?.toFixed(2) ?? '—'} unit="ms" sub={`Med ${srSum?.median_latency_ms?.toFixed(2) ?? '—'} ms`} icon={Cpu} tone="green" />
      </div>

      {/* Honest Automated Go / Revise Decision Matrix */}
      <div className="panel p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-display font-semibold">Go / Revise Scientific Decision Scorecard</h2>
          </div>
          <span className="text-[10px] font-mono text-slate-400">
            Git {summary.git_revision} · Evaluated strictly from locked_test outputs
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {(summary.decision_matrix || []).map((row: any) => (
            <div key={row.criterion} className="panel-elevated p-3 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">{row.criterion}</span>
                <span className={`px-2 py-0.5 rounded-full border text-[9.5px] font-mono font-bold shrink-0 ${STATUS_BADGE[row.status] || STATUS_BADGE.INCONCLUSIVE}`}>
                  {row.status}
                </span>
              </div>
              <div className="text-[10.5px] font-mono text-slate-400">{row.evidence}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Interactive Mechanism Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8">
          <ChartFrame
            title="Mechanism Inspector — Candidate First-Action Risk & Score Curve"
            subtitle={
              activeMech
                ? `Day ${activeMech.day_idx} (${activeMech.date}) · Step ${activeMech.step} · SOC ${(activeMech.soc * 100).toFixed(1)}% · N = ${activeMech.net_demand_now_w} W · Prev G = ${activeMech.previous_grid_w} W`
                : 'No decision-change steps recorded'
            }
            source="scenario_risk_ordered"
            runStatus={activeMech ? `${activeMech.candidate_count} CANDIDATES` : 'EMPTY'}
            emptyMessage={!activeMech ? 'No step differed from reactive_ramp in this run.' : undefined}
            height={328}
          >
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={mechChartData} margin={{ top: 26, right: 20, left: 8, bottom: 32 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
                <XAxis
                  dataKey="action"
                  type="number"
                  domain={['dataMin', 'dataMax']}
                  tick={{ fontSize: 10, fill: cp.axis }}
                  stroke={cp.axis}
                  label={{ value: 'Candidate B₀ (W, +Discharge / −Charge)', position: 'insideBottom', offset: -20, fontSize: 10, fill: cp.label }}
                />
                <YAxis yAxisId="left" tick={{ fontSize: 10, fill: cp.battery }} stroke={cp.battery} width={52} label={{ value: 'Composite Score', angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.battery }} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10, fill: cp.danger }} stroke={cp.danger} width={56} label={{ value: 'CVaR₉₀ (W)', angle: 90, position: 'insideRight', fontSize: 10, fill: cp.danger }} />
                <Tooltip contentStyle={cp.tooltipStyle} />
                <Legend verticalAlign="top" align="right" height={24} wrapperStyle={{ ...cp.legendStyle, paddingBottom: 6 }} />
                {activeMech && (
                  <>
                    <ReferenceLine
                      yAxisId="left"
                      x={activeMech.chosen_action_w}
                      stroke={cp.battery}
                      strokeWidth={2}
                      label={{
                        value: `Chosen ${activeMech.chosen_action_w.toFixed(1)}W`,
                        position: activeMech.chosen_action_w >= activeMech.reactive_action_w ? 'insideTopRight' : 'insideTopLeft',
                        dy: 4,
                        fill: cp.battery,
                        fontSize: 9.5,
                        fontWeight: 700,
                      }}
                    />
                    <ReferenceLine
                      yAxisId="left"
                      x={activeMech.reactive_action_w}
                      stroke={cp.load}
                      strokeDasharray="4 3"
                      strokeWidth={1.6}
                      label={{
                        value: `Reactive ${activeMech.reactive_action_w.toFixed(1)}W`,
                        position: activeMech.reactive_action_w > activeMech.chosen_action_w ? 'insideTopRight' : 'insideTopLeft',
                        dy: 18,
                        fill: cp.load,
                        fontSize: 9.5,
                        fontWeight: 600,
                      }}
                    />
                  </>
                )}
                <Line yAxisId="left" type="monotone" dataKey="score" name="Composite Score" stroke={cp.battery} strokeWidth={2.2} dot={{ r: 3.5 }} isAnimationActive={false} />
                <Line yAxisId="right" type="monotone" dataKey="cvar" name="CVaR₉₀ Tail Loss (W)" stroke={cp.danger} strokeDasharray="5 3" strokeWidth={1.8} dot={{ r: 3 }} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </ChartFrame>
        </div>

        <div className="xl:col-span-4 panel p-4 flex flex-col gap-3">
          <div>
            <h2 className="text-sm font-display font-semibold">Decision-Change Trace Selector</h2>
            <p className="text-[11px] text-slate-400">Inspect real solver internals where CVaR rollouts shifted dispatch from reactive.</p>
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
            {mechanisms.map((m, idx) => (
              <button
                key={`${m.day_idx}-${m.step}`}
                onClick={() => setMechIdx(idx)}
                className={`px-2 py-1 rounded-md text-[10px] font-mono border transition ${
                  mechIdx === idx
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-500 dark:text-emerald-300 font-bold'
                    : 'ss-btn-ghost'
                }`}
              >
                D{m.day_idx}:#{m.step}
              </button>
            ))}
          </div>
          {activeMech && (
            <div className="panel-elevated p-3 space-y-1.5 font-mono text-[11px]">
              <div className="flex justify-between"><span className="text-slate-400">Chosen B₀</span><span className="text-emerald-400 font-semibold">{activeMech.chosen_action_w} W</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Reactive B₀</span><span className="text-sky-400">{activeMech.reactive_action_w} W</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Smoothing Ref</span><span className="text-amber-400">{activeMech.smoothing_action_w} W</span></div>
              <div className="flex justify-between"><span className="text-slate-400">CVaR₉₀ Loss</span><span>{activeMech.chosen_cvar_w} W</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Pred. Throughput</span><span>{activeMech.chosen_est_throughput_wh} Wh</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Pred. Terminal E</span><span>{activeMech.chosen_pred_terminal_wh} Wh</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Budget Remaining</span><span>{activeMech.budget_remaining_wh ?? '∞'} Wh</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Scenarios / Solve</span><span>{activeMech.scenario_count} · {activeMech.solve_ms} ms</span></div>
            </div>
          )}
        </div>
      </div>

      {/* Pareto Trade-off + Bootstrap CIs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartFrame
          title="Matched-Budget Trade-Off Frontier"
          subtitle="Mean realized throughput (Wh/d) vs mean cum. ramp exceedance (W/d) across 50, 100, 200 Wh & unlimited"
          source="7-Day Locked Sweep"
          runStatus="PARETO"
          height={295}
        >
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 22, right: 16, left: 6, bottom: 26 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
              <XAxis type="number" dataKey="x" name="Throughput" unit=" Wh" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} label={{ value: 'Realized Throughput (Wh/day)', position: 'insideBottom', offset: -14, fontSize: 10, fill: cp.label }} />
              <YAxis type="number" dataKey="y" name="Ramp Exc" unit=" W" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={54} label={{ value: 'Ramp Exc (W/d)', angle: -90, position: 'insideLeft', fontSize: 10, fill: cp.label }} />
              <ZAxis range={[55, 55]} />
              <Tooltip contentStyle={cp.tooltipStyle} />
              <Legend verticalAlign="top" height={28} wrapperStyle={cp.legendStyle} />
              {tradeoffSeries.map(({ ctrl, pts }) => (
                <Scatter
                  key={ctrl}
                  name={ctrl}
                  data={pts}
                  line={{ stroke: CTRL_HEX[ctrl] || '#64748b', strokeWidth: 2 }}
                  fill={CTRL_HEX[ctrl] || '#64748b'}
                  isAnimationActive={false}
                />
              ))}
            </ScatterChart>
          </ResponsiveContainer>
        </ChartFrame>

        <ChartFrame
          title="Paired Day-Block Bootstrap Deltas (B − A)"
          subtitle="B = scenario_risk_ordered · Negative Δ = lower ramp exceedance · 2,000 day-block resamples"
          source="14-Day Paired"
          runStatus="95% CI"
          height={295}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={ciBars} layout="vertical" margin={{ top: 10, right: 20, left: 10, bottom: 26 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
              <XAxis type="number" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} label={{ value: 'Mean Δ Exceedance (W/day; negative = B better)', position: 'insideBottom', offset: -14, fontSize: 10, fill: cp.label }} />
              <YAxis type="category" dataKey="pair" tick={{ fontSize: 9.5, fill: cp.axis }} stroke={cp.axis} width={118} />
              <ReferenceLine x={0} stroke={cp.label} strokeWidth={1.2} />
              <Tooltip
                contentStyle={cp.tooltipStyle}
                formatter={(val: any, _n: any, props: any) => [
                  `${Number(val).toFixed(2)} W  [95% CI: ${props.payload.lo}, ${props.payload.hi}]`,
                  'Mean Δ',
                ]}
              />
              <Bar dataKey="delta" name="Mean Δ (W/d)" fill={cp.battery} radius={[0, 4, 4, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>
      </div>

      {/* 9-Controller Leaderboard Table */}
      <div className="panel p-4 overflow-x-auto">
        <h2 className="text-sm font-display font-semibold mb-3">Locked-Test Paired Leaderboard (Identical Traces &amp; Shared Budget)</h2>
        <table className="w-full text-[11px] font-mono">
          <thead>
            <tr className="border-b border-slate-500/25 text-slate-400 text-left">
              <th className="py-2 pr-3">Controller</th>
              <th className="py-2 pr-3">Cum. Exc ± SD (W)</th>
              <th className="py-2 pr-3">Worst Ramp (W)</th>
              <th className="py-2 pr-3">Viol/d</th>
              <th className="py-2 pr-3">Throughput (Wh)</th>
              <th className="py-2 pr-3">Term |ΔE| (Wh)</th>
              <th className="py-2 pr-3">Shifts vs Rx</th>
              <th className="py-2 pr-3">Budget Hits</th>
              <th className="py-2 pr-3">P95 ms</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(ctrlMap).map(([ctrl, v]: [string, any]) => (
              <tr key={ctrl} className="border-b border-slate-500/15 hover:bg-slate-500/5">
                <td className="py-2 pr-3 font-semibold flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ background: CTRL_HEX[ctrl] || '#94a3b8' }} />
                  {ctrl}
                </td>
                <td className="py-2 pr-3 tabular-nums">{v.mean_cum_ramp_exc_w} ± {v.std_cum_ramp_exc_w}</td>
                <td className="py-2 pr-3 tabular-nums">{v.mean_worst_ramp_w}</td>
                <td className="py-2 pr-3 tabular-nums">{v.mean_violation_steps}</td>
                <td className="py-2 pr-3 tabular-nums">{v.mean_throughput_wh}</td>
                <td className="py-2 pr-3 tabular-nums">{v.mean_terminal_abs_err_wh}</td>
                <td className="py-2 pr-3 tabular-nums">{v.total_changed_vs_reactive}</td>
                <td className="py-2 pr-3 tabular-nums">{v.total_budget_exhausted_steps}</td>
                <td className="py-2 pr-3 tabular-nums">{v.p95_latency_ms}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Multi-Seed Ablation + Robustness Explorer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 panel p-4 overflow-x-auto">
          <h2 className="text-sm font-display font-semibold mb-2">Multi-Seed Temporal Ablation (7 Days)</h2>
          <table className="w-full text-[11px] font-mono">
            <thead>
              <tr className="border-b border-slate-500/25 text-slate-400 text-left">
                <th className="py-1.5 pr-2">Mode</th>
                <th className="py-1.5 pr-2">Seed</th>
                <th className="py-1.5 pr-2">Mean Exc (W)</th>
                <th className="py-1.5">Mean TP (Wh)</th>
              </tr>
            </thead>
            <tbody>
              {(summary.multi_seed_ablations || []).map((r: any, i: number) => (
                <tr key={i} className="border-b border-slate-500/15 hover:bg-slate-500/5">
                  <td className="py-1.5 pr-2 font-semibold">{r.mode}</td>
                  <td className="py-1.5 pr-2 tabular-nums">{r.seed}</td>
                  <td className="py-1.5 pr-2 tabular-nums">{r.mean_cum_ramp_exc_w}</td>
                  <td className="py-1.5 tabular-nums">{r.mean_throughput_wh}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-7">
          <ChartFrame
            title="Robustness Sweep Explorer"
            subtitle={sweepTab === 'capacity' ? 'Synthetic cloud_ramp · fixed ±400 W inverter' : 'Locked historical NIST NZERTF Y2 replay'}
            source={sweepTab === 'capacity' ? 'SYNTHETIC' : 'LOCKED TEST'}
            runStatus={sweepTab.toUpperCase()}
            height={230}
          >
            <div className="flex flex-wrap gap-1 mb-2">
              {([
                ['capacity', 'Capacity (Wh)'],
                ['ramp', 'Ramp Limit'],
                ['soc', 'Initial SOC'],
                ['degradation', 'Fc Degradation'],
              ] as [SweepTab, string][]).map(([id, lbl]) => (
                <button
                  key={id}
                  onClick={() => setSweepTab(id)}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono border transition ${
                    sweepTab === id ? 'bg-amber-500/20 border-amber-500/50 text-amber-500 dark:text-amber-300 font-semibold' : 'ss-btn-ghost'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <ResponsiveContainer width="100%" height="84%">
              <BarChart data={sweepChartData} margin={{ top: 4, right: 8, left: 4, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={cp.grid} />
                <XAxis dataKey="x" tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} />
                <YAxis tick={{ fontSize: 10, fill: cp.axis }} stroke={cp.axis} width={52} />
                <Tooltip contentStyle={cp.tooltipStyle} />
                <Legend wrapperStyle={cp.legendStyle} />
                <Bar dataKey="reactive_ramp" name="reactive_ramp" fill={CTRL_HEX.reactive_ramp} radius={[3, 3, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="forecast_smoothing" name="forecast_smoothing" fill={CTRL_HEX.forecast_smoothing} radius={[3, 3, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="scenario_risk_ordered" name="scenario_risk_ordered" fill={CTRL_HEX.scenario_risk_ordered} radius={[3, 3, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="scenario_risk_regime" name="scenario_risk_regime" fill={CTRL_HEX.scenario_risk_regime} radius={[3, 3, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </ChartFrame>
        </div>
      </div>

      {/* Milestone 1 Audit & Caveats */}
      {m1 && (
        <div className="panel p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-sm font-display font-semibold">Milestone 1 — Chronological Audit, Hashes &amp; Physics Check</h2>
            <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Hand-check ΔE = {m1.hand_check?.actual_delta_e_wh} Wh (G = {m1.hand_check?.grid_w} W)
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] font-mono">
            <div className="panel-elevated p-3 space-y-1">
              <div className="text-[10px] uppercase text-slate-400">Artifacts &amp; SHA-256</div>
              <div className="truncate">Dataset: {m1.dataset_sha256}</div>
              <div className="truncate">Registry: {m1.registry_sha256}</div>
              <div className="truncate">Error Blocks: {m1.error_blocks_sha256} ({m1.error_blocks_shape?.join('×')})</div>
              <div>Scale Factor: {m1.scale_factor ?? 'documented in manifest'}</div>
            </div>
            <div className="panel-elevated p-3 space-y-1">
              <div className="text-[10px] uppercase text-slate-400">Reserve-Gate Stress Proof (Near-Limit)</div>
              <div>Gate ON: <strong>{m1.reserve_gate_stress_check?.gate_on_b_w} W</strong> ({m1.reserve_gate_stress_check?.gate_on_reason})</div>
              <div>Gate OFF: <strong>{m1.reserve_gate_stress_check?.gate_off_b_w} W</strong> ({m1.reserve_gate_stress_check?.gate_off_reason})</div>
              <div className={m1.reserve_gate_stress_check?.gate_intervened ? 'text-emerald-400' : 'text-amber-400'}>
                Intervened: {String(m1.reserve_gate_stress_check?.gate_intervened)} · Res {m1.reserve_gate_stress_check?.discharge_reserve_wh} Wh
              </div>
            </div>
          </div>
          <div className="panel-elevated p-3 flex items-start gap-2 text-[11px] text-slate-400 border border-amber-500/30">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>{proto?.caveat}</span>
          </div>
        </div>
      )}

      {/* 7 Generated Publication Figures */}
      {(data?.figures || []).length > 0 && (
        <div className="panel p-4">
          <h2 className="text-sm font-display font-semibold mb-3">Validation Figures ({data.figures.length})</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.figures.map((fn: string) => (
              <button key={fn} onClick={() => setLightbox(fn)} className="panel-elevated p-2 text-left hover:border-cyan-400/50 transition group">
                <div className="overflow-hidden rounded bg-white">
                  <img src={api.validationFigureUrl(fn)} alt={fn} className="w-full h-40 object-contain transition-transform duration-300 group-hover:scale-[1.03]" loading="lazy" />
                </div>
                <div className="text-[11px] font-mono mt-1.5 truncate">{fn}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {lightbox && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setLightbox(null)}>
          <div className="max-w-5xl w-full panel p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs truncate">{lightbox}</span>
              <div className="flex items-center gap-2">
                <a href={api.validationFigureUrl(lightbox)} target="_blank" rel="noreferrer" className="px-2.5 py-1 rounded-md ss-btn-ghost text-[11px] font-mono flex items-center gap-1">
                  Open Original <ExternalLink className="w-3 h-3" />
                </a>
                <button onClick={() => setLightbox(null)} className="p-1.5 rounded-md ss-btn-ghost" aria-label="Close figure preview">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="bg-white rounded-lg p-2 max-h-[80vh] overflow-auto">
              <img src={api.validationFigureUrl(lightbox)} alt={lightbox} className="w-full h-auto" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
