import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowUpRight, Check, Scale } from 'lucide-react';
import { apiRequest } from '../../api.ts';
import type { VendorComparisonResponse, VendorProfile } from '../../types.ts';
import {
  ConfidenceTag,
  EmptyState,
  StarRatingDisplay,
  StatusIndicator,
  TerminalSectionHeader,
  formatCurrency,
} from '../ui/Primitives.tsx';

type MetricFocus = 'all' | 'risk' | 'compliance' | 'delivery';

export default function VendorComparisonModule({
  initialVendorIds = [],
  onOpenIntelligence,
}: {
  initialVendorIds?: number[];
  onOpenIntelligence: (vendorId: number) => void;
}) {
  const [vendors, setVendors] = useState<VendorProfile[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>(initialVendorIds);
  const [comparison, setComparison] = useState<VendorComparisonResponse | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'none' | 'risk_asc' | 'risk_desc' | 'completeness_desc' | 'rating_desc'>('none');
  const [focus, setFocus] = useState<MetricFocus>('all');
  const [loading, setLoading] = useState(true);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<VendorProfile[]>('/api/vendors?sort=name')
      .then((rows) => {
        setVendors(rows);
        if (selectedIds.length === 0 && rows.length >= 2) {
          setSelectedIds(rows.slice(0, Math.min(3, rows.length)).map((r) => r.id));
        } else if (selectedIds.length === 0 && rows.length === 1) {
          setSelectedIds([rows[0].id]);
        }
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load accessible vendors.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (selectedIds.length === 0) {
      setComparison(null);
      return;
    }
    setComparing(true);
    setError(null);
    apiRequest<VendorComparisonResponse>(`/api/vendors/compare?ids=${selectedIds.join(',')}`)
      .then(setComparison)
      .catch((e) => setError(e instanceof Error ? e.message : 'Comparison query failed.'))
      .finally(() => setComparing(false));
  }, [selectedIds]);

  function toggleVendor(id: number) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= 5) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  }

  const filteredVendors = useMemo(() => {
    if (categoryFilter === 'All') return vendors;
    return vendors.filter((v) => v.business_category === categoryFilter);
  }, [vendors, categoryFilter]);

  const displayedCompared = useMemo(() => {
    if (!comparison) return [];
    const list = [...comparison.vendors];
    if (sortBy === 'risk_asc') list.sort((a, b) => a.riskScore - b.riskScore);
    if (sortBy === 'risk_desc') list.sort((a, b) => b.riskScore - a.riskScore);
    if (sortBy === 'completeness_desc')
      list.sort((a, b) => b.dataQuality.dataCompletenessPercent - a.dataQuality.dataCompletenessPercent);
    if (sortBy === 'rating_desc') list.sort((a, b) => b.reviewMetrics.avgRating - a.reviewMetrics.avgRating);
    return list;
  }, [comparison, sortBy]);

  const minRisk = displayedCompared.length > 0 ? Math.min(...displayedCompared.map((v) => v.riskScore)) : 0;
  const maxRisk = displayedCompared.length > 0 ? Math.max(...displayedCompared.map((v) => v.riskScore)) : 0;
  const hasRiskSpread = displayedCompared.length >= 2 && maxRisk - minRisk >= 10;

  return (
    <div className="space-y-6">
      <TerminalSectionHeader
        prefix="> COMPANY // VENDOR_COMPARISON"
        title="[02] MULTI-VENDOR SIDE-BY-SIDE COMPARISON WORKSPACE"
        subtitle="Evaluate 2 to 5 scoped suppliers simultaneously across risk trajectory, data confidence, compliance verification, project delivery, incidents, and contract exposure. Decisions remain human-owned—insufficient data is flagged explicitly."
      />

      {/* Vendor Multi-Selector + Controls */}
      <div className="bg-[#0D0D0D] border border-[#262626] p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#262626] pb-3">
          <div className="flex items-center gap-2 font-mono text-xs font-bold text-[#F5F5F5]">
            <Scale className="w-4 h-4 text-[#22C55E]" />
            <span>SELECT VENDORS TO COMPARE ({selectedIds.length}/5 SELECTED)</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-2.5 py-1.5 font-mono text-xs bg-[#050505] border border-[#262626] text-[#F5F5F5]"
            >
              <option value="All">ALL CATEGORIES</option>
              <option value="Cybersecurity & Cloud">Cybersecurity &amp; Cloud</option>
              <option value="Logistics & Supply Chain">Logistics &amp; Supply Chain</option>
              <option value="Hardware & IoT">Hardware &amp; IoT</option>
              <option value="Enterprise Software">Enterprise Software</option>
              <option value="Compliance & Audit">Compliance &amp; Audit</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="px-2.5 py-1.5 font-mono text-xs bg-[#050505] border border-[#262626] text-[#F5F5F5]"
            >
              <option value="none">ORDER: SELECTION</option>
              <option value="risk_asc">SORT: LOWEST RISK SCORE</option>
              <option value="risk_desc">SORT: HIGHEST RISK SCORE</option>
              <option value="completeness_desc">SORT: HIGHEST DATA COMPLETENESS</option>
              <option value="rating_desc">SORT: TOP PERFORMANCE RATING</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="h-16 bg-[#050505] border border-[#262626] animate-pulse" />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {filteredVendors.map((v) => {
              const checked = selectedIds.includes(v.id);
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => toggleVendor(v.id)}
                  className={`p-2.5 text-left border transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                    checked
                      ? 'bg-[#22C55E]/10 border-[#22C55E] text-[#F5F5F5]'
                      : 'bg-[#050505] border-[#262626] text-[#A1A1AA] hover:text-[#F5F5F5]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-bold truncate">{v.vendor_name}</p>
                    <p className="font-mono text-[10px] text-[#71717A] truncate">
                      SCORE {v.risk_score ?? 0}/100 · {v.data_completeness_percent ?? 0}% DATA
                    </p>
                  </div>
                  <span
                    className={`w-4 h-4 border flex items-center justify-center shrink-0 ${
                      checked ? 'bg-[#22C55E] border-[#22C55E] text-black' : 'border-[#52525B]'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3" />}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#262626]">
          <div className="flex flex-wrap items-center gap-1 bg-[#050505] border border-[#262626] p-1">
            {[
              { id: 'all', label: 'ALL DIMENSIONS' },
              { id: 'risk', label: 'RISK & DATA QUALITY' },
              { id: 'compliance', label: 'COMPLIANCE & INCIDENTS' },
              { id: 'delivery', label: 'PROJECTS & CONTRACTS' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFocus(f.id as MetricFocus)}
                className={`px-2.5 py-1 font-mono text-[11px] font-bold cursor-pointer ${
                  focus === f.id ? 'bg-[#22C55E] text-black' : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {hasRiskSpread && (
            <span className="font-mono text-[11px] text-[#F59E0B]">
              [DIFFERENCE_ALERT] RISK SCORE SPREAD ACROSS SELECTION: {maxRisk - minRisk} PTS ({minRisk} vs {maxRisk})
            </span>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 bg-[#EF4444]/10 border border-[#EF4444]/50 font-mono text-xs text-[#EF4444]">
          [ERROR] {error}
        </div>
      )}

      {comparing ? (
        <div className="h-72 bg-[#0D0D0D] border border-[#262626] animate-pulse" />
      ) : displayedCompared.length === 0 ? (
        <EmptyState
          title="Select at least one vendor"
          description="Pick 2 to 5 vendors above to inspect a structured side-by-side intelligence comparison."
        />
      ) : (
        <>
          {/* Side-by-Side Comparison Matrix */}
          <div className="bg-[#0D0D0D] border border-[#262626] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#050505] border-b border-[#262626]">
                    <th className="py-3.5 px-4 font-mono text-[11px] uppercase text-[#A1A1AA] w-56 align-top">
                      COMPARISON_DIMENSION
                    </th>
                    {displayedCompared.map((v) => (
                      <th key={v.vendorId} className="py-3.5 px-4 border-l border-[#262626] min-w-[220px] align-top">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <button
                              type="button"
                              onClick={() => onOpenIntelligence(v.vendorId)}
                              className="font-mono text-sm font-bold text-[#F5F5F5] hover:text-[#22C55E] inline-flex items-center gap-1 text-left cursor-pointer"
                            >
                              <span>{v.vendorName}</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                            <p className="font-mono text-[10px] text-[#A1A1AA] mt-0.5">{v.businessCategory}</p>
                          </div>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#262626] text-xs">
                  {(focus === 'all' || focus === 'risk') && (
                    <>
                      <tr className="hover:bg-[#171717]">
                        <td className="py-3 px-4 font-mono text-[11px] text-[#A1A1AA]">CURRENT_RISK_SCORE</td>
                        {displayedCompared.map((v) => {
                          const isLowest = displayedCompared.length > 1 && v.riskScore === minRisk && maxRisk > minRisk;
                          const isHighest = displayedCompared.length > 1 && v.riskScore === maxRisk && maxRisk > minRisk;
                          return (
                            <td key={v.vendorId} className="py-3 px-4 border-l border-[#262626]">
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`font-mono text-lg font-bold tabular-nums ${
                                    isHighest ? 'text-[#EF4444]' : isLowest ? 'text-[#22C55E]' : 'text-[#F5F5F5]'
                                  }`}
                                >
                                  {v.riskScore}/100
                                </span>
                                <StatusIndicator label={v.riskCategory} />
                              </div>
                            </td>
                          );
                        })}
                      </tr>

                      <tr className="hover:bg-[#171717]">
                        <td className="py-3 px-4 font-mono text-[11px] text-[#A1A1AA]">CONFIDENCE &amp; DATA_QUALITY</td>
                        {displayedCompared.map((v) => (
                          <td key={v.vendorId} className="py-3 px-4 border-l border-[#262626] space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <ConfidenceTag confidence={v.dataQuality.assessmentConfidence} />
                              <span className="font-mono font-bold text-[#F5F5F5] tabular-nums">
                                {v.dataQuality.dataCompletenessPercent}% DATA
                              </span>
                            </div>
                            {v.dataQuality.missingOrOutdatedInfo.length > 0 ? (
                              <p className="text-[11px] text-[#F59E0B] flex items-start gap-1">
                                <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                                <span>{v.dataQuality.missingOrOutdatedInfo[0]}</span>
                              </p>
                            ) : (
                              <p className="font-mono text-[10px] text-[#22C55E]">[SUFFICIENT_EVIDENCE]</p>
                            )}
                          </td>
                        ))}
                      </tr>

                      <tr className="hover:bg-[#171717]">
                        <td className="py-3 px-4 font-mono text-[11px] text-[#A1A1AA]">HISTORICAL_RISK_TREND</td>
                        {displayedCompared.map((v) => (
                          <td key={v.vendorId} className="py-3 px-4 border-l border-[#262626]">
                            <div className="flex items-center justify-between gap-2">
                              <StatusIndicator label={v.riskTrend.trajectory} />
                              <span
                                className={`font-mono font-bold tabular-nums ${
                                  v.riskTrend.netChange > 0
                                    ? 'text-[#EF4444]'
                                    : v.riskTrend.netChange < 0
                                    ? 'text-[#22C55E]'
                                    : 'text-[#A1A1AA]'
                                }`}
                              >
                                {v.riskTrend.netChange > 0 ? `+${v.riskTrend.netChange}` : v.riskTrend.netChange} PTS
                              </span>
                            </div>
                            <p className="font-mono text-[10px] text-[#71717A] mt-1">
                              INITIAL {v.riskTrend.initialScore} &rarr; CURRENT {v.riskTrend.currentScore}
                            </p>
                          </td>
                        ))}
                      </tr>
                    </>
                  )}

                  {(focus === 'all' || focus === 'compliance') && (
                    <>
                      <tr className="hover:bg-[#171717]">
                        <td className="py-3 px-4 font-mono text-[11px] text-[#A1A1AA]">COMPLIANCE_STATUS</td>
                        {displayedCompared.map((v) => (
                          <td key={v.vendorId} className="py-3 px-4 border-l border-[#262626] space-y-1">
                            <StatusIndicator label={v.complianceMetrics.statusLabel} />
                            <p className="font-mono text-[11px] text-[#A1A1AA]">
                              VERIFIED {v.complianceMetrics.verified} · VALID {v.complianceMetrics.valid} · EXP{' '}
                              <span className={v.complianceMetrics.expired > 0 ? 'text-[#EF4444] font-bold' : ''}>
                                {v.complianceMetrics.expired}
                              </span>
                            </p>
                          </td>
                        ))}
                      </tr>

                      <tr className="hover:bg-[#171717]">
                        <td className="py-3 px-4 font-mono text-[11px] text-[#A1A1AA]">OPEN_INCIDENTS</td>
                        {displayedCompared.map((v) => (
                          <td key={v.vendorId} className="py-3 px-4 border-l border-[#262626]">
                            <span
                              className={`font-mono font-bold text-sm tabular-nums ${
                                v.incidentMetrics.open > 0 ? 'text-[#EF4444]' : 'text-[#22C55E]'
                              }`}
                            >
                              {v.incidentMetrics.open} OPEN
                            </span>
                            <p className="font-mono text-[10px] text-[#A1A1AA] mt-0.5">
                              CRIT/HIGH OPEN: {v.incidentMetrics.criticalOrHighOpen} · TOTAL: {v.incidentMetrics.total}
                            </p>
                          </td>
                        ))}
                      </tr>

                      <tr className="hover:bg-[#171717]">
                        <td className="py-3 px-4 font-mono text-[11px] text-[#A1A1AA]">CORRECTIVE_ACTIONS</td>
                        {displayedCompared.map((v) => (
                          <td key={v.vendorId} className="py-3 px-4 border-l border-[#262626] font-mono">
                            <div className="text-[#F5F5F5] font-semibold">
                              {v.correctiveActionMetrics.active} ACTIVE ·{' '}
                              <span className={v.correctiveActionMetrics.overdue > 0 ? 'text-[#EF4444]' : 'text-[#A1A1AA]'}>
                                {v.correctiveActionMetrics.overdue} OVERDUE
                              </span>
                            </div>
                            <div className="text-[10px] text-[#22C55E]">
                              {v.correctiveActionMetrics.completed} COMPLETED
                            </div>
                          </td>
                        ))}
                      </tr>
                    </>
                  )}

                  {(focus === 'all' || focus === 'delivery') && (
                    <>
                      <tr className="hover:bg-[#171717]">
                        <td className="py-3 px-4 font-mono text-[11px] text-[#A1A1AA]">PROJECT_COMPLETION_RATE</td>
                        {displayedCompared.map((v) => (
                          <td key={v.vendorId} className="py-3 px-4 border-l border-[#262626] font-mono">
                            {v.projectMetrics.completionRatePercent === null ? (
                              <span className="text-[#F59E0B]">[INSUFFICIENT_DATA] 0 PROJECTS</span>
                            ) : (
                              <>
                                <span className="text-sm font-bold text-[#F5F5F5] tabular-nums">
                                  {v.projectMetrics.completionRatePercent}%
                                </span>
                                <p className="text-[10px] text-[#A1A1AA]">
                                  {v.projectMetrics.completed}/{v.projectMetrics.total} COMPLETED
                                </p>
                              </>
                            )}
                          </td>
                        ))}
                      </tr>

                      <tr className="hover:bg-[#171717]">
                        <td className="py-3 px-4 font-mono text-[11px] text-[#A1A1AA]">DELAYED_AND_OVERDUE</td>
                        {displayedCompared.map((v) => (
                          <td key={v.vendorId} className="py-3 px-4 border-l border-[#262626] font-mono">
                            <span
                              className={`font-bold ${
                                v.projectMetrics.delayed + v.projectMetrics.overdueMilestones > 0
                                  ? 'text-[#EF4444]'
                                  : 'text-[#22C55E]'
                              }`}
                            >
                              {v.projectMetrics.delayed} DELAYED PROJ · {v.projectMetrics.overdueMilestones} OVERDUE MS
                            </span>
                          </td>
                        ))}
                      </tr>

                      <tr className="hover:bg-[#171717]">
                        <td className="py-3 px-4 font-mono text-[11px] text-[#A1A1AA]">PERFORMANCE_RATING</td>
                        {displayedCompared.map((v) => (
                          <td key={v.vendorId} className="py-3 px-4 border-l border-[#262626]">
                            {v.reviewMetrics.reviewCount === 0 ? (
                              <span className="font-mono text-[#F59E0B]">[UNRATED] 0 REVIEWS</span>
                            ) : (
                              <div className="flex items-center gap-2">
                                <StarRatingDisplay rating={v.reviewMetrics.avgRating} size={12} />
                                <span className="font-mono font-bold text-[#F5F5F5]">
                                  {v.reviewMetrics.avgRating.toFixed(1)} ({v.reviewMetrics.reviewCount})
                                </span>
                              </div>
                            )}
                          </td>
                        ))}
                      </tr>

                      <tr className="hover:bg-[#171717]">
                        <td className="py-3 px-4 font-mono text-[11px] text-[#A1A1AA]">CONTRACT_EXPOSURE</td>
                        {displayedCompared.map((v) => (
                          <td key={v.vendorId} className="py-3 px-4 border-l border-[#262626] font-mono">
                            <p className="font-bold text-[#F5F5F5] tabular-nums">
                              {formatCurrency(v.contractMetrics.totalContractValue)}
                            </p>
                            <p className="text-[10px] text-[#A1A1AA]">
                              {v.contractMetrics.activeContracts} ACTIVE · {v.contractMetrics.expiringContracts} EXPIRING ·{' '}
                              PAID {formatCurrency(v.contractMetrics.totalPaid)}
                            </p>
                          </td>
                        ))}
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Score Explanations & Missing-Data Caveats per Vendor */}
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {displayedCompared.map((v) => (
              <div key={v.vendorId} className="bg-[#0D0D0D] border border-[#262626] p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2 border-b border-[#262626] pb-2">
                  <span className="font-mono font-bold text-[#F5F5F5]">{v.vendorName}</span>
                  <ConfidenceTag confidence={v.dataQuality.assessmentConfidence} />
                </div>
                <p className="text-[#A1A1AA] leading-relaxed">{v.riskExplanation}</p>
                {v.dataQuality.missingOrOutdatedInfo.length > 0 && (
                  <div className="p-2.5 bg-[#050505] border border-[#F59E0B]/40 text-[11px] text-[#F59E0B]">
                    <p className="font-mono font-bold">[GAPS_DETECTED]</p>
                    <ul className="list-disc pl-4 mt-1 space-y-0.5">
                      {v.dataQuality.missingOrOutdatedInfo.map((m, idx) => (
                        <li key={idx}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onOpenIntelligence(v.vendorId)}
                  className="w-full py-2 font-mono text-[11px] font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
                >
                  OPEN FULL INTELLIGENCE PROFILE
                </button>
              </div>
            ))}
          </div>

          <p className="font-mono text-[11px] text-[#71717A]">{comparison?.note}</p>
        </>
      )}
    </div>
  );
}
