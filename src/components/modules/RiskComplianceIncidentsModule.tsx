import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileUp,
  FlaskConical,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { apiRequest, downloadProtectedFile } from '../../api.ts';
import type {
  ComplianceDocument,
  IncidentRecord,
  ProjectRecord,
  RiskAssessment,
  RiskHistoryEntry,
  RiskSimulationResult,
  RiskTrendSummary,
  UserRole,
  VendorProfile,
} from '../../types.ts';
import {
  ConfidenceTag,
  EmptyState,
  Modal,
  StatusIndicator,
  TerminalSectionHeader,
  formatUtcTimestamp,
} from '../ui/Primitives.tsx';

const DEFAULT_SCENARIO = {
  additionalDelayedProjects: 0,
  additionalOverdueMilestones: 0,
  hypotheticalAvgRating: null as number | null,
  additionalExpiredDocs: 0,
  additionalExpiringDocs: 0,
  additionalCriticalIncidents: 0,
  additionalHighIncidents: 0,
  additionalMediumIncidents: 0,
  repeatedOperationalFailures: 0,
};

export function RiskAssessmentModule({ role }: { role: UserRole }) {
  const [subTab, setSubTab] = useState<'assessments' | 'timeline' | 'simulator'>('assessments');
  const [assessments, setAssessments] = useState<RiskAssessment[]>([]);
  const [timeline, setTimeline] = useState<RiskHistoryEntry[]>([]);
  const [trends, setTrends] = useState<RiskTrendSummary[]>([]);
  const [timelineVendorId, setTimelineVendorId] = useState<string>('all');

  const [simVendorId, setSimVendorId] = useState<number>(0);
  const [scenario, setScenario] = useState(DEFAULT_SCENARIO);
  const [simResult, setSimResult] = useState<RiskSimulationResult | null>(null);
  const [simLoading, setSimLoading] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadAssessmentsAndTimeline(vFilter = timelineVendorId) {
    setLoading(true);
    setError(null);
    try {
      const qs = vFilter !== 'all' ? `?vendorId=${encodeURIComponent(vFilter)}` : '';
      const [rows, tlData] = await Promise.all([
        apiRequest<RiskAssessment[]>('/api/risk-assessments'),
        apiRequest<{ timeline: RiskHistoryEntry[]; trends: RiskTrendSummary[] }>(`/api/risk-intelligence/timeline${qs}`),
      ]);
      setAssessments(rows);
      setTimeline(tlData.timeline);
      setTrends(tlData.trends);
      if (rows.length > 0 && simVendorId === 0) {
        setSimVendorId(rows[0].vendor_id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load risk intelligence.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAssessmentsAndTimeline();
  }, []);

  async function handleTimelineFilterChange(val: string) {
    setTimelineVendorId(val);
    await loadAssessmentsAndTimeline(val);
  }

  async function handleRecalculate(vendorId: number) {
    try {
      await apiRequest(`/api/risk-assessments/${vendorId}/recalculate`, { method: 'POST' });
      await loadAssessmentsAndTimeline();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Recalculation failed.');
    }
  }

  async function runSimulation(targetVendorId = simVendorId, nextScenario = scenario) {
    if (!targetVendorId) return;
    setSimLoading(true);
    setError(null);
    try {
      const res = await apiRequest<RiskSimulationResult>('/api/risk-intelligence/simulate', {
        method: 'POST',
        body: JSON.stringify({ vendorId: targetVendorId, scenario: nextScenario }),
      });
      setSimResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to run risk simulation.');
    } finally {
      setSimLoading(false);
    }
  }

  useEffect(() => {
    if (role === 'company' && subTab === 'simulator' && simVendorId > 0) {
      runSimulation(simVendorId, scenario);
    }
  }, [subTab, simVendorId]);

  const activeVendorForChart =
    timelineVendorId !== 'all'
      ? timelineVendorId
      : trends.length > 0
      ? String(trends[0].vendor_id)
      : '';

  const chartTimeline = timeline
    .filter((h) => !activeVendorForChart || String(h.vendor_id) === activeVendorForChart)
    .map((h) => ({
      date: h.recorded_at.slice(0, 10),
      score: h.risk_score,
      trigger: h.trigger_event,
    }));

  return (
    <div className="space-y-6">
      <TerminalSectionHeader
        prefix={role === 'company' ? '> COMPANY // RISK_ENGINE' : '> VENDOR // RISK_ENGINE'}
        title="[01] RISK_ENGINE_&_SIMULATOR"
        subtitle="Deterministic 0–100 scoring, evidence completeness & confidence telemetry, historical trajectories, and non-destructive What-If modeling."
        actions={
          <div className="flex items-center border border-[#262626] bg-[#0D0D0D] w-fit">
            <button
              type="button"
              onClick={() => setSubTab('assessments')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 font-mono text-xs font-bold cursor-pointer ${
                subTab === 'assessments' ? 'bg-[#22C55E] text-black' : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>LIVE SCORES</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('timeline')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 font-mono text-xs font-bold border-l border-[#262626] cursor-pointer ${
                subTab === 'timeline' ? 'bg-[#22C55E] text-black' : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>TIMELINE</span>
            </button>
            {role === 'company' && (
              <button
                type="button"
                onClick={() => setSubTab('simulator')}
                className={`inline-flex items-center gap-1.5 px-3 py-2 font-mono text-xs font-bold border-l border-[#262626] cursor-pointer ${
                  subTab === 'simulator' ? 'bg-[#22C55E] text-black' : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
                }`}
              >
                <FlaskConical className="w-3.5 h-3.5" />
                <span>WHAT-IF SIM</span>
              </button>
            )}
          </div>
        }
      />

      {error && (
        <div className="p-3 bg-[#EF4444]/10 border border-[#EF4444]/50 font-mono text-xs text-[#EF4444]">
          [ERROR] {error}
        </div>
      )}

      {/* SUBTAB 1: LIVE ASSESSMENTS */}
      {subTab === 'assessments' && (
        <>
          {loading ? (
            <div className="h-56 bg-[#0D0D0D] border border-[#262626] animate-pulse" />
          ) : assessments.length === 0 ? (
            <EmptyState
              title="No vendor risk records"
              description="Vendor risk scores generate automatically upon registration."
            />
          ) : (
            <div className="space-y-5">
              {assessments.map((a) => {
                const barColor =
                  a.risk_category === 'High Risk'
                    ? 'bg-[#EF4444]'
                    : a.risk_category === 'Medium Risk'
                    ? 'bg-[#F59E0B]'
                    : 'bg-[#22C55E]';
                const dq = a.dataQuality;
                return (
                  <div key={a.vendor_id} className="bg-[#0D0D0D] border border-[#262626] p-6 space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className="font-mono text-base font-bold text-[#F5F5F5]">{a.vendor_name}</h3>
                          <StatusIndicator label={a.risk_category} />
                          {dq && <ConfidenceTag confidence={dq.assessmentConfidence} />}
                          {a.is_demo === 1 && <span className="font-mono text-[10px] text-[#A1A1AA]">[DEMO]</span>}
                        </div>
                        <p className="font-mono text-[11px] text-[#A1A1AA] mt-1">
                          {a.business_category} · EVALUATED {formatUtcTimestamp(a.updated_at)}
                          {dq && ` · DATA COMPLETENESS ${dq.dataCompletenessPercent}%`}
                        </p>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <span className="text-2xl font-bold font-mono text-[#F5F5F5] tabular-nums">
                            {a.risk_score}
                          </span>
                          <span className="text-xs font-mono text-[#A1A1AA]"> / 100</span>
                        </div>
                        {role === 'company' && (
                          <button
                            type="button"
                            onClick={() => handleRecalculate(a.vendor_id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-xs font-semibold text-[#F5F5F5] bg-[#050505] hover:bg-[#171717] border border-[#262626] hover:border-[#22C55E] cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>RECALCULATE</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="w-full h-2 bg-[#171717] border border-[#262626] overflow-hidden">
                      <div className={`h-full ${barColor}`} style={{ width: `${a.risk_score}%` }} />
                    </div>

                    <p className="text-sm text-[#F5F5F5] bg-[#050505] border border-[#262626] p-3.5 leading-relaxed">
                      {a.explanation}
                    </p>

                    {dq && dq.missingOrOutdatedInfo.length > 0 && (
                      <div className="p-3.5 bg-[#F59E0B]/10 border border-[#F59E0B]/50 space-y-1.5">
                        <div className="flex items-center gap-2 font-mono text-xs font-bold text-[#F59E0B]">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>DATA_GAPS_&_STALENESS ({dq.missingOrOutdatedInfo.length})</span>
                        </div>
                        <ul className="space-y-1 text-xs text-[#F5F5F5] pl-5 list-disc">
                          {dq.missingOrOutdatedInfo.map((m, i) => (
                            <li key={i}>{m}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="grid md:grid-cols-2 gap-6">
                      <div>
                        <h4 className="font-mono text-xs font-bold uppercase tracking-wide text-[#22C55E] mb-2.5">
                          Contributing Score Drivers
                        </h4>
                        <ul className="space-y-2 text-xs">
                          {a.factors.map((f, idx) => (
                            <li
                              key={idx}
                              className="flex items-start justify-between gap-3 p-2.5 bg-[#050505] border border-[#262626]"
                            >
                              <div>
                                <p className="font-semibold text-[#F5F5F5]">{f.label}</p>
                                <p className="text-[#A1A1AA] mt-0.5">{f.detail}</p>
                              </div>
                              <span
                                className={`font-mono font-bold tabular-nums shrink-0 ${
                                  f.impact > 0 ? 'text-[#EF4444]' : 'text-[#22C55E]'
                                }`}
                              >
                                {f.impact > 0 ? `+${f.impact}` : f.impact} pts
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div>
                        <h4 className="font-mono text-xs font-bold uppercase tracking-wide text-[#A1A1AA] mb-2.5">
                          Recommended Preventive Actions
                        </h4>
                        <ul className="space-y-2 text-xs text-[#F5F5F5]">
                          {a.recommendations.map((rec, idx) => (
                            <li key={idx} className="p-2.5 bg-[#050505] border border-[#262626]">
                              <span className="font-mono text-[#22C55E] font-bold mr-1.5">0{idx + 1}.</span>
                              {rec}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* SUBTAB 2: RISK INTELLIGENCE TIMELINE */}
      {subTab === 'timeline' && (
        <div className="space-y-6">
          {role === 'company' && (
            <div className="bg-[#0D0D0D] border border-[#262626] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-mono text-xs font-bold text-[#F5F5F5]">FILTER TIMELINE BY VENDOR</p>
                <p className="text-xs text-[#A1A1AA]">
                  Compare trajectory summaries across suppliers or isolate one vendor&apos;s historical assessments.
                </p>
              </div>
              <select
                value={timelineVendorId}
                onChange={(e) => handleTimelineFilterChange(e.target.value)}
                className="px-3 py-2 font-mono text-xs text-[#F5F5F5] border border-[#262626] bg-[#050505] focus:border-[#22C55E] focus:outline-none"
              >
                <option value="all">ALL_VENDORS</option>
                {assessments.map((a) => (
                  <option key={a.vendor_id} value={String(a.vendor_id)}>
                    {a.vendor_name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Improving vs Deteriorating Trajectory Cards */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {trends.map((t) => (
              <div key={t.vendor_id} className="bg-[#0D0D0D] border border-[#262626] p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-sm font-bold text-[#F5F5F5]">{t.vendor_name}</p>
                    <p className="text-xs text-[#A1A1AA]">{t.business_category}</p>
                  </div>
                  <StatusIndicator label={t.trajectory} />
                </div>
                <div className="flex items-baseline justify-between pt-2.5 border-t border-[#262626]">
                  <div>
                    <span className="font-mono text-[11px] text-[#A1A1AA]">CURRENT: </span>
                    <span className="font-mono text-base font-bold text-[#F5F5F5] tabular-nums">
                      {t.current_score}/100
                    </span>
                  </div>
                  <div className="flex items-center gap-1 font-mono text-xs font-bold tabular-nums">
                    {t.net_change > 0 ? (
                      <span className="text-[#EF4444] flex items-center gap-0.5">
                        <TrendingUp className="w-3.5 h-3.5" />+{t.net_change} pts
                      </span>
                    ) : t.net_change < 0 ? (
                      <span className="text-[#22C55E] flex items-center gap-0.5">
                        <TrendingDown className="w-3.5 h-3.5" />
                        {t.net_change} pts
                      </span>
                    ) : (
                      <span className="text-[#A1A1AA]">0 pts</span>
                    )}
                  </div>
                </div>
                {t.latest_trigger && (
                  <p className="font-mono text-[11px] text-[#A1A1AA] line-clamp-2">LATEST: {t.latest_trigger}</p>
                )}
              </div>
            ))}
          </div>

          {/* Score Trajectory Chart */}
          <div className="bg-[#0D0D0D] border border-[#262626] p-6">
            <div className="mb-4">
              <h3 className="font-mono text-sm font-bold text-[#F5F5F5]">
                RISK SCORE TRAJECTORY (
                {assessments.find((a) => String(a.vendor_id) === activeVendorForChart)?.vendor_name || 'Vendor'})
              </h3>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Recorded historical risk points from database events (baseline seed snapshots labeled [DEMO]).
              </p>
            </div>
            {chartTimeline.length === 0 ? (
              <p className="font-mono text-xs text-[#A1A1AA] py-10 text-center">
                NO HISTORICAL SNAPSHOTS RECORDED FOR THIS VENDOR
              </p>
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartTimeline} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#A1A1AA' }} stroke="#262626" />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#A1A1AA' }} stroke="#262626" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0D0D0D',
                        borderColor: '#262626',
                        color: '#F5F5F5',
                        fontSize: '12px',
                        fontFamily: 'JetBrains Mono, monospace',
                      }}
                      formatter={(v) => `${Number(v ?? 0)} / 100`}
                    />
                    <Area type="monotone" dataKey="score" stroke="#22C55E" strokeWidth={2} fill="#22C55E" fillOpacity={0.14} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Recorded Risk Change Log */}
          <div className="bg-[#0D0D0D] border border-[#262626] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#262626] bg-[#050505]">
              <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">
                Timestamped Risk Assessment History
              </h3>
            </div>
            {timeline.length === 0 ? (
              <p className="p-6 font-mono text-xs text-[#A1A1AA]">No historical transitions logged yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#050505] border-b border-[#262626] font-mono text-[11px] font-semibold uppercase text-[#A1A1AA]">
                      <th className="py-3 px-4">Recorded At (UTC)</th>
                      <th className="py-3 px-4">Vendor</th>
                      <th className="py-3 px-4 text-right">Score</th>
                      <th className="py-3 px-4 text-right">Delta</th>
                      <th className="py-3 px-4">Tier</th>
                      <th className="py-3 px-4">Trigger Event &amp; Explanation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#262626] text-xs">
                    {[...timeline].reverse().map((h) => (
                      <tr key={h.id} className="hover:bg-[#141414]">
                        <td className="py-3 px-4 font-mono text-[11px] text-[#F5F5F5] whitespace-nowrap">
                          {formatUtcTimestamp(h.recorded_at)}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-[#F5F5F5]">
                          {h.vendor_name}
                          {h.is_demo === 1 && <span className="ml-1.5 text-[10px] font-normal text-[#A1A1AA]">[DEMO]</span>}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-[#F5F5F5] tabular-nums">
                          {h.risk_score}/100
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono font-bold tabular-nums ${
                            h.score_delta > 0 ? 'text-[#EF4444]' : h.score_delta < 0 ? 'text-[#22C55E]' : 'text-[#A1A1AA]'
                          }`}
                        >
                          {h.score_delta > 0 ? `+${h.score_delta}` : h.score_delta}
                        </td>
                        <td className="py-3 px-4">
                          <StatusIndicator label={h.risk_category} />
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#F5F5F5]">{h.trigger_event}</div>
                          <div className="text-[#A1A1AA] mt-0.5">{h.explanation}</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 3: RISK WHAT-IF SIMULATOR (COMPANY ONLY) */}
      {subTab === 'simulator' && role === 'company' && (
        <div className="space-y-6">
          <div className="p-4 bg-[#22C55E]/10 border border-[#22C55E]/50 text-xs text-[#F5F5F5] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <strong className="font-mono text-[#22C55E] uppercase">NON-PERSISTENT SIMULATION MODE:</strong>{' '}
              Adjusting scenario counters models hypothetical risk exposure using the exact deterministic risk engine without altering live database scores.
            </div>
            <button
              type="button"
              onClick={() => {
                setScenario(DEFAULT_SCENARIO);
                runSimulation(simVendorId, DEFAULT_SCENARIO);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#050505] border border-[#262626] hover:border-[#22C55E] font-mono text-xs font-bold text-[#F5F5F5] cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>RESET SCENARIO</span>
            </button>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            {/* Simulator Controls */}
            <div className="lg:col-span-5 bg-[#0D0D0D] border border-[#262626] p-5 space-y-4">
              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                  Select Vendor to Model
                </label>
                <select
                  value={simVendorId}
                  onChange={(e) => setSimVendorId(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono text-xs text-[#F5F5F5] border border-[#262626] bg-[#050505] focus:border-[#22C55E] focus:outline-none"
                >
                  {assessments.map((a) => (
                    <option key={a.vendor_id} value={a.vendor_id}>
                      {a.vendor_name} (Current: {a.risk_score}/100)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-mono text-[10px] uppercase text-[#A1A1AA] mb-1">
                    Added Delayed Projects
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={scenario.additionalDelayedProjects}
                    onChange={(e) =>
                      setScenario({ ...scenario, additionalDelayedProjects: Math.max(0, Number(e.target.value)) })
                    }
                    className="w-full px-3 py-1.5 font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase text-[#A1A1AA] mb-1">
                    Added Overdue Milestones
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={scenario.additionalOverdueMilestones}
                    onChange={(e) =>
                      setScenario({ ...scenario, additionalOverdueMilestones: Math.max(0, Number(e.target.value)) })
                    }
                    className="w-full px-3 py-1.5 font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase text-[#A1A1AA] mb-1">
                    Added Expired Docs
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={scenario.additionalExpiredDocs}
                    onChange={(e) =>
                      setScenario({ ...scenario, additionalExpiredDocs: Math.max(0, Number(e.target.value)) })
                    }
                    className="w-full px-3 py-1.5 font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase text-[#A1A1AA] mb-1">
                    Added Expiring Docs (14d)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={scenario.additionalExpiringDocs}
                    onChange={(e) =>
                      setScenario({ ...scenario, additionalExpiringDocs: Math.max(0, Number(e.target.value)) })
                    }
                    className="w-full px-3 py-1.5 font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase text-[#A1A1AA] mb-1">
                    Added Critical Incidents
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    value={scenario.additionalCriticalIncidents}
                    onChange={(e) =>
                      setScenario({ ...scenario, additionalCriticalIncidents: Math.max(0, Number(e.target.value)) })
                    }
                    className="w-full px-3 py-1.5 font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase text-[#A1A1AA] mb-1">
                    Added High Incidents
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={scenario.additionalHighIncidents}
                    onChange={(e) =>
                      setScenario({ ...scenario, additionalHighIncidents: Math.max(0, Number(e.target.value)) })
                    }
                    className="w-full px-3 py-1.5 font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase text-[#A1A1AA] mb-1">
                    Repeated Failures
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={scenario.repeatedOperationalFailures}
                    onChange={(e) =>
                      setScenario({ ...scenario, repeatedOperationalFailures: Math.max(0, Number(e.target.value)) })
                    }
                    className="w-full px-3 py-1.5 font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] uppercase text-[#A1A1AA] mb-1">
                    Hypothetical Avg Rating
                  </label>
                  <select
                    value={scenario.hypotheticalAvgRating === null ? '' : String(scenario.hypotheticalAvgRating)}
                    onChange={(e) =>
                      setScenario({
                        ...scenario,
                        hypotheticalAvgRating: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-1.5 font-mono text-[#F5F5F5] border border-[#262626] bg-[#050505] focus:border-[#22C55E] focus:outline-none"
                  >
                    <option value="">Keep Actual Rating</option>
                    <option value="2.0">2.0 ★ (Poor)</option>
                    <option value="2.8">2.8 ★ (Below Target)</option>
                    <option value="3.5">3.5 ★ (Average)</option>
                    <option value="4.8">4.8 ★ (Strong)</option>
                  </select>
                </div>
              </div>

              <button
                type="button"
                disabled={simLoading}
                onClick={() => runSimulation(simVendorId, scenario)}
                className="w-full py-2.5 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
              >
                {simLoading ? 'SIMULATING SCENARIO...' : 'RUN HYPOTHETICAL SIMULATION'}
              </button>
            </div>

            {/* Simulator Results Comparison */}
            <div className="lg:col-span-7 bg-[#0D0D0D] border border-[#262626] p-6 space-y-5">
              {!simResult ? (
                <p className="font-mono text-xs text-[#A1A1AA] py-12 text-center">
                  SELECT A VENDOR AND RUN SIMULATION TO INSPECT HYPOTHETICAL EXPOSURE
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#262626]">
                    <div>
                      <p className="font-mono text-[11px] font-bold text-[#22C55E] uppercase">
                        HYPOTHETICAL SIMULATION OUTPUT · NON-PERSISTENT
                      </p>
                      <h3 className="font-mono text-base font-bold text-[#F5F5F5] mt-0.5">{simResult.vendorName}</h3>
                    </div>
                    <div
                      className={`px-3 py-1 font-mono text-xs font-bold border ${
                        simResult.scoreDelta > 0
                          ? 'bg-[#EF4444]/10 text-[#EF4444] border-[#EF4444]/50'
                          : simResult.scoreDelta < 0
                          ? 'bg-[#22C55E]/10 text-[#22C55E] border-[#22C55E]/50'
                          : 'bg-[#050505] text-[#A1A1AA] border-[#262626]'
                      }`}
                    >
                      DELTA: {simResult.scoreDelta > 0 ? `+${simResult.scoreDelta}` : simResult.scoreDelta} PTS
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="p-4 bg-[#050505] border border-[#262626]">
                      <p className="font-mono text-[10px] uppercase text-[#A1A1AA]">Actual Live Standing</p>
                      <div className="mt-2 flex items-center justify-between">
                        <span className="text-3xl font-bold font-mono text-[#F5F5F5] tabular-nums">
                          {simResult.current.riskScore}
                          <span className="text-xs font-normal text-[#A1A1AA]">/100</span>
                        </span>
                        <StatusIndicator label={simResult.current.riskCategory} />
                      </div>
                    </div>

                    <div className="p-4 bg-[#050505] border border-[#22C55E]/60">
                      <p className="font-mono text-[10px] uppercase text-[#22C55E]">Simulated Hypothetical Score</p>
                      <div className="mt-2 flex items-center justify-between">
                        <span className="text-3xl font-bold font-mono text-[#F5F5F5] tabular-nums">
                          {simResult.simulated.riskScore}
                          <span className="text-xs font-normal text-[#A1A1AA]">/100</span>
                        </span>
                        <StatusIndicator label={simResult.simulated.riskCategory} />
                      </div>
                      {simResult.categoryChanged && (
                        <p className="mt-2 font-mono text-[11px] font-bold text-[#EF4444]">
                          TIER ESCALATION: {simResult.current.riskCategory} -&gt; {simResult.simulated.riskCategory}
                        </p>
                      )}
                    </div>
                  </div>

                  {simResult.addedDrivers.length > 0 && (
                    <div>
                      <h4 className="font-mono text-xs font-bold uppercase text-[#A1A1AA] mb-2">
                        Simulated Risk Drivers Applied
                      </h4>
                      <div className="flex flex-wrap gap-2">
                        {simResult.addedDrivers.map((d, idx) => (
                          <span
                            key={idx}
                            className="px-2.5 py-1 text-xs font-mono bg-[#F59E0B]/10 text-[#F59E0B] border border-[#F59E0B]/50"
                          >
                            {d}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <h4 className="font-mono text-xs font-bold uppercase text-[#A1A1AA] mb-2">
                      Simulated Explanation &amp; Preventive Mitigations
                    </h4>
                    <p className="text-xs text-[#F5F5F5] p-3 bg-[#050505] border border-[#262626] leading-relaxed">
                      {simResult.simulated.explanation}
                    </p>
                    <ul className="mt-3 space-y-1.5 text-xs text-[#A1A1AA]">
                      {simResult.simulated.recommendations.map((r, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="font-mono text-[#22C55E] font-bold">0{i + 1}.</span>
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function ComplianceModule({ role }: { role: UserRole }) {
  const [docs, setDocs] = useState<ComplianceDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<ComplianceDocument | null>(null);
  const [docForm, setDocForm] = useState({
    document_name: '',
    category: 'Security & Privacy',
    expiry_date: new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
    notes: '',
  });
  const [file, setFile] = useState<File | null>(null);

  // Company review modal
  const [reviewDoc, setReviewDoc] = useState<ComplianceDocument | null>(null);
  const [reviewForm, setReviewForm] = useState({
    review_status: 'Verified' as 'Pending Review' | 'Verified' | 'Rejected',
    review_notes: '',
  });

  async function loadDocs() {
    setLoading(true);
    try {
      const rows = await apiRequest<ComplianceDocument[]>('/api/compliance');
      setDocs(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load compliance documents.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDocs();
  }, []);

  async function handleSaveDoc(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append('document_name', docForm.document_name);
      fd.append('category', docForm.category);
      fd.append('expiry_date', docForm.expiry_date);
      fd.append('notes', docForm.notes);
      if (file) {
        fd.append('document_file', file);
      }

      if (editingDoc) {
        await apiRequest(`/api/compliance/${editingDoc.id}`, { method: 'PUT', body: fd });
        setFeedback('Compliance document updated and risk score recalculated.');
      } else {
        await apiRequest('/api/compliance', { method: 'POST', body: fd });
        setFeedback('Compliance document uploaded and risk score recalculated.');
      }
      setModalOpen(false);
      setEditingDoc(null);
      setFile(null);
      await loadDocs();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save document.');
    }
  }

  async function handleReviewDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewDoc) return;
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ message: string }>(`/api/compliance/${reviewDoc.id}/review`, {
        method: 'PATCH',
        body: JSON.stringify(reviewForm),
      });
      setReviewDoc(null);
      setFeedback(res.message + ' Vendor risk & verification audit updated.');
      await loadDocs();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to review compliance document.');
    }
  }

  async function handleDelete(id: number) {
    try {
      await apiRequest(`/api/compliance/${id}`, { method: 'DELETE' });
      setFeedback('Compliance document removed.');
      await loadDocs();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed.');
    }
  }

  return (
    <div className="space-y-6">
      <TerminalSectionHeader
        prefix={role === 'company' ? '> COMPANY // COMPLIANCE_MONITOR' : '> VENDOR // COMPLIANCE_VAULT'}
        title="[02] COMPLIANCE_MONITOR_&_VAULT"
        subtitle={
          role === 'vendor'
            ? 'Upload certifications and regulatory licenses. Expiring, expired, or unverified documents directly impact risk and confidence.'
            : 'Inspect vendor compliance certifications, review & verify authenticity, and download uploaded evidence artifacts.'
        }
        actions={
          role === 'vendor' ? (
            <button
              type="button"
              onClick={() => {
                setEditingDoc(null);
                setDocForm({
                  document_name: '',
                  category: 'Security & Privacy',
                  expiry_date: new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
                  notes: '',
                });
                setFile(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] whitespace-nowrap cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>UPLOAD DOCUMENT</span>
            </button>
          ) : undefined
        }
      />

      {error && (
        <div className="p-3 bg-[#EF4444]/10 border border-[#EF4444]/50 font-mono text-xs text-[#EF4444]">
          [ERROR] {error}
        </div>
      )}
      {feedback && (
        <div className="p-3 bg-[#22C55E]/10 border border-[#22C55E]/50 font-mono text-xs text-[#22C55E]">
          [OK] {feedback}
        </div>
      )}

      {loading ? (
        <div className="h-48 bg-[#0D0D0D] border border-[#262626] animate-pulse" />
      ) : docs.length === 0 ? (
        <EmptyState
          title="No compliance documents uploaded"
          description="Upload SOC2, ISO, insurance, or regulatory certificates to maintain Valid standing."
        />
      ) : (
        <div className="bg-[#0D0D0D] border border-[#262626] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#050505] border-b border-[#262626] font-mono text-[11px] font-semibold uppercase text-[#A1A1AA]">
                  <th className="py-3 px-4">Document &amp; Review Notes</th>
                  {role === 'company' && <th className="py-3 px-4">Vendor</th>}
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Expiry</th>
                  <th className="py-3 px-4">Expiry State</th>
                  <th className="py-3 px-4">Verification</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#262626] text-sm">
                {docs.map((d) => (
                  <tr key={d.id} className="hover:bg-[#141414]">
                    <td className="py-3.5 px-4 max-w-xs">
                      <div className="font-mono text-xs font-bold text-[#F5F5F5]">{d.document_name}</div>
                      {d.original_filename && (
                        <div className="text-[11px] text-[#A1A1AA] font-mono">{d.original_filename}</div>
                      )}
                      {d.notes && <div className="text-xs text-[#A1A1AA] mt-0.5">{d.notes}</div>}
                      {d.review_notes && (
                        <div className="mt-1 p-1.5 bg-[#050505] border border-[#262626] font-mono text-[10px] text-[#A1A1AA]">
                          REVIEW: {d.review_notes}
                        </div>
                      )}
                    </td>
                    {role === 'company' && <td className="py-3.5 px-4 text-xs text-[#F5F5F5]">{d.vendor_name}</td>}
                    <td className="py-3.5 px-4 text-xs text-[#A1A1AA]">{d.category}</td>
                    <td className="py-3.5 px-4 text-xs font-mono tabular-nums font-bold text-[#F5F5F5]">
                      {d.expiry_date}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusIndicator label={d.status} />
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusIndicator label={d.review_status || 'Pending Review'} />
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {d.file_path && (
                          <button
                            type="button"
                            onClick={() => downloadProtectedFile(`/api/compliance/${d.id}/download`, d.original_filename)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#F5F5F5] bg-[#050505] hover:bg-[#171717] border border-[#262626] cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            <span>FILE</span>
                          </button>
                        )}
                        {role === 'company' && (
                          <button
                            type="button"
                            onClick={() => {
                              setReviewDoc(d);
                              setReviewForm({
                                review_status: d.review_status || 'Verified',
                                review_notes: d.review_notes || '',
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 font-mono text-[11px] font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer whitespace-nowrap"
                          >
                            <ShieldCheck className="w-3 h-3" />
                            <span>VERIFY</span>
                          </button>
                        )}
                        {role === 'vendor' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDoc(d);
                                setDocForm({
                                  document_name: d.document_name,
                                  category: d.category,
                                  expiry_date: d.expiry_date,
                                  notes: d.notes || '',
                                });
                                setFile(null);
                                setModalOpen(true);
                              }}
                              className="px-2.5 py-1 font-mono text-[11px] font-semibold text-[#F5F5F5] bg-[#050505] hover:bg-[#171717] border border-[#262626] cursor-pointer"
                            >
                              REPLACE
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(d.id)}
                              className="p-1.5 text-[#EF4444] bg-[#EF4444]/10 border border-[#EF4444]/40 hover:bg-[#EF4444]/20 cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Vendor Upload / Replace Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingDoc ? 'Update Compliance Document' : 'Upload Compliance Document'}
        subtitle="Supported file uploads: PDF, PNG, JPG, TXT, DOC, DOCX (max 8MB)."
      >
        <form onSubmit={handleSaveDoc} className="space-y-3.5 text-sm">
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Document Name
            </label>
            <input
              type="text"
              required
              value={docForm.document_name}
              onChange={(e) => setDocForm({ ...docForm, document_name: e.target.value })}
              placeholder="e.g., SOC2 Type II Report 2026"
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Category
              </label>
              <select
                value={docForm.category}
                onChange={(e) => setDocForm({ ...docForm, category: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              >
                <option>Security &amp; Privacy</option>
                <option>Insurance</option>
                <option>Regulatory License</option>
                <option>Quality Assurance</option>
                <option>Tax &amp; Financial</option>
              </select>
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Expiry Date
              </label>
              <input
                type="date"
                required
                value={docForm.expiry_date}
                onChange={(e) => setDocForm({ ...docForm, expiry_date: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Attach File (Optional)
            </label>
            <input
              type="file"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full text-xs text-[#A1A1AA] file:mr-3 file:py-1.5 file:px-3 file:border file:border-[#262626] file:bg-[#050505] file:text-[#F5F5F5] file:font-mono"
            />
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">Notes</label>
            <textarea
              rows={2}
              value={docForm.notes}
              onChange={(e) => setDocForm({ ...docForm, notes: e.target.value })}
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 font-mono text-xs font-semibold text-[#A1A1AA] bg-[#050505] border border-[#262626] cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              className="px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
            >
              SAVE DOCUMENT
            </button>
          </div>
        </form>
      </Modal>

      {/* Company Review / Verify Modal */}
      <Modal
        open={Boolean(reviewDoc)}
        onClose={() => setReviewDoc(null)}
        title={`Review Compliance Document: ${reviewDoc?.document_name || ''}`}
        subtitle={reviewDoc ? `Vendor: ${reviewDoc.vendor_name} · Expiry: ${reviewDoc.expiry_date}` : ''}
      >
        <form onSubmit={handleReviewDoc} className="space-y-3.5 text-sm">
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Verification Status
            </label>
            <select
              value={reviewForm.review_status}
              onChange={(e) =>
                setReviewForm({
                  ...reviewForm,
                  review_status: e.target.value as 'Pending Review' | 'Verified' | 'Rejected',
                })
              }
              className="w-full px-3 py-2 font-mono text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            >
              <option value="Verified">Verified (Accepted)</option>
              <option value="Pending Review">Pending Review</option>
              <option value="Rejected">Rejected (Requires Resubmission)</option>
            </select>
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Reviewer Audit Notes
            </label>
            <textarea
              rows={3}
              value={reviewForm.review_notes}
              onChange={(e) => setReviewForm({ ...reviewForm, review_notes: e.target.value })}
              placeholder="Document certificate issuer verification, coverage limits, or rejection reason..."
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setReviewDoc(null)}
              className="px-4 py-2 font-mono text-xs font-semibold text-[#A1A1AA] bg-[#050505] border border-[#262626] cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              className="px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
            >
              SAVE VERIFICATION
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function IncidentsModule({ role }: { role: UserRole }) {
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [vendors, setVendors] = useState<VendorProfile[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [severityFilter, setSeverityFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [reportModal, setReportModal] = useState(false);
  const [reportForm, setReportForm] = useState({
    vendor_id: 0,
    project_id: '',
    title: '',
    description: '',
    root_cause: '',
    incident_date: new Date().toISOString().slice(0, 10),
    severity: 'Medium',
  });

  const [editingIncident, setEditingIncident] = useState<IncidentRecord | null>(null);
  const [editForm, setEditForm] = useState({
    status: 'Under Investigation',
    severity: 'Medium',
    resolution_details: '',
    root_cause: '',
    resolution_evidence: '',
  });

  async function loadAll() {
    setLoading(true);
    try {
      const rows = await apiRequest<IncidentRecord[]>(
        `/api/incidents?severity=${encodeURIComponent(severityFilter)}`
      );
      setIncidents(rows);
      if (role === 'company') {
        const [vRows, pRows] = await Promise.all([
          apiRequest<VendorProfile[]>('/api/vendors'),
          apiRequest<ProjectRecord[]>('/api/projects'),
        ]);
        setVendors(vRows);
        setProjects(pRows);
        if (vRows.length > 0 && reportForm.vendor_id === 0) {
          setReportForm((prev) => ({ ...prev, vendor_id: vRows[0].id }));
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load incidents.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [severityFilter]);

  async function handleReportIncident(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      await apiRequest('/api/incidents', {
        method: 'POST',
        body: JSON.stringify({
          ...reportForm,
          project_id: reportForm.project_id ? Number(reportForm.project_id) : null,
        }),
      });
      setReportModal(false);
      setReportForm((prev) => ({ ...prev, title: '', description: '', root_cause: '' }));
      setFeedback('Incident reported. Vendor risk assessment updated and party notified.');
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to report incident.');
    }
  }

  async function handleUpdateIncident(e: React.FormEvent) {
    e.preventDefault();
    if (!editingIncident) return;
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(`/api/incidents/${editingIncident.id}`, {
        method: 'PATCH',
        body: JSON.stringify(editForm),
      });
      setEditingIncident(null);
      setFeedback('Incident status updated and vendor risk recalculated.');
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update incident.');
    }
  }

  return (
    <div className="space-y-6">
      <TerminalSectionHeader
        prefix={role === 'company' ? '> COMPANY // INCIDENTS' : '> VENDOR // INCIDENTS'}
        title="[08] INCIDENT_RESPONSE_LEDGER"
        subtitle="Track SLA breaches, security events, root-cause analyses, and verified resolution evidence tied directly to vendor risk scoring."
        actions={
          <div className="flex items-center gap-2.5">
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="px-3 py-2 font-mono text-xs text-[#F5F5F5] border border-[#262626] bg-[#050505] focus:border-[#22C55E] focus:outline-none"
            >
              <option value="All">ALL_SEVERITIES</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>

            {role === 'company' && (
              <button
                type="button"
                onClick={() => setReportModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>REPORT INCIDENT</span>
              </button>
            )}
          </div>
        }
      />

      {error && (
        <div className="p-3 bg-[#EF4444]/10 border border-[#EF4444]/50 font-mono text-xs text-[#EF4444]">
          [ERROR] {error}
        </div>
      )}
      {feedback && (
        <div className="p-3 bg-[#22C55E]/10 border border-[#22C55E]/50 font-mono text-xs text-[#22C55E]">
          [OK] {feedback}
        </div>
      )}

      {loading ? (
        <div className="h-48 bg-[#0D0D0D] border border-[#262626] animate-pulse" />
      ) : incidents.length === 0 ? (
        <EmptyState
          title="No incidents recorded"
          description="Operational incidents logged by companies appear here with severity tracking, root-cause analysis, and resolution evidence."
        />
      ) : (
        <div className="space-y-4">
          {incidents.map((inc) => (
            <div key={inc.id} className="bg-[#0D0D0D] border border-[#262626] p-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-xs text-[#A1A1AA]">INC-{String(inc.id).padStart(4, '0')}</span>
                    <h3 className="font-mono text-sm font-bold text-[#F5F5F5]">{inc.title}</h3>
                    <StatusIndicator label={inc.severity} />
                    <StatusIndicator label={inc.status} />
                  </div>
                  <p className="font-mono text-[11px] text-[#A1A1AA]">
                    {role === 'company' ? `VENDOR: ${inc.vendor_name}` : `REPORTED BY: ${inc.company_name}`} · DATE:{' '}
                    {inc.incident_date}
                    {inc.project_title ? ` · PROJECT: ${inc.project_title}` : ''}
                  </p>
                  <p className="text-sm text-[#F5F5F5] leading-relaxed">{inc.description}</p>

                  {(inc.root_cause || inc.resolution_details || inc.resolution_evidence) && (
                    <div className="grid sm:grid-cols-2 gap-3 pt-2 text-xs">
                      {inc.root_cause && (
                        <div className="p-3 bg-[#050505] border border-[#262626]">
                          <p className="font-mono text-[10px] font-bold uppercase text-[#F59E0B]">Root Cause</p>
                          <p className="text-[#F5F5F5] mt-1">{inc.root_cause}</p>
                        </div>
                      )}
                      {inc.resolution_details && (
                        <div className="p-3 bg-[#050505] border border-[#262626]">
                          <p className="font-mono text-[10px] font-bold uppercase text-[#22C55E]">Resolution Notes</p>
                          <p className="text-[#F5F5F5] mt-1">{inc.resolution_details}</p>
                        </div>
                      )}
                      {inc.resolution_evidence && (
                        <div className="sm:col-span-2 p-3 bg-[#050505] border border-[#22C55E]/40 flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E] shrink-0 mt-0.5" />
                          <div>
                            <p className="font-mono text-[10px] font-bold uppercase text-[#22C55E]">
                              Resolution Verification Evidence
                            </p>
                            <p className="text-[#F5F5F5] mt-0.5">{inc.resolution_evidence}</p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {role === 'company' && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingIncident(inc);
                      setEditForm({
                        status: inc.status,
                        severity: inc.severity,
                        resolution_details: inc.resolution_details || '',
                        root_cause: inc.root_cause || '',
                        resolution_evidence: inc.resolution_evidence || '',
                      });
                    }}
                    className="px-3.5 py-1.5 font-mono text-xs font-semibold text-[#F5F5F5] bg-[#050505] hover:bg-[#171717] border border-[#262626] hover:border-[#22C55E] shrink-0 cursor-pointer"
                  >
                    UPDATE INCIDENT
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Report Incident Modal */}
      <Modal
        open={reportModal}
        onClose={() => setReportModal(false)}
        title="Report Vendor Incident"
        subtitle="Reporting an open incident immediately updates the vendor's risk score and audit log."
      >
        <form onSubmit={handleReportIncident} className="space-y-3.5 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Vendor Involved
              </label>
              <select
                value={reportForm.vendor_id}
                onChange={(e) => setReportForm({ ...reportForm, vendor_id: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              >
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.vendor_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Related Project (Optional)
              </label>
              <select
                value={reportForm.project_id}
                onChange={(e) => setReportForm({ ...reportForm, project_id: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              >
                <option value="">None</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Severity
              </label>
              <select
                value={reportForm.severity}
                onChange={(e) => setReportForm({ ...reportForm, severity: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Incident Date
              </label>
              <input
                type="date"
                required
                value={reportForm.incident_date}
                onChange={(e) => setReportForm({ ...reportForm, incident_date: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Incident Title
            </label>
            <input
              type="text"
              required
              value={reportForm.title}
              onChange={(e) => setReportForm({ ...reportForm, title: e.target.value })}
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Description
            </label>
            <textarea
              rows={3}
              required
              value={reportForm.description}
              onChange={(e) => setReportForm({ ...reportForm, description: e.target.value })}
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Initial Root Cause Assessment (Optional)
            </label>
            <textarea
              rows={2}
              value={reportForm.root_cause}
              onChange={(e) => setReportForm({ ...reportForm, root_cause: e.target.value })}
              placeholder="Preliminary technical or operational cause..."
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setReportModal(false)}
              className="px-4 py-2 font-mono text-xs font-semibold text-[#A1A1AA] bg-[#050505] border border-[#262626] cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              className="px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
            >
              SUBMIT INCIDENT
            </button>
          </div>
        </form>
      </Modal>

      {/* Update Incident Modal */}
      <Modal
        open={Boolean(editingIncident)}
        onClose={() => setEditingIncident(null)}
        title={`Update Incident: ${editingIncident?.title || ''}`}
      >
        <form onSubmit={handleUpdateIncident} className="space-y-3.5 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">Status</label>
              <select
                value={editForm.status}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              >
                <option value="Open">Open</option>
                <option value="Under Investigation">Under Investigation</option>
                <option value="Resolved">Resolved</option>
              </select>
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Severity
              </label>
              <select
                value={editForm.severity}
                onChange={(e) => setEditForm({ ...editForm, severity: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Root Cause Analysis
            </label>
            <textarea
              rows={2}
              value={editForm.root_cause}
              onChange={(e) => setEditForm({ ...editForm, root_cause: e.target.value })}
              placeholder="Identified technical, process, or SLA root cause..."
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Resolution Details
            </label>
            <textarea
              rows={2}
              value={editForm.resolution_details}
              onChange={(e) => setEditForm({ ...editForm, resolution_details: e.target.value })}
              placeholder="Document remediation steps and control hardening..."
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Resolution Evidence / Post-Mortem Link
            </label>
            <input
              type="text"
              value={editForm.resolution_evidence}
              onChange={(e) => setEditForm({ ...editForm, resolution_evidence: e.target.value })}
              placeholder="e.g., Post-mortem report RCA-2026-14, failover test log"
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setEditingIncident(null)}
              className="px-4 py-2 font-mono text-xs font-semibold text-[#A1A1AA] bg-[#050505] border border-[#262626] cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              className="px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
            >
              SAVE UPDATE
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
