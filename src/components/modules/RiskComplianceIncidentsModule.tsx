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
  Download,
  FileUp,
  FlaskConical,
  Plus,
  RefreshCw,
  RotateCcw,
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
import { EmptyState, Modal, StatusIndicator, formatUtcTimestamp } from '../ui/Primitives.tsx';

const DEFAULT_SCENARIO = {
  additionalDelayedProjects: 0,
  additionalOverdueMilestones: 0,
  overrideAvgRating: null as number | null,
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
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0F172A]">Vendor Risk Intelligence Engine</h2>
          <p className="text-sm text-[#64748B]">
            Explainable 0–100 scoring, historical risk trajectories, and non-destructive What-If scenario modeling.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-[#E2E8F0] rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setSubTab('assessments')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded cursor-pointer ${
              subTab === 'assessments' ? 'bg-[#1D4ED8] text-white' : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Live Risk Scores</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('timeline')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded cursor-pointer ${
              subTab === 'timeline' ? 'bg-[#1D4ED8] text-white' : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Risk Timeline</span>
          </button>
          {role === 'company' && (
            <button
              type="button"
              onClick={() => setSubTab('simulator')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded cursor-pointer ${
                subTab === 'simulator' ? 'bg-[#1D4ED8] text-white' : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5" />
              <span>What-If Simulator</span>
            </button>
          )}
        </div>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-[#DC2626]">{error}</div>}

      {/* SUBTAB 1: LIVE ASSESSMENTS */}
      {subTab === 'assessments' && (
        <>
          {loading ? (
            <div className="h-56 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
          ) : assessments.length === 0 ? (
            <EmptyState title="No vendor risk records" description="Vendor risk scores generate automatically upon registration." />
          ) : (
            <div className="space-y-5">
              {assessments.map((a) => {
                const barColor =
                  a.risk_category === 'High Risk'
                    ? 'bg-[#DC2626]'
                    : a.risk_category === 'Medium Risk'
                    ? 'bg-[#D97706]'
                    : 'bg-[#16A34A]';
                return (
                  <div key={a.vendor_id} className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className="text-base font-bold text-[#0F172A]">{a.vendor_name}</h3>
                          <StatusIndicator label={a.risk_category} />
                          {a.is_demo === 1 && <span className="text-[11px] font-mono text-[#64748B]">· DEMO</span>}
                        </div>
                        <p className="text-xs font-mono text-[#64748B] mt-0.5">
                          {a.business_category} · Evaluated {formatUtcTimestamp(a.updated_at)}
                        </p>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <span className="text-2xl font-bold font-mono text-[#0F172A] tabular-nums">
                            {a.risk_score}
                          </span>
                          <span className="text-xs font-mono text-[#64748B]"> / 100</span>
                        </div>
                        {role === 'company' && (
                          <button
                            type="button"
                            onClick={() => handleRecalculate(a.vendor_id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F172A] bg-[#F8FAFC] hover:bg-slate-100 border border-[#E2E8F0] rounded-md cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Recalculate</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className={`h-full ${barColor}`} style={{ width: `${a.risk_score}%` }} />
                    </div>

                    <p className="text-sm text-[#0F172A] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md p-3.5">
                      {a.explanation}
                    </p>

                    <div className="grid md:grid-cols-2 gap-6">
                      <div>
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-[#64748B] mb-2">
                          Contributing Score Factors
                        </h4>
                        <ul className="space-y-2 text-xs">
                          {a.factors.map((f, idx) => (
                            <li key={idx} className="flex items-start justify-between gap-3 p-2.5 border border-[#E2E8F0] rounded-md">
                              <div>
                                <p className="font-semibold text-[#0F172A]">{f.label}</p>
                                <p className="text-[#64748B] mt-0.5">{f.detail}</p>
                              </div>
                              <span
                                className={`font-mono font-semibold tabular-nums shrink-0 ${
                                  f.impact > 0 ? 'text-[#DC2626]' : 'text-[#16A34A]'
                                }`}
                              >
                                {f.impact > 0 ? `+${f.impact}` : f.impact} pts
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div>
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-[#64748B] mb-2">
                          Recommended Preventive Actions
                        </h4>
                        <ul className="space-y-2 text-xs text-[#0F172A]">
                          {a.recommendations.map((rec, idx) => (
                            <li key={idx} className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md">
                              <span className="font-mono text-[#1D4ED8] font-semibold mr-1.5">0{idx + 1}.</span>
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
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#0F172A]">Filter Timeline by Vendor</p>
                <p className="text-[11px] text-[#64748B]">
                  Compare trajectory summaries across suppliers or isolate one vendor&apos;s historical assessments.
                </p>
              </div>
              <select
                value={timelineVendorId}
                onChange={(e) => handleTimelineFilterChange(e.target.value)}
                className="px-3 py-2 text-xs font-medium border border-[#E2E8F0] rounded-md bg-white"
              >
                <option value="all">All Vendors</option>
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
              <div key={t.vendor_id} className="bg-white border border-[#E2E8F0] rounded-lg p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[#0F172A]">{t.vendor_name}</p>
                    <p className="text-[11px] text-[#64748B]">{t.business_category}</p>
                  </div>
                  <StatusIndicator label={t.trajectory} />
                </div>
                <div className="flex items-baseline justify-between pt-2 border-t border-[#E2E8F0]">
                  <div>
                    <span className="text-xs text-[#64748B]">Current: </span>
                    <span className="font-mono text-base font-bold text-[#0F172A] tabular-nums">{t.current_score}/100</span>
                  </div>
                  <div className="flex items-center gap-1 font-mono text-xs font-semibold tabular-nums">
                    {t.net_change > 0 ? (
                      <span className="text-[#DC2626] flex items-center gap-0.5">
                        <TrendingUp className="w-3.5 h-3.5" />+{t.net_change} pts
                      </span>
                    ) : t.net_change < 0 ? (
                      <span className="text-[#16A34A] flex items-center gap-0.5">
                        <TrendingDown className="w-3.5 h-3.5" />{t.net_change} pts
                      </span>
                    ) : (
                      <span className="text-[#64748B]">0 pts</span>
                    )}
                  </div>
                </div>
                {t.latest_trigger && (
                  <p className="text-[11px] text-[#64748B] line-clamp-2">Latest: {t.latest_trigger}</p>
                )}
              </div>
            ))}
          </div>

          {/* Score Trajectory Chart */}
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  Risk Score Trajectory ({assessments.find((a) => String(a.vendor_id) === activeVendorForChart)?.vendor_name || 'Vendor'})
                </h3>
                <p className="text-xs text-[#64748B]">
                  Recorded historical risk points from database events (seed baseline records labeled DEMO).
                </p>
              </div>
            </div>
            {chartTimeline.length === 0 ? (
              <p className="text-xs text-[#64748B] py-10 text-center">No historical snapshots recorded for this vendor yet.</p>
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartTimeline} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip formatter={(v) => `${Number(v ?? 0)} / 100`} />
                    <Area type="monotone" dataKey="score" stroke="#1D4ED8" strokeWidth={2} fill="#DBEAFE" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Recorded Risk Change Log */}
          <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2E8F0]">
              <h3 className="text-sm font-semibold text-[#0F172A]">Timestamped Risk Assessment History</h3>
            </div>
            {timeline.length === 0 ? (
              <p className="p-6 text-xs text-[#64748B]">No historical transitions logged yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                      <th className="py-3 px-4">Recorded At</th>
                      <th className="py-3 px-4">Vendor</th>
                      <th className="py-3 px-4 text-right">Score</th>
                      <th className="py-3 px-4 text-right">Delta</th>
                      <th className="py-3 px-4">Tier</th>
                      <th className="py-3 px-4">Trigger Event &amp; Explanation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] text-xs">
                    {[...timeline].reverse().map((h) => (
                      <tr key={h.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4 font-mono text-[11px] text-[#0F172A] whitespace-nowrap">
                          {formatUtcTimestamp(h.recorded_at)}
                        </td>
                        <td className="py-3 px-4 font-semibold text-[#0F172A]">
                          {h.vendor_name}
                          {h.is_demo === 1 && <span className="ml-1.5 font-mono text-[10px] text-[#64748B]">[DEMO]</span>}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-[#0F172A] tabular-nums">
                          {h.risk_score}/100
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                            h.score_delta > 0 ? 'text-[#DC2626]' : h.score_delta < 0 ? 'text-[#16A34A]' : 'text-[#64748B]'
                          }`}
                        >
                          {h.score_delta > 0 ? `+${h.score_delta}` : h.score_delta}
                        </td>
                        <td className="py-3 px-4">
                          <StatusIndicator label={h.risk_category} />
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#0F172A]">{h.trigger_event}</div>
                          <div className="text-[#64748B] mt-0.5">{h.explanation}</div>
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
          <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg text-xs text-[#1D4ED8] flex items-center justify-between gap-4">
            <div>
              <strong>Hypothetical Scenario Simulation Mode:</strong> Adjusting sliders or counters models potential risk
              impact using the exact deterministic risk engine without modifying live vendor scores, databases, or creating real incidents.
            </div>
            <button
              type="button"
              onClick={() => {
                setScenario(DEFAULT_SCENARIO);
                runSimulation(simVendorId, DEFAULT_SCENARIO);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-blue-200 text-[#1D4ED8] font-semibold rounded cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Scenario</span>
            </button>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            {/* Simulator Controls */}
            <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">Select Vendor to Model</label>
                <select
                  value={simVendorId}
                  onChange={(e) => setSimVendorId(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md bg-white"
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
                  <label className="block font-semibold text-[#0F172A] mb-1">Additional Delayed Projects</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={scenario.additionalDelayedProjects}
                    onChange={(e) =>
                      setScenario({ ...scenario, additionalDelayedProjects: Math.max(0, Number(e.target.value)) })
                    }
                    className="w-full px-3 py-1.5 font-mono border border-[#E2E8F0] rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">Additional Overdue Milestones</label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={scenario.additionalOverdueMilestones}
                    onChange={(e) =>
                      setScenario({ ...scenario, additionalOverdueMilestones: Math.max(0, Number(e.target.value)) })
                    }
                    className="w-full px-3 py-1.5 font-mono border border-[#E2E8F0] rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">Added Expired Compliance Docs</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={scenario.additionalExpiredDocs}
                    onChange={(e) =>
                      setScenario({ ...scenario, additionalExpiredDocs: Math.max(0, Number(e.target.value)) })
                    }
                    className="w-full px-3 py-1.5 font-mono border border-[#E2E8F0] rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">Added Expiring Docs (14d)</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={scenario.additionalExpiringDocs}
                    onChange={(e) =>
                      setScenario({ ...scenario, additionalExpiringDocs: Math.max(0, Number(e.target.value)) })
                    }
                    className="w-full px-3 py-1.5 font-mono border border-[#E2E8F0] rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">Added Critical Incidents</label>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    value={scenario.additionalCriticalIncidents}
                    onChange={(e) =>
                      setScenario({ ...scenario, additionalCriticalIncidents: Math.max(0, Number(e.target.value)) })
                    }
                    className="w-full px-3 py-1.5 font-mono border border-[#E2E8F0] rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">Added High Incidents</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={scenario.additionalHighIncidents}
                    onChange={(e) =>
                      setScenario({ ...scenario, additionalHighIncidents: Math.max(0, Number(e.target.value)) })
                    }
                    className="w-full px-3 py-1.5 font-mono border border-[#E2E8F0] rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">Repeated Operational Failures</label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={scenario.repeatedOperationalFailures}
                    onChange={(e) =>
                      setScenario({ ...scenario, repeatedOperationalFailures: Math.max(0, Number(e.target.value)) })
                    }
                    className="w-full px-3 py-1.5 font-mono border border-[#E2E8F0] rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0F172A] mb-1">Simulated Avg Rating (1–5)</label>
                  <select
                    value={scenario.overrideAvgRating === null ? '' : String(scenario.overrideAvgRating)}
                    onChange={(e) =>
                      setScenario({
                        ...scenario,
                        overrideAvgRating: e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    className="w-full px-3 py-1.5 font-mono border border-[#E2E8F0] rounded-md bg-white"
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
                className="w-full py-2.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
              >
                {simLoading ? 'Simulating Scenario...' : 'Run Hypothetical Simulation'}
              </button>
            </div>

            {/* Simulator Results Comparison */}
            <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-5">
              {!simResult ? (
                <p className="text-xs text-[#64748B] py-12 text-center">
                  Select a vendor and run simulation to inspect hypothetical risk exposure.
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#E2E8F0]">
                    <div>
                      <p className="text-[11px] font-mono font-semibold text-[#1D4ED8] uppercase">
                        HYPOTHETICAL SIMULATION OUTPUT · NON-PERSISTENT
                      </p>
                      <h3 className="text-base font-bold text-[#0F172A] mt-0.5">{simResult.vendorName}</h3>
                    </div>
                    <div
                      className={`px-3 py-1 font-mono text-xs font-bold rounded border ${
                        simResult.scoreDelta > 0
                          ? 'bg-red-50 text-[#DC2626] border-red-200'
                          : simResult.scoreDelta < 0
                          ? 'bg-green-50 text-[#16A34A] border-green-200'
                          : 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]'
                      }`}
                    >
                      Projected Delta: {simResult.scoreDelta > 0 ? `+${simResult.scoreDelta}` : simResult.scoreDelta} pts
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md">
                      <p className="text-[11px] font-semibold uppercase text-[#64748B]">Actual Live Standing</p>
                      <div className="mt-2 flex items-center justify-between">
                        <span className="text-3xl font-bold font-mono text-[#0F172A] tabular-nums">
                          {simResult.current.riskScore}
                          <span className="text-xs font-normal text-[#64748B]">/100</span>
                        </span>
                        <StatusIndicator label={simResult.current.riskCategory} />
                      </div>
                    </div>

                    <div className="p-4 bg-blue-50/50 border border-blue-200 rounded-md">
                      <p className="text-[11px] font-semibold uppercase text-[#1D4ED8]">Simulated Hypothetical Score</p>
                      <div className="mt-2 flex items-center justify-between">
                        <span className="text-3xl font-bold font-mono text-[#0F172A] tabular-nums">
                          {simResult.simulated.riskScore}
                          <span className="text-xs font-normal text-[#64748B]">/100</span>
                        </span>
                        <StatusIndicator label={simResult.simulated.riskCategory} />
                      </div>
                      {simResult.categoryChanged && (
                        <p className="mt-1.5 text-[11px] font-semibold text-[#DC2626]">
                          Risk Tier Escalation: {simResult.current.riskCategory} → {simResult.simulated.riskCategory}
                        </p>
                      )}
                    </div>
                  </div>

                  {simResult.addedDrivers.length > 0 && (
                    <div>
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-[#64748B] mb-2">
                        Simulated Risk Drivers Applied
                      </h4>
                      <div className="flex flex-wrap gap-2">
                        {simResult.addedDrivers.map((d, idx) => (
                          <span
                            key={idx}
                            className="px-2.5 py-1 text-xs font-mono bg-amber-50 text-[#D97706] border border-amber-200 rounded"
                          >
                            {d}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-[#64748B] mb-2">
                      Simulated Explanation &amp; Preventive Mitigations
                    </h4>
                    <p className="text-xs text-[#0F172A] p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded">
                      {simResult.simulated.explanation}
                    </p>
                    <ul className="mt-3 space-y-1.5 text-xs text-[#64748B]">
                      {simResult.simulated.recommendations.map((r, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="font-mono text-[#1D4ED8] font-semibold">0{i + 1}.</span>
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0F172A]">Compliance &amp; Document Vault</h2>
          <p className="text-sm text-[#64748B]">
            {role === 'vendor'
              ? 'Upload certifications and licenses. Expiring or expired documents automatically impact your risk score.'
              : 'Inspect vendor compliance certifications, expiry dates, and download uploaded evidence files.'}
          </p>
        </div>

        {role === 'vendor' && (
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
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap cursor-pointer"
          >
            <FileUp className="w-4 h-4" />
            <span>Upload Document</span>
          </button>
        )}
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-[#DC2626]">{error}</div>}
      {feedback && (
        <div className="p-3 bg-green-50 border border-green-200 rounded-md text-xs text-[#16A34A]">{feedback}</div>
      )}

      {loading ? (
        <div className="h-48 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
      ) : docs.length === 0 ? (
        <EmptyState
          title="No compliance documents uploaded"
          description="Upload SOC2, ISO, insurance, or regulatory certificates to maintain Valid standing."
        />
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                  <th className="py-3 px-4">Document</th>
                  {role === 'company' && <th className="py-3 px-4">Vendor</th>}
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Upload Date</th>
                  <th className="py-3 px-4">Expiry Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-sm">
                {docs.map((d) => (
                  <tr key={d.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-[#0F172A]">{d.document_name}</div>
                      {d.original_filename && (
                        <div className="text-xs text-[#64748B] font-mono">{d.original_filename}</div>
                      )}
                      {d.notes && <div className="text-xs text-[#64748B] mt-0.5">{d.notes}</div>}
                    </td>
                    {role === 'company' && <td className="py-3.5 px-4 text-xs text-[#0F172A]">{d.vendor_name}</td>}
                    <td className="py-3.5 px-4 text-xs text-[#64748B]">{d.category}</td>
                    <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-[#64748B]">{d.upload_date}</td>
                    <td className="py-3.5 px-4 text-xs font-mono tabular-nums font-semibold text-[#0F172A]">
                      {d.expiry_date}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusIndicator label={d.status} />
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {d.file_path && (
                          <button
                            type="button"
                            onClick={() => downloadProtectedFile(`/api/compliance/${d.id}/download`, d.original_filename)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#0F172A] bg-[#F8FAFC] hover:bg-slate-100 border border-[#E2E8F0] rounded cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>File</span>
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
                              className="px-2.5 py-1 text-xs font-semibold text-[#0F172A] bg-[#F8FAFC] hover:bg-slate-100 border border-[#E2E8F0] rounded cursor-pointer"
                            >
                              Replace
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(d.id)}
                              className="p-1.5 text-[#DC2626] bg-red-50 hover:bg-red-100 rounded cursor-pointer"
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingDoc ? 'Update Compliance Document' : 'Upload Compliance Document'}
        subtitle="Supported file uploads: PDF, PNG, JPG, TXT, DOC, DOCX (max 8MB)."
      >
        <form onSubmit={handleSaveDoc} className="space-y-3.5 text-sm">
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Document Name</label>
            <input
              type="text"
              required
              value={docForm.document_name}
              onChange={(e) => setDocForm({ ...docForm, document_name: e.target.value })}
              placeholder="e.g., SOC2 Type II Report 2026"
              className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Category</label>
              <select
                value={docForm.category}
                onChange={(e) => setDocForm({ ...docForm, category: e.target.value })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md bg-white"
              >
                <option>Security &amp; Privacy</option>
                <option>Insurance</option>
                <option>Regulatory License</option>
                <option>Quality Assurance</option>
                <option>Tax &amp; Financial</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Expiry Date</label>
              <input
                type="date"
                required
                value={docForm.expiry_date}
                onChange={(e) => setDocForm({ ...docForm, expiry_date: e.target.value })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Attach File (Optional)</label>
            <input
              type="file"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full text-xs text-[#64748B] file:mr-3 file:py-1.5 file:px-3 file:rounded file:border file:border-[#E2E8F0] file:bg-[#F8FAFC] file:text-[#0F172A]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Notes</label>
            <textarea
              rows={2}
              value={docForm.notes}
              onChange={(e) => setDocForm({ ...docForm, notes: e.target.value })}
              className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
            >
              Save Document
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
    incident_date: new Date().toISOString().slice(0, 10),
    severity: 'Medium',
  });

  const [editingIncident, setEditingIncident] = useState<IncidentRecord | null>(null);
  const [editForm, setEditForm] = useState({
    status: 'Under Investigation',
    severity: 'Medium',
    resolution_details: '',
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
    try {
      await apiRequest('/api/incidents', {
        method: 'POST',
        body: JSON.stringify({
          ...reportForm,
          project_id: reportForm.project_id ? Number(reportForm.project_id) : null,
        }),
      });
      setReportModal(false);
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0F172A]">Incident Management</h2>
          <p className="text-sm text-[#64748B]">
            Track SLA breaches, security events, and operational escalations tied directly to vendor risk scoring.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="px-3 py-2 text-xs font-semibold border border-[#E2E8F0] rounded-md bg-white"
          >
            <option value="All">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>

          {role === 'company' && (
            <button
              type="button"
              onClick={() => setReportModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Report Incident</span>
            </button>
          )}
        </div>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-[#DC2626]">{error}</div>}
      {feedback && (
        <div className="p-3 bg-green-50 border border-green-200 rounded-md text-xs text-[#16A34A]">{feedback}</div>
      )}

      {loading ? (
        <div className="h-48 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
      ) : incidents.length === 0 ? (
        <EmptyState
          title="No incidents recorded"
          description="Operational incidents logged by companies appear here with severity tracking and resolution notes."
        />
      ) : (
        <div className="space-y-4">
          {incidents.map((inc) => (
            <div key={inc.id} className="bg-white border border-[#E2E8F0] rounded-lg p-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-xs text-[#64748B]">INC-{String(inc.id).padStart(4, '0')}</span>
                    <h3 className="text-base font-bold text-[#0F172A]">{inc.title}</h3>
                    <StatusIndicator label={inc.severity} />
                    <StatusIndicator label={inc.status} />
                  </div>
                  <p className="text-xs font-mono text-[#64748B] mt-1">
                    {role === 'company' ? `Vendor: ${inc.vendor_name}` : `Reported by: ${inc.company_name}`} · Date:{' '}
                    {inc.incident_date}
                    {inc.project_title ? ` · Project: ${inc.project_title}` : ''}
                  </p>
                  <p className="mt-3 text-sm text-[#0F172A]">{inc.description}</p>
                  {inc.resolution_details && (
                    <p className="mt-2.5 text-xs text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] rounded p-3">
                      <strong className="text-[#0F172A]">Resolution Notes:</strong> {inc.resolution_details}
                    </p>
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
                      });
                    }}
                    className="px-3.5 py-1.5 text-xs font-semibold text-[#0F172A] bg-[#F8FAFC] hover:bg-slate-100 border border-[#E2E8F0] rounded-md shrink-0 cursor-pointer"
                  >
                    Update Status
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
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Vendor Involved</label>
              <select
                value={reportForm.vendor_id}
                onChange={(e) => setReportForm({ ...reportForm, vendor_id: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md bg-white"
              >
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.vendor_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Related Project (Optional)</label>
              <select
                value={reportForm.project_id}
                onChange={(e) => setReportForm({ ...reportForm, project_id: e.target.value })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md bg-white"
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
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Severity</label>
              <select
                value={reportForm.severity}
                onChange={(e) => setReportForm({ ...reportForm, severity: e.target.value })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md bg-white"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Incident Date</label>
              <input
                type="date"
                required
                value={reportForm.incident_date}
                onChange={(e) => setReportForm({ ...reportForm, incident_date: e.target.value })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Incident Title</label>
            <input
              type="text"
              required
              value={reportForm.title}
              onChange={(e) => setReportForm({ ...reportForm, title: e.target.value })}
              className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Description</label>
            <textarea
              rows={3}
              required
              value={reportForm.description}
              onChange={(e) => setReportForm({ ...reportForm, description: e.target.value })}
              className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setReportModal(false)}
              className="px-4 py-2 text-xs font-semibold text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
            >
              Submit Incident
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
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Status</label>
              <select
                value={editForm.status}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md bg-white"
              >
                <option value="Open">Open</option>
                <option value="Under Investigation">Under Investigation</option>
                <option value="Resolved">Resolved</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Severity</label>
              <select
                value={editForm.severity}
                onChange={(e) => setEditForm({ ...editForm, severity: e.target.value })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md bg-white"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Resolution Details</label>
            <textarea
              rows={3}
              value={editForm.resolution_details}
              onChange={(e) => setEditForm({ ...editForm, resolution_details: e.target.value })}
              placeholder="Document remediation steps and root cause resolution..."
              className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setEditingIncident(null)}
              className="px-4 py-2 text-xs font-semibold text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
            >
              Save Update
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
