import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ArrowUpRight, ClipboardCheck, ShieldAlert, TrendingUp } from 'lucide-react';
import { apiRequest } from '../api.ts';
import type { WorkspaceTab } from '../types.ts';
import {
  ConfidenceTag,
  StarRatingDisplay,
  StatusIndicator,
  TerminalSectionHeader,
  formatCurrency,
  formatUtcTimestamp,
} from './ui/Primitives.tsx';

interface CompanyDashboardPayload {
  metrics: {
    totalVendors: number;
    highRiskVendorsCount: number;
    avgVendorRiskScore: number;
    activeContractsCount: number;
    activeProjects: number;
    completedProjects: number;
    delayedProjects: number;
    overdueProjectsCount: number;
    overdueMilestonesCount: number;
    expiringComplianceCount: number;
    pendingApplications: number;
    expiringContracts: number;
    totalContractValue: number;
    totalPaid: number;
    outstandingPayments: number;
    avgVendorRating: number;
    totalVendorReviews: number;
    openIncidents: number;
    openIncidentsCount: number;
    activeCorrectiveActions: number;
    overdueCorrectiveActions: number;
  };
  projectStatusChart: Array<{ name: string; value: number }>;
  riskDistribution: Array<{ category: string; count: number }>;
  ratingDistribution: Array<{ rating: number; count: number }>;
  paymentAnalytics: {
    paid: number;
    outstanding: number;
    monthly: Array<{ month: string; paid: number }>;
  };
  highRiskVendors: Array<{
    id: number;
    vendor_name: string;
    business_category: string;
    risk_score: number;
    risk_category: string;
    explanation: string;
    dataCompletenessPercent?: number;
    assessmentConfidence?: 'High' | 'Medium' | 'Low';
  }>;
  topVendors: Array<{
    id: number;
    vendor_name: string;
    business_category: string;
    avg_rating: number;
    review_count: number;
    risk_score: number;
    risk_category: string;
  }>;
  recentActivities: Array<{
    id: number;
    event_summary: string;
    actor_name: string;
    created_at: string;
    project_title: string;
  }>;
  recentReviews: Array<{
    id: number;
    vendor_name: string;
    project_title: string;
    rating: number;
    feedback: string;
    reviewer_role: string;
    created_at: string;
  }>;
  recentIncidents: Array<{
    id: number;
    title: string;
    severity: string;
    status: string;
    incident_date: string;
    vendor_name: string;
  }>;
  correctiveActionSummary: {
    total: number;
    active: number;
    submitted_for_review: number;
    overdue: number;
    completed: number;
  };
  riskTrendSeries: Array<{
    date: string;
    avg_score: number;
    events: number;
  }>;
}

const RISK_COLORS: Record<string, string> = {
  'Low Risk': '#22C55E',
  'Medium Risk': '#F59E0B',
  'High Risk': '#EF4444',
};

const PROJECT_COLORS = ['#22C55E', '#38BDF8', '#EF4444', '#71717A'];

const TOOLTIP_STYLE = {
  backgroundColor: '#0D0D0D',
  border: '1px solid #262626',
  borderRadius: '0px',
  color: '#F5F5F5',
  fontSize: '11px',
  fontFamily: 'JetBrains Mono, monospace',
};

