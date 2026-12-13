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
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { apiRequest, downloadProtectedFile } from '../../api.ts';
import type { UserRole, VendorIntelligencePayload, VendorProfile } from '../../types.ts';
import {
  ConfidenceTag,
  EmptyState,
  StarRatingDisplay,
  StatusIndicator,
  TerminalSectionHeader,
  formatCurrency,
  formatUtcTimestamp,
} from '../ui/Primitives.tsx';

type IntelSection =
  | 'overview'
  | 'compliance'
  | 'projects'
  | 'incidents'
  | 'contracts'
  | 'reviews_ca';

const TOOLTIP_STYLE = {
  backgroundColor: '#0D0D0D',
  border: '1px solid #262626',
  borderRadius: '0px',
  color: '#F5F5F5',
  fontSize: '11px',
  fontFamily: 'JetBrains Mono, monospace',
};

export default function VendorIntelligenceModule({
  role,
  selectedVendorId,
  myVendorId,
  onSelectVendor,
  onAddToCompare,
}: {
  role: UserRole;
  selectedVendorId: number | null;
  myVendorId: number | null;
  onSelectVendor: (vendorId: number) => void;
  onAddToCompare?: (vendorId: number) => void;
}) {
  const [vendors, setVendors] = useState<VendorProfile[]>([]);
  const [activeVendorId, setActiveVendorId] = useState<number | null>(
    role === 'vendor' ? myVendorId : selectedVendorId
  );
  const [intel, setIntel] = useState<VendorIntelligencePayload | null>(null);
  const [section, setSection] = useState<IntelSection>('overview');
  const [loading, setLoading] = useState(true);
  const [recalcLoading, setRecalcLoading] = useState(false);
  const [exporting, setExporting] = useState<'pdf' | 'csv' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (role === 'vendor') {
      if (myVendorId) setActiveVendorId(myVendorId);
      return;
    }
    apiRequest<VendorProfile[]>('/api/vendors?sort=risk_desc')
      .then((rows) => {
        setVendors(rows);
        if (selectedVendorId && rows.some((r) => r.id === selectedVendorId)) {
          setActiveVendorId(selectedVendorId);
        } else if (!activeVendorId && rows.length > 0) {
          setActiveVendorId(rows[0].id);
          onSelectVendor(rows[0].id);
        }
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load vendor list.'));
  }, [role, myVendorId, selectedVendorId]);

  async function loadIntelligence(targetId: number | null) {
    if (!targetId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const payload = await apiRequest<VendorIntelligencePayload>(`/api/vendors/${targetId}/intelligence`);
      setIntel(payload);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load vendor intelligence profile.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadIntelligence(activeVendorId);
  }, [activeVendorId]);

  async function handleRecalculate() {
    if (!activeVendorId) return;
    setRecalcLoading(true);
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(`/api/risk-assessments/${activeVendorId}/recalculate`, { method: 'POST' });
      setFeedback('Risk score and data quality metrics recalculated and logged.');
      await loadIntelligence(activeVendorId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Recalculation failed.');
    } finally {
      setRecalcLoading(false);
    }
  }

  async function handleExport(format: 'pdf' | 'csv') {
    if (!activeVendorId || !intel) return;
    setExporting(format);
    setError(null);
    setFeedback(null);
    try {
      const slug = intel.vendor.vendor_name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32);
      await downloadProtectedFile(
        `/api/reports/vendor/${activeVendorId}?format=${format}`,
        `vendorpulse-${slug}-report.${format}`
      );
      setFeedback(`Exported ${format.toUpperCase()} dossier and recorded audit log entry.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : `Failed to export ${format.toUpperCase()} report.`);
    } finally {
      setExporting(null);
    }
  }

  const timelineChartData = intel
    ? [...intel.riskHistory].reverse().map((h) => ({
        date: h.recorded_at.slice(0, 10),
        score: h.risk_score,
      }))
    : [];

  return (
    <div className="space-y-6">
      <TerminalSectionHeader
        prefix={role === 'company' ? '> COMPANY // VENDOR_INTELLIGENCE' : '> VENDOR // INTELLIGENCE_PROFILE'}
        title="[01] UNIFIED VENDOR INTELLIGENCE DOSSIER"
        subtitle="Consolidated supplier risk posture, assessment confidence, data completeness, compliance status, delivery track record, and exportable reports."
        actions={
          role === 'company' ? (
            <>
              {vendors.length > 0 && (
                <select
                  value={activeVendorId ?? ''}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    setActiveVendorId(id);
                    onSelectVendor(id);
                  }}
                  aria-label="Select vendor"
                  className="px-3 py-2 font-mono text-xs bg-[#0D0D0D] border border-[#262626] text-[#F5F5F5]"
                >
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.vendor_name} ({v.risk_score ?? 0}/100)
                    </option>
                  ))}
                </select>
              )}
              {activeVendorId && onAddToCompare && (
                <button
                  type="button"
                  onClick={() => onAddToCompare(activeVendorId)}
                  className="px-3 py-2 font-mono text-xs font-semibold text-[#F5F5F5] bg-[#0D0D0D] hover:bg-[#171717] border border-[#262626] cursor-pointer"
                >
                  ADD TO COMPARE
                </button>
              )}
              <button
                type="button"
                disabled={exporting !== null || !intel}
                onClick={() => handleExport('csv')}
                className="inline-flex items-center gap-1.5 px-3 py-2 font-mono text-xs font-semibold text-[#F5F5F5] bg-[#0D0D0D] hover:bg-[#171717] border border-[#262626] disabled:opacity-50 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#22C55E]" />
                <span>{exporting === 'csv' ? 'EXPORTING...' : 'EXPORT CSV'}</span>
              </button>
              <button
                type="button"
                disabled={exporting !== null || !intel}
                onClick={() => handleExport('pdf')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exporting === 'pdf' ? 'GENERATING PDF...' : 'EXPORT PDF REPORT'}</span>
              </button>
            </>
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
        <div className="space-y-4">
          <div className="h-32 bg-[#0D0D0D] border border-[#262626] animate-pulse" />
          <div className="h-64 bg-[#0D0D0D] border border-[#262626] animate-pulse" />
        </div>
      ) : !intel ? (
        <EmptyState
          title="No vendor selected"
          description="Select an authorized vendor profile to inspect consolidated risk, compliance, delivery, and financial intelligence."
        />
      ) : (
        <>
          {/* Top Intelligence Summary Strip */}
          <div className="bg-[#0D0D0D] border border-[#262626] p-5 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="font-mono text-xl font-bold text-[#F5F5F5]">{intel.vendor.vendor_name}</h3>
                  <StatusIndicator label={intel.vendor.risk_category || 'Low Risk'} />
                  <ConfidenceTag confidence={intel.dataQuality.assessmentConfidence} />
                  {intel.vendor.is_demo === 1 && (
                    <span className="font-mono text-[11px] text-[#71717A]">[DEMO_RECORD]</span>
                  )}
                </div>
                <p className="font-mono text-xs text-[#A1A1AA] mt-1">
                  {intel.vendor.business_category} · {intel.vendor.location || 'Global'} ·{' '}
                  {intel.vendor.years_experience} YRS EXP · CONTACT: {intel.vendor.contact_name} (
                  {intel.vendor.contact_email})
                </p>
                <p className="text-xs text-[#A1A1AA] mt-2 max-w-3xl leading-relaxed">
                  {intel.vendor.description || intel.vendor.services_offered || 'No vendor overview provided.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <div className="p-3 bg-[#050505] border border-[#262626] text-right">
                  <p className="font-mono text-[10px] text-[#A1A1AA]">RISK_SCORE</p>
                  <p className="font-mono text-2xl font-bold text-[#F5F5F5] tabular-nums">
                    {intel.vendor.risk_score ?? 0}
                    <span className="text-xs text-[#71717A]">/100</span>
                  </p>
                </div>
                <div className="p-3 bg-[#050505] border border-[#262626] text-right">
                  <p className="font-mono text-[10px] text-[#A1A1AA]">DATA_COMPLETENESS</p>
                  <p
                    className={`font-mono text-2xl font-bold tabular-nums ${
                      intel.dataQuality.dataCompletenessPercent >= 75
                        ? 'text-[#22C55E]'
                        : intel.dataQuality.dataCompletenessPercent >= 45
                        ? 'text-[#F59E0B]'
                        : 'text-[#EF4444]'
                    }`}
                  >
                    {intel.dataQuality.dataCompletenessPercent}%
                  </p>
                </div>
                <button
                  type="button"
                  disabled={recalcLoading}
                  onClick={handleRecalculate}
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 font-mono text-xs font-semibold text-[#F5F5F5] bg-[#050505] hover:bg-[#171717] border border-[#262626] cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${recalcLoading ? 'animate-spin' : ''}`} />
                  <span>RECALCULATE</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5 pt-4 border-t border-[#262626] font-mono text-xs">
              <div className="p-2.5 bg-[#050505] border border-[#262626]">
                <p className="text-[10px] text-[#A1A1AA]">COMPLETED_PROJECTS</p>
                <p className="text-base font-bold text-[#F5F5F5] mt-0.5 tabular-nums">
                  {intel.dataQuality.completedProjectsCount} / {intel.dataQuality.totalProjectsCount}
                </p>
              </div>
              <div className="p-2.5 bg-[#050505] border border-[#262626]">
                <p className="text-[10px] text-[#A1A1AA]">VERIFIED_COMPLIANCE</p>
                <p className="text-base font-bold text-[#22C55E] mt-0.5 tabular-nums">
                  {intel.dataQuality.verifiedComplianceDocsCount} / {intel.dataQuality.complianceDocsCount}
                </p>
              </div>
              <div className="p-2.5 bg-[#050505] border border-[#262626]">
                <p className="text-[10px] text-[#A1A1AA]">REVIEWS_CONSIDERED</p>
                <p className="text-base font-bold text-[#F5F5F5] mt-0.5 tabular-nums">
                  {intel.dataQuality.reviewsConsideredCount}{' '}
                  <span className="text-xs text-[#F59E0B]">
                    ({intel.vendor.avg_rating ? Number(intel.vendor.avg_rating).toFixed(1) : '—'}★)
                  </span>
                </p>
              </div>
              <div className="p-2.5 bg-[#050505] border border-[#262626]">
                <p className="text-[10px] text-[#A1A1AA]">INCIDENTS_TRACKED</p>
                <p className="text-base font-bold text-[#F5F5F5] mt-0.5 tabular-nums">
                  {intel.dataQuality.incidentsConsideredCount}
                </p>
              </div>
              <div className="p-2.5 bg-[#050505] border border-[#262626]">
                <p className="text-[10px] text-[#A1A1AA]">CONTRACTS</p>
                <p className="text-base font-bold text-[#F5F5F5] mt-0.5 tabular-nums">{intel.contracts.length}</p>
              </div>
              <div className="p-2.5 bg-[#050505] border border-[#262626]">
                <p className="text-[10px] text-[#A1A1AA]">LAST_RISK_CALC_UTC</p>
                <p className="text-[11px] font-bold text-[#F5F5F5] mt-1 tabular-nums">
                  {formatUtcTimestamp(intel.dataQuality.lastCalculatedAt)}
                </p>
              </div>
            </div>

            {intel.dataQuality.missingOrOutdatedInfo.length > 0 && (
              <div className="p-3.5 bg-[#F59E0B]/10 border border-[#F59E0B]/50 space-y-1.5">
                <div className="flex items-center gap-2 font-mono text-xs font-bold text-[#F59E0B]">
                  <AlertTriangle className="w-4 h-4" />
                  <span>[DATA_QUALITY_NOTICE] MISSING OR OUTDATED EVIDENCE DETECTED</span>
                </div>
                <ul className="text-xs text-[#F5F5F5] space-y-1 pl-6 list-disc">
                  {intel.dataQuality.missingOrOutdatedInfo.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Section Switcher Tabs */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0D0D0D] border border-[#262626]">
            {[
              { id: 'overview', label: '[01] RISK_AND_TIMELINE' },
              { id: 'compliance', label: `[02] COMPLIANCE (${intel.compliance.length})` },
              { id: 'projects', label: `[03] PROJECTS (${intel.projects.length})` },
              { id: 'incidents', label: `[04] INCIDENTS (${intel.incidents.length})` },
              { id: 'contracts', label: `[05] CONTRACTS_PAYMENTS (${intel.contracts.length})` },
              { id: 'reviews_ca', label: `[06] REVIEWS_REMEDIATION (${intel.reviews.length}/${intel.correctiveActions.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSection(t.id as IntelSection)}
                className={`px-3 py-1.5 font-mono text-xs font-bold transition-colors cursor-pointer ${
                  section === t.id ? 'bg-[#22C55E] text-black' : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* TAB 1: RISK OVERVIEW & TIMELINE */}
          {section === 'overview' && (
            <div className="space-y-5">
              <div className="grid lg:grid-cols-2 gap-5">
                <div className="bg-[#0D0D0D] border border-[#262626] p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-[#262626] pb-2.5">
                    <h4 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">
                      RISK ASSESSMENT SUMMARY
                    </h4>
                    <StatusIndicator label={intel.vendor.risk_category || 'Low Risk'} />
                  </div>
                  <p className="text-xs text-[#F5F5F5] p-3 bg-[#050505] border border-[#262626] leading-relaxed">
                    {intel.vendor.risk_explanation || intel.vendor.explanation}
                  </p>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <p className="font-mono text-[11px] font-bold text-[#EF4444] mb-2">
                        [RISK_INCREASING_FACTORS] ({intel.dataQuality.negativeFactors.length})
                      </p>
                      {intel.dataQuality.negativeFactors.length === 0 ? (
                        <p className="text-xs text-[#A1A1AA] font-mono">NONE DETECTED</p>
                      ) : (
                        <ul className="space-y-2 text-xs">
                          {intel.dataQuality.negativeFactors.map((f, idx) => (
                            <li key={idx} className="p-2.5 bg-[#050505] border border-[#262626]">
                              <div className="flex justify-between gap-2 font-mono font-bold">
                                <span className="text-[#F5F5F5]">{f.label}</span>
                                <span className="text-[#EF4444]">+{f.impact}</span>
                              </div>
                              <p className="text-[#A1A1AA] mt-1">{f.detail}</p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div>
                      <p className="font-mono text-[11px] font-bold text-[#22C55E] mb-2">
                        [POSITIVE_STABILITY_SIGNALS] ({intel.dataQuality.positiveFactors.length})
                      </p>
                      {intel.dataQuality.positiveFactors.length === 0 ? (
                        <p className="text-xs text-[#A1A1AA] font-mono">NO POSITIVE SIGNALS RECORDED</p>
                      ) : (
                        <ul className="space-y-2 text-xs">
                          {intel.dataQuality.positiveFactors.map((f, idx) => (
                            <li key={idx} className="p-2.5 bg-[#050505] border border-[#262626]">
                              <div className="flex justify-between gap-2 font-mono font-bold">
                                <span className="text-[#F5F5F5]">{f.label}</span>
                                <span className="text-[#22C55E]">{f.impact}</span>
                              </div>
                              <p className="text-[#A1A1AA] mt-1">{f.detail}</p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>

                <div className="bg-[#0D0D0D] border border-[#262626] p-5 space-y-4">
                  <div className="border-b border-[#262626] pb-2.5 flex items-center justify-between">
                    <h4 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">
                      HISTORICAL RISK TIMELINE
                    </h4>
                    <span className="font-mono text-[11px] text-[#A1A1AA]">
                      {intel.riskHistory.length} SNAPSHOTS
                    </span>
                  </div>
                  {timelineChartData.length === 0 ? (
                    <p className="text-xs text-[#A1A1AA] py-12 text-center font-mono">
                      NO HISTORICAL SNAPSHOTS RECORDED
                    </p>
                  ) : (
                    <div className="h-44">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={timelineChartData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
                          <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#A1A1AA', fontFamily: 'JetBrains Mono' }} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#A1A1AA', fontFamily: 'JetBrains Mono' }} />
                          <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => `${Number(v ?? 0)} / 100`} />
                          <Area type="monotone" dataKey="score" stroke="#22C55E" strokeWidth={2} fill="#22C55E" fillOpacity={0.12} />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  <div className="border border-[#262626] divide-y divide-[#262626] max-h-56 overflow-y-auto">
                    {intel.riskHistory.map((h) => (
                      <div key={h.id} className="px-3 py-2 text-xs flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold text-[#F5F5F5]">{h.trigger_event}</p>
                          <p className="font-mono text-[10px] text-[#71717A]">{formatUtcTimestamp(h.recorded_at)}</p>
                        </div>
                        <div className="text-right font-mono shrink-0">
                          <span className="font-bold text-[#F5F5F5]">{h.risk_score}/100</span>{' '}
                          <span
                            className={
                              h.score_delta > 0
                                ? 'text-[#EF4444]'
                                : h.score_delta < 0
                                ? 'text-[#22C55E]'
                                : 'text-[#A1A1AA]'
                            }
                          >
                            ({h.score_delta > 0 ? `+${h.score_delta}` : h.score_delta})
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="bg-[#0D0D0D] border border-[#262626] p-5">
                <h4 className="font-mono text-xs font-bold uppercase text-[#F5F5F5] mb-3">
                  [MITIGATION_PLAYBOOK] RECOMMENDED ACTIONS
                </h4>
                <div className="grid md:grid-cols-2 gap-3 text-xs">
                  {(intel.vendor.recommendations || []).map((rec, i) => (
                    <div key={i} className="p-3 bg-[#050505] border border-[#262626] flex items-start gap-2.5">
                      <span className="font-mono font-bold text-[#22C55E]">0{i + 1}.</span>
                      <span className="text-[#F5F5F5]">{rec}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: COMPLIANCE */}
          {section === 'compliance' && (
            <div className="bg-[#0D0D0D] border border-[#262626] overflow-hidden">
              {intel.compliance.length === 0 ? (
                <div className="p-8 text-center font-mono text-xs text-[#EF4444]">
                  [MISSING_EVIDENCE] NO COMPLIANCE DOCUMENTS UPLOADED FOR THIS VENDOR.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#050505] border-b border-[#262626] font-mono text-[11px] uppercase text-[#A1A1AA]">
                        <th className="py-3 px-4">Document</th>
                        <th className="py-3 px-4">Category</th>
                        <th className="py-3 px-4">Expiry</th>
                        <th className="py-3 px-4">Validity</th>
                        <th className="py-3 px-4">Company Review</th>
                        <th className="py-3 px-4">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#262626] text-xs">
                      {intel.compliance.map((doc) => (
                        <tr key={doc.id} className="hover:bg-[#171717]">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-[#F5F5F5]">{doc.document_name}</div>
                            {doc.original_filename && (
                              <div className="font-mono text-[11px] text-[#71717A]">{doc.original_filename}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-[#A1A1AA]">{doc.category}</td>
                          <td className="py-3 px-4 font-mono text-[#F5F5F5]">{doc.expiry_date}</td>
                          <td className="py-3 px-4">
                            <StatusIndicator label={doc.status} />
                          </td>
                          <td className="py-3 px-4">
                            <StatusIndicator label={doc.review_status || 'Pending Review'} />
                          </td>
                          <td className="py-3 px-4 text-[#A1A1AA]">
                            {doc.review_notes || doc.notes || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: PROJECTS & MILESTONES */}
          {section === 'projects' && (
            <div className="space-y-4">
              {intel.projects.length === 0 ? (
                <EmptyState
                  title="No project engagements recorded"
                  description="Completed and in-flight projects for this organization appear here once approved."
                />
              ) : (
                intel.projects.map((p) => (
                  <div key={p.id} className="bg-[#0D0D0D] border border-[#262626] p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="font-mono text-sm font-bold text-[#F5F5F5]">{p.title}</h4>
                          <StatusIndicator label={p.status} />
                        </div>
                        <p className="font-mono text-[11px] text-[#A1A1AA] mt-0.5">
                          START {p.start_date} · DEADLINE {p.deadline} · PROGRESS {p.progress_percent}%
                        </p>
                      </div>
                      <span className="font-mono text-xs text-[#A1A1AA]">{p.company_name}</span>
                    </div>
                    {p.delay_reason && (
                      <div className="p-2.5 bg-[#EF4444]/10 border border-[#EF4444]/40 text-xs text-[#EF4444]">
                        <strong>Delay Reason:</strong> {p.delay_reason}
                      </div>
                    )}
                    <div className="grid sm:grid-cols-2 gap-2 pt-2 border-t border-[#262626]">
                      {p.milestones.map((ms) => (
                        <div key={ms.id} className="p-2.5 bg-[#050505] border border-[#262626] text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className={ms.is_completed ? 'text-[#22C55E] font-semibold' : 'text-[#F5F5F5] font-semibold'}>
                              {ms.is_completed ? '[DONE]' : '[OPEN]'} {ms.title}
                            </span>
                            <span className="font-mono text-[11px] text-[#A1A1AA]">{ms.due_date}</span>
                          </div>
                          {ms.completion_evidence && (
                            <p className="text-[11px] text-[#22C55E] mt-1">Evidence: {ms.completion_evidence}</p>
                          )}
                          {ms.delay_reason && (
                            <p className="text-[11px] text-[#F59E0B] mt-1">Delay Note: {ms.delay_reason}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 4: INCIDENTS */}
          {section === 'incidents' && (
            <div className="space-y-3">
              {intel.incidents.length === 0 ? (
                <div className="bg-[#0D0D0D] border border-[#262626] p-8 text-center font-mono text-xs text-[#22C55E]">
                  <CheckCircle2 className="w-5 h-5 mx-auto mb-2" />
                  [CLEAN_RECORD] ZERO INCIDENTS LOGGED FOR THIS VENDOR.
                </div>
              ) : (
                intel.incidents.map((inc) => (
                  <div key={inc.id} className="bg-[#0D0D0D] border border-[#262626] p-5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-[#A1A1AA]">INC-{String(inc.id).padStart(4, '0')}</span>
                        <h4 className="font-mono text-sm font-bold text-[#F5F5F5]">{inc.title}</h4>
                        <StatusIndicator label={inc.severity} />
                        <StatusIndicator label={inc.status} />
                      </div>
                      <span className="font-mono text-xs text-[#A1A1AA]">{inc.incident_date}</span>
                    </div>
                    <p className="text-xs text-[#A1A1AA]">{inc.description}</p>
                    {(inc.root_cause || inc.resolution_details || inc.resolution_evidence) && (
                      <div className="grid md:grid-cols-3 gap-2.5 pt-2 text-xs">
                        {inc.root_cause && (
                          <div className="p-2.5 bg-[#050505] border border-[#262626]">
                            <p className="font-mono text-[10px] text-[#F59E0B]">ROOT_CAUSE</p>
                            <p className="text-[#F5F5F5] mt-1">{inc.root_cause}</p>
                          </div>
                        )}
                        {inc.resolution_details && (
                          <div className="p-2.5 bg-[#050505] border border-[#262626]">
                            <p className="font-mono text-[10px] text-[#22C55E]">RESOLUTION_NOTES</p>
                            <p className="text-[#F5F5F5] mt-1">{inc.resolution_details}</p>
                          </div>
                        )}
                        {inc.resolution_evidence && (
                          <div className="p-2.5 bg-[#050505] border border-[#262626]">
                            <p className="font-mono text-[10px] text-[#22C55E]">RESOLUTION_EVIDENCE</p>
                            <p className="text-[#F5F5F5] mt-1">{inc.resolution_evidence}</p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 5: CONTRACTS & PAYMENTS */}
          {section === 'contracts' && (
            <div className="grid lg:grid-cols-2 gap-5">
              <div className="bg-[#0D0D0D] border border-[#262626] p-5 space-y-3">
                <h4 className="font-mono text-xs font-bold uppercase text-[#F5F5F5] border-b border-[#262626] pb-2">
                  [CONTRACTS] ({intel.contracts.length})
                </h4>
                {intel.contracts.length === 0 ? (
                  <p className="text-xs text-[#A1A1AA] font-mono">NO CONTRACTS ISSUED.</p>
                ) : (
                  <div className="space-y-3">
                    {intel.contracts.map((c) => (
                      <div key={c.id} className="p-3.5 bg-[#050505] border border-[#262626] space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-[#F5F5F5]">{c.contract_code}</span>
                          <div className="flex items-center gap-1.5">
                            <StatusIndicator label={c.status} />
                            <StatusIndicator label={c.payment_status} />
                          </div>
                        </div>
                        <p className="font-semibold text-[#F5F5F5]">{c.title}</p>
                        <p className="font-mono text-[11px] text-[#A1A1AA]">
                          {c.start_date} &rarr; {c.end_date} · TOTAL {formatCurrency(c.total_amount)} · PAID{' '}
                          {formatCurrency(c.total_paid)} · RENEWALS: {c.renewal_count || 0}
                        </p>
                        {c.upcoming_obligations && (
                          <p className="text-[11px] text-[#F59E0B]">Obligations: {c.upcoming_obligations}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-[#0D0D0D] border border-[#262626] p-5 space-y-3">
                <h4 className="font-mono text-xs font-bold uppercase text-[#F5F5F5] border-b border-[#262626] pb-2">
                  [PAYMENTS_HISTORY] ({intel.payments.length})
                </h4>
                {intel.payments.length === 0 ? (
                  <p className="text-xs text-[#A1A1AA] font-mono">NO PAYMENTS RECORDED.</p>
                ) : (
                  <div className="divide-y divide-[#262626] border border-[#262626]">
                    {intel.payments.map((p) => (
                      <div key={p.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <p className="font-mono font-semibold text-[#F5F5F5]">
                            {p.contract_code} · {p.payment_method}
                          </p>
                          <p className="text-[11px] text-[#A1A1AA]">
                            {p.payment_date} · Ref: {p.reference_no || '—'}
                          </p>
                        </div>
                        <span className="font-mono font-bold text-[#22C55E] tabular-nums">
                          {formatCurrency(p.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 6: REVIEWS & CORRECTIVE ACTIONS */}
          {section === 'reviews_ca' && (
            <div className="grid lg:grid-cols-2 gap-5">
              <div className="bg-[#0D0D0D] border border-[#262626] p-5 space-y-3">
                <h4 className="font-mono text-xs font-bold uppercase text-[#F5F5F5] border-b border-[#262626] pb-2">
                  [PERFORMANCE_REVIEWS] ({intel.reviews.length})
                </h4>
                {intel.reviews.length === 0 ? (
                  <p className="text-xs text-[#A1A1AA] font-mono">NO VERIFIED REVIEWS ON RECORD.</p>
                ) : (
                  <div className="space-y-2.5">
                    {intel.reviews.map((r) => (
                      <div key={r.id} className="p-3 bg-[#050505] border border-[#262626] text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#F5F5F5]">
                            {r.reviewer_role === 'company' ? r.company_name : intel.vendor.vendor_name} ·{' '}
                            {r.project_title}
                          </span>
                          <StarRatingDisplay rating={r.rating} size={12} />
                        </div>
                        <p className="text-[#A1A1AA]">{r.feedback}</p>
                        <p className="font-mono text-[10px] text-[#71717A]">{r.created_at.slice(0, 10)}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-[#0D0D0D] border border-[#262626] p-5 space-y-3">
                <h4 className="font-mono text-xs font-bold uppercase text-[#F5F5F5] border-b border-[#262626] pb-2">
                  [CORRECTIVE_ACTIONS] ({intel.correctiveActions.length})
                </h4>
                {intel.correctiveActions.length === 0 ? (
                  <p className="text-xs text-[#A1A1AA] font-mono">NO CORRECTIVE ACTIONS ASSIGNED.</p>
                ) : (
                  <div className="space-y-2.5">
                    {intel.correctiveActions.map((ca) => (
                      <div key={ca.id} className="p-3 bg-[#050505] border border-[#262626] text-xs space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-bold text-[#F5F5F5]">
                            CA-{String(ca.id).padStart(4, '0')} · {ca.title}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <StatusIndicator label={ca.priority} />
                            <StatusIndicator label={ca.status} />
                          </div>
                        </div>
                        <p className="text-[#A1A1AA]">{ca.description}</p>
                        <p className="font-mono text-[11px] text-[#71717A]">
                          FACTOR: {ca.related_risk_factor} · DUE: {ca.due_date}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