export default function CompanyDashboard({
  onNavigate,
  onInspectVendor,
}: {
  onNavigate: (tab: WorkspaceTab) => void;
  onInspectVendor: (vendorId: number) => void;
}) {
  const [data, setData] = useState<CompanyDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<CompanyDashboardPayload>('/api/dashboard/company')
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load company telemetry.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div key={i} className="h-24 bg-[#0D0D0D] border border-[#262626] animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-[#0D0D0D] border border-[#262626] animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-5 bg-[#EF4444]/10 border border-[#EF4444]/50 font-mono text-xs text-[#EF4444]">
        [ERROR] {error || 'Unable to load company analytics.'}
      </div>
    );
  }

  const m = data.metrics;
  const paymentSplitData = [
    { name: 'PAID', amount: data.paymentAnalytics.paid },
    { name: 'OUTSTANDING', amount: data.paymentAnalytics.outstanding },
  ];

  return (
    <div className="space-y-6">
      <TerminalSectionHeader
        prefix="> COMPANY // CONTROL_CENTER"
        title="[00] PORTFOLIO RISK & OPERATIONS TELEMETRY"
        subtitle="Real-time supplier exposure, contract liabilities, compliance expirations, overdue milestones, and remediation status."
        actions={
          <>
            <button
              type="button"
              onClick={() => onNavigate('compare')}
              className="px-3.5 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] transition-colors cursor-pointer"
            >
              COMPARE VENDORS
            </button>
            <button
              type="button"
              onClick={() => onNavigate('risk')}
              className="px-3.5 py-2 font-mono text-xs font-semibold text-[#F5F5F5] bg-[#0D0D0D] hover:bg-[#171717] border border-[#262626] transition-colors cursor-pointer"
            >
              RISK ENGINE &amp; SIMULATOR
            </button>
            <button
              type="button"
              onClick={() => onNavigate('audit_logs')}
              className="px-3.5 py-2 font-mono text-xs font-semibold text-[#F5F5F5] bg-[#0D0D0D] hover:bg-[#171717] border border-[#262626] transition-colors cursor-pointer"
            >
              AUDIT LEDGER
            </button>
          </>
        }
      />

      {/* Executive KPI Strip (8 Metrics per Command Center Spec) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('vendors')}
          className="bg-[#0D0D0D] border border-[#262626] hover:border-[#22C55E] p-4 text-left transition-colors cursor-pointer"
        >
          <p className="font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]">TOTAL_VENDORS</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#F5F5F5] tabular-nums">{m.totalVendors}</p>
          <p className="mt-1 font-mono text-[11px] text-[#A1A1AA] tabular-nums">
            AVG RATING {m.avgVendorRating > 0 ? `${m.avgVendorRating}/5` : '—'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('risk')}
          className="bg-[#0D0D0D] border border-[#262626] hover:border-[#22C55E] p-4 text-left transition-colors cursor-pointer"
        >
          <p className="font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]">HIGH_RISK_VENDORS</p>
          <p
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
              m.highRiskVendorsCount > 0 ? 'text-[#EF4444]' : 'text-[#22C55E]'
            }`}
          >
            {m.highRiskVendorsCount}
          </p>
          <p className="mt-1 font-mono text-[11px] text-[#A1A1AA] tabular-nums">
            AVG PORTFOLIO SCORE: <span className="text-[#F5F5F5] font-semibold">{m.avgVendorRiskScore}/100</span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('contracts')}
          className="bg-[#0D0D0D] border border-[#262626] hover:border-[#22C55E] p-4 text-left transition-colors cursor-pointer"
        >
          <p className="font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]">ACTIVE_CONTRACTS</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#F5F5F5] tabular-nums">{m.activeContractsCount}</p>
          <p className="mt-1 font-mono text-[11px] text-[#A1A1AA] tabular-nums">
            EXPOSURE {formatCurrency(m.totalContractValue)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('payments')}
          className="bg-[#0D0D0D] border border-[#262626] hover:border-[#22C55E] p-4 text-left transition-colors cursor-pointer"
        >
          <p className="font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]">OUTSTANDING_LEDGER</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-[#F59E0B] tabular-nums">
            {formatCurrency(m.outstandingPayments)}
          </p>
          <p className="mt-1 font-mono text-[11px] text-[#22C55E] tabular-nums">
            {formatCurrency(m.totalPaid)} SETTLED
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('projects')}
          className="bg-[#0D0D0D] border border-[#262626] hover:border-[#22C55E] p-4 text-left transition-colors cursor-pointer"
        >
          <p className="font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]">OVERDUE_PROJECTS</p>
          <p
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
              m.overdueProjectsCount > 0 ? 'text-[#EF4444]' : 'text-[#22C55E]'
            }`}
          >
            {m.overdueProjectsCount}
          </p>
          <p className="mt-1 font-mono text-[11px] text-[#A1A1AA] tabular-nums">
            {m.overdueMilestonesCount} OVERDUE MILESTONES
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('compliance')}
          className="bg-[#0D0D0D] border border-[#262626] hover:border-[#22C55E] p-4 text-left transition-colors cursor-pointer"
        >
          <p className="font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]">EXPIRING_COMPLIANCE</p>
          <p
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
              m.expiringComplianceCount > 0 ? 'text-[#F59E0B]' : 'text-[#22C55E]'
            }`}
          >
            {m.expiringComplianceCount}
          </p>
          <p className="mt-1 font-mono text-[11px] text-[#A1A1AA] tabular-nums">
            {m.expiringContracts} CONTRACTS EXPIRING 7D
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('incidents')}
          className="bg-[#0D0D0D] border border-[#262626] hover:border-[#22C55E] p-4 text-left transition-colors cursor-pointer"
        >
          <p className="font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]">OPEN_INCIDENTS</p>
          <p
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
              m.openIncidentsCount > 0 ? 'text-[#EF4444]' : 'text-[#22C55E]'
            }`}
          >
            {m.openIncidentsCount}
          </p>
          <p className="mt-1 font-mono text-[11px] text-[#A1A1AA] tabular-nums">
            {m.pendingApplications} PENDING BIDS
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('corrective')}
          className="bg-[#0D0D0D] border border-[#262626] hover:border-[#22C55E] p-4 text-left transition-colors cursor-pointer"
        >
          <p className="font-mono text-[10px] uppercase tracking-wider text-[#A1A1AA]">CORRECTIVE_ACTIONS</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#F5F5F5] tabular-nums">
            {m.activeCorrectiveActions}
          </p>
          <p
            className={`mt-1 font-mono text-[11px] tabular-nums ${
              m.overdueCorrectiveActions > 0 ? 'text-[#EF4444]' : 'text-[#A1A1AA]'
            }`}
          >
            {m.overdueCorrectiveActions} OVERDUE PLANS
          </p>
        </button>
      </div>

      {/* Charts Row */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-[#0D0D0D] border border-[#262626] p-5">
          <div className="flex items-center justify-between mb-4 border-b border-[#262626] pb-2.5">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#22C55E]" />
              <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">
                [01] VENDOR_RISK_TREND
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('risk')}
              className="font-mono text-[11px] text-[#22C55E] hover:underline cursor-pointer"
            >
              TIMELINE &rarr;
            </button>
          </div>
          {data.riskTrendSeries.length === 0 ? (
            <p className="text-xs text-[#A1A1AA] py-16 text-center font-mono">NO RISK HISTORY SNAPSHOTS</p>
          ) : (
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.riskTrendSeries} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#A1A1AA', fontFamily: 'JetBrains Mono' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#A1A1AA', fontFamily: 'JetBrains Mono' }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => `${Number(v ?? 0)} / 100`} />
                  <Area type="monotone" dataKey="avg_score" stroke="#22C55E" strokeWidth={2} fill="#22C55E" fillOpacity={0.12} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-3 bg-[#0D0D0D] border border-[#262626] p-5">
          <div className="flex items-center justify-between mb-4 border-b border-[#262626] pb-2.5">
            <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">[02] RISK_DISTRIBUTION</h3>
            <button
              type="button"
              onClick={() => onNavigate('intelligence')}
              className="font-mono text-[11px] text-[#22C55E] hover:underline cursor-pointer"
            >
              INTEL &rarr;
            </button>
          </div>
          <div className="h-40">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.riskDistribution}
                  dataKey="count"
                  nameKey="category"
                  cx="50%"
                  cy="50%"
                  innerRadius={36}
                  outerRadius={60}
                  paddingAngle={2}
                >
                  {data.riskDistribution.map((entry) => (
                    <Cell key={entry.category} fill={RISK_COLORS[entry.category] || '#71717A'} />
                  ))}
                </Pie>
                <Tooltip contentStyle={TOOLTIP_STYLE} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 space-y-1.5 font-mono text-xs">
            {data.riskDistribution.map((r) => (
              <div key={r.category} className="flex items-center justify-between text-[#A1A1AA]">
                <span>{r.category.toUpperCase()}</span>
                <span className="font-bold text-[#F5F5F5] tabular-nums">{r.count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 bg-[#0D0D0D] border border-[#262626] p-5">
          <div className="flex items-center justify-between mb-4 border-b border-[#262626] pb-2.5">
            <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">[03] PROJECT_AND_PAYMENT</h3>
            <button
              type="button"
              onClick={() => onNavigate('contracts')}
              className="font-mono text-[11px] text-[#22C55E] hover:underline cursor-pointer"
            >
              CONTRACTS &rarr;
            </button>
          </div>
          <div className="h-32">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.projectStatusChart} margin={{ top: 4, right: 6, left: -22, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#A1A1AA', fontFamily: 'JetBrains Mono' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#A1A1AA', fontFamily: 'JetBrains Mono' }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="value">
                  {data.projectStatusChart.map((entry, idx) => (
                    <Cell key={entry.name} fill={PROJECT_COLORS[idx % PROJECT_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-4 pt-3 border-t border-[#262626] grid grid-cols-2 gap-3 font-mono text-xs">
            {paymentSplitData.map((p, idx) => (
              <div key={p.name} className="p-2.5 bg-[#050505] border border-[#262626]">
                <p className="text-[10px] text-[#A1A1AA]">{p.name}</p>
                <p className={`mt-0.5 font-bold tabular-nums ${idx === 0 ? 'text-[#22C55E]' : 'text-[#F59E0B]'}`}>
                  {formatCurrency(p.amount)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Priority Watchlist + Corrective & Incidents */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 bg-[#0D0D0D] border border-[#262626]">
          <div className="px-5 py-3.5 border-b border-[#262626] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#EF4444]" />
              <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">
                [WATCHLIST] PRIORITY_VENDOR_ATTENTION
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('risk')}
              className="font-mono text-[11px] text-[#22C55E] hover:underline cursor-pointer"
            >
              FULL CONSOLE &rarr;
            </button>
          </div>
          {data.highRiskVendors.length === 0 ? (
            <p className="p-6 text-xs text-[#A1A1AA] font-mono">ALL SCOPED VENDORS WITHIN LOW_RISK THRESHOLDS.</p>
          ) : (
            <div className="divide-y divide-[#262626]">
              {data.highRiskVendors.map((v) => (
                <div key={v.id} className="px-5 py-4 hover:bg-[#171717] transition-colors flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onInspectVendor(v.id)}
                        className="font-mono text-sm font-bold text-[#F5F5F5] hover:text-[#22C55E] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>{v.vendor_name}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                      <ConfidenceTag confidence={v.assessmentConfidence} />
                    </div>
                    <p className="font-mono text-[11px] text-[#A1A1AA] mt-0.5">
                      {v.business_category} · DATA_COMPLETENESS: {v.dataCompletenessPercent ?? 0}%
                    </p>
                    <p className="text-xs text-[#A1A1AA] mt-1.5 leading-relaxed">{v.explanation}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <StatusIndicator label={v.risk_category} />
                    <p className="mt-1.5 font-mono text-sm font-bold text-[#F5F5F5] tabular-nums">
                      {v.risk_score}/100
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 space-y-5">
          {/* Corrective Actions Summary */}
          <div className="bg-[#0D0D0D] border border-[#262626] p-5">
            <div className="flex items-center justify-between mb-4 border-b border-[#262626] pb-2.5">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-[#22C55E]" />
                <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">
                  [REMEDIATION] CORRECTIVE_ACTIONS
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('corrective')}
                className="font-mono text-[11px] text-[#22C55E] hover:underline cursor-pointer"
              >
                MANAGE PLANS &rarr;
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2.5 text-center font-mono">
              <div className="p-3 bg-[#050505] border border-[#262626]">
                <p className="text-lg font-bold text-[#F5F5F5] tabular-nums">
                  {data.correctiveActionSummary?.active || 0}
                </p>
                <p className="text-[10px] text-[#A1A1AA]">IN_PROGRESS</p>
              </div>
              <div className="p-3 bg-[#050505] border border-[#F59E0B]/40">
                <p className="text-lg font-bold text-[#F59E0B] tabular-nums">
                  {data.correctiveActionSummary?.submitted_for_review || 0}
                </p>
                <p className="text-[10px] text-[#F59E0B]">FOR_REVIEW</p>
              </div>
              <div className="p-3 bg-[#050505] border border-[#EF4444]/40">
                <p className="text-lg font-bold text-[#EF4444] tabular-nums">
                  {data.correctiveActionSummary?.overdue || 0}
                </p>
                <p className="text-[10px] text-[#EF4444]">OVERDUE</p>
              </div>
              <div className="p-3 bg-[#050505] border border-[#22C55E]/40">
                <p className="text-lg font-bold text-[#22C55E] tabular-nums">
                  {data.correctiveActionSummary?.completed || 0}
                </p>
                <p className="text-[10px] text-[#22C55E]">COMPLETED</p>
              </div>
            </div>
          </div>

          {/* Recent Incidents */}
          <div className="bg-[#0D0D0D] border border-[#262626]">
            <div className="px-5 py-3.5 border-b border-[#262626] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#F59E0B]" />
                <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">
                  [INCIDENTS] RECENT_ESCALATIONS
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('incidents')}
                className="font-mono text-[11px] text-[#22C55E] hover:underline cursor-pointer"
              >
                ALL INCIDENTS &rarr;
              </button>
            </div>
            {data.recentIncidents.length === 0 ? (
              <p className="p-5 text-xs text-[#A1A1AA] font-mono">NO INCIDENTS REPORTED.</p>
            ) : (
              <div className="divide-y divide-[#262626]">
                {data.recentIncidents.map((inc) => (
                  <div key={inc.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#F5F5F5] truncate">{inc.title}</p>
                      <p className="text-[11px] text-[#A1A1AA] font-mono">
                        {inc.vendor_name} · {inc.incident_date}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <StatusIndicator label={inc.severity} />
                      <StatusIndicator label={inc.status} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom 3-Column Feed */}
      <div className="grid lg:grid-cols-3 gap-5">
        <div className="bg-[#0D0D0D] border border-[#262626]">
          <div className="px-5 py-3.5 border-b border-[#262626] flex items-center justify-between">
            <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">[TOP_VENDORS]</h3>
            <button
              type="button"
              onClick={() => onNavigate('vendors')}
              className="font-mono text-[11px] text-[#22C55E] hover:underline cursor-pointer"
            >
              DIRECTORY &rarr;
            </button>
          </div>
          <div className="divide-y divide-[#262626]">
            {data.topVendors.map((v) => (
              <div key={v.id} className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#171717]">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onInspectVendor(v.id)}
                    className="text-xs font-semibold text-[#F5F5F5] hover:text-[#22C55E] truncate block text-left cursor-pointer"
                  >
                    {v.vendor_name}
                  </button>
                  <p className="text-[11px] text-[#A1A1AA] truncate">{v.business_category}</p>
                </div>
                <div className="text-right shrink-0">
                  <div className="flex items-center justify-end gap-1.5">
                    <StarRatingDisplay rating={v.avg_rating || 0} size={12} />
                    <span className="font-mono text-xs font-bold text-[#F5F5F5] tabular-nums">
                      {v.avg_rating ? Number(v.avg_rating).toFixed(1) : '—'}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-[#A1A1AA] tabular-nums">
                    RISK {v.risk_score ?? 0}/100
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#0D0D0D] border border-[#262626]">
          <div className="px-5 py-3.5 border-b border-[#262626]">
            <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">[OPERATIONAL_ACTIVITY]</h3>
          </div>
          {data.recentActivities.length === 0 ? (
            <p className="p-5 text-xs text-[#A1A1AA] font-mono">NO PROJECT ACTIVITY RECORDED.</p>
          ) : (
            <div className="divide-y divide-[#262626]">
              {data.recentActivities.slice(0, 5).map((act) => (
                <div key={act.id} className="px-5 py-3">
                  <p className="text-xs text-[#F5F5F5]">{act.event_summary}</p>
                  <p className="text-[11px] font-mono text-[#A1A1AA] mt-1">
                    {act.project_title} · {formatUtcTimestamp(act.created_at)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#0D0D0D] border border-[#262626]">
          <div className="px-5 py-3.5 border-b border-[#262626] flex items-center justify-between">
            <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">[VERIFIED_REVIEWS]</h3>
            <button
              type="button"
              onClick={() => onNavigate('reviews')}
              className="font-mono text-[11px] text-[#22C55E] hover:underline cursor-pointer"
            >
              ALL &rarr;
            </button>
          </div>
          {data.recentReviews.length === 0 ? (
            <p className="p-5 text-xs text-[#A1A1AA] font-mono">COMPLETED PROJECTS UNLOCK REVIEWS.</p>
          ) : (
            <div className="divide-y divide-[#262626]">
              {data.recentReviews.slice(0, 4).map((rev) => (
                <div key={rev.id} className="px-5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#F5F5F5] truncate">{rev.vendor_name}</p>
                    <StarRatingDisplay rating={rev.rating} size={12} />
                  </div>
                  <p className="text-xs text-[#A1A1AA] mt-1 line-clamp-2">{rev.feedback}</p>
                  <p className="text-[11px] font-mono text-[#71717A] mt-1">{rev.project_title}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
