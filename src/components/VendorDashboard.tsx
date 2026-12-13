import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ClipboardCheck, ShieldAlert, TrendingUp } from 'lucide-react';
import { apiRequest } from '../api.ts';
import type { ContractRecord, NotificationRecord, RiskAssessment, WorkspaceTab } from '../types.ts';
import {
  ConfidenceTag,
  StarRatingDisplay,
  StatusIndicator,
  TerminalSectionHeader,
  formatCurrency,
} from './ui/Primitives.tsx';

interface VendorDashboardPayload {
  metrics: {
    openOpportunities: number;
    submittedApplications: number;
    pendingApplications: number;
    approvedApplications: number;
    rejectedApplications: number;
    totalProjects: number;
    activeProjects: number;
    completedProjects: number;
    delayedProjects: number;
    currentContracts: number;
    expiringContracts: number;
    totalContractValue: number;
    paymentsReceived: number;
    outstandingPayments: number;
    avgRating: number;
    reviewCount: number;
  };
  risk: RiskAssessment & { riskScore: number; riskCategory: string };
  complianceSummary: {
    total: number;
    expired: number;
    expiring_soon: number;
    valid: number;
  };
  correctiveSummary: {
    total: number;
    pending: number;
    in_progress: number;
    submitted: number;
    completed: number;
    overdue: number;
  };
  upcomingExpirations: Array<ContractRecord & { company_name: string }>;
  recentNotifications: NotificationRecord[];
  recentReviews: Array<{
    id: number;
    company_name: string;
    project_title: string;
    rating: number;
    feedback: string;
    created_at: string;
  }>;
  riskTimeline: Array<{
    risk_score: number;
    risk_category: string;
    score_delta: number;
    trigger_event: string;
    recorded_at: string;
    is_demo: number;
  }>;
  applicationBreakdown: Array<{ name: string; value: number }>;
}

const APP_COLORS = ['#22C55E', '#F59E0B', '#EF4444'];

const TOOLTIP_STYLE = {
  backgroundColor: '#0D0D0D',
  border: '1px solid #262626',
  borderRadius: '0px',
  color: '#F5F5F5',
  fontSize: '11px',
  fontFamily: 'JetBrains Mono, monospace',
};

export default function VendorDashboard({
  onNavigate,
}: {
  onNavigate: (tab: WorkspaceTab) => void;
}) {
  const [data, setData] = useState<VendorDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<VendorDashboardPayload>('/api/dashboard/vendor')
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load vendor dashboard.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-24 bg-[#0D0D0D] border border-[#262626] animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-[#0D0D0D] border border-[#262626] animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-5 bg-[#EF4444]/10 border border-[#EF4444]/50 font-mono text-xs text-[#EF4444]">
        [ERROR] {error || 'Unable to load vendor dashboard.'}
      </div>
    );
  }

  const m = data.metrics;
  const dq = data.risk.dataQuality;
  const corrActive =
    (data.correctiveSummary?.pending || 0) +
    (data.correctiveSummary?.in_progress || 0) +
    (data.correctiveSummary?.overdue || 0);
  const timelineChartData = data.riskTimeline.map((pt) => ({
    date: pt.recorded_at.slice(0, 10),
    score: pt.risk_score,
  }));

  return (
    <div className="space-y-6">
      <TerminalSectionHeader
        prefix="> VENDOR // CONTROL_CENTER"
        title="[00] SUPPLIER READINESS & RISK TELEMETRY"
        subtitle="Monitor your live risk rating, data completeness confidence, open opportunities, contract payouts, and remediation tasks."
        actions={
          <>
            <button
              type="button"
              onClick={() => onNavigate('intelligence')}
              className="px-3.5 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] transition-colors cursor-pointer"
            >
              MY INTELLIGENCE PROFILE
            </button>
            <button
              type="button"
              onClick={() => onNavigate('opportunities')}
              className="px-3.5 py-2 font-mono text-xs font-semibold text-[#F5F5F5] bg-[#0D0D0D] hover:bg-[#171717] border border-[#262626] cursor-pointer"
            >
              OPPORTUNITIES ({m.openOpportunities})
            </button>
            <button
              type="button"
              onClick={() => onNavigate('corrective')}
              className="px-3.5 py-2 font-mono text-xs font-semibold text-[#F5F5F5] bg-[#0D0D0D] hover:bg-[#171717] border border-[#262626] cursor-pointer"
            >
              REMEDIATION ({corrActive})
            </button>
          </>
        }
      />

      {/* Vendor KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('opportunities')}
          className="bg-[#0D0D0D] border border-[#262626] hover:border-[#22C55E] p-4 text-left transition-colors cursor-pointer"
        >
          <p className="font-mono text-[10px] uppercase text-[#A1A1AA]">OPEN_OPPORTUNITIES</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#F5F5F5] tabular-nums">{m.openOpportunities}</p>
          <p className="mt-1 font-mono text-[11px] text-[#A1A1AA] tabular-nums">
            {m.submittedApplications} BIDS ({m.approvedApplications} WON)
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('projects')}
          className="bg-[#0D0D0D] border border-[#262626] hover:border-[#22C55E] p-4 text-left transition-colors cursor-pointer"
        >
          <p className="font-mono text-[10px] uppercase text-[#A1A1AA]">PROJECTS_ACTIVE_DONE</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#F5F5F5] tabular-nums">
            {m.activeProjects} <span className="text-sm font-normal text-[#A1A1AA]">/ {m.completedProjects}</span>
          </p>
          <p className={`mt-1 font-mono text-[11px] tabular-nums ${m.delayedProjects > 0 ? 'text-[#EF4444]' : 'text-[#22C55E]'}`}>
            {m.delayedProjects} DELAYED
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('contracts')}
          className="bg-[#0D0D0D] border border-[#262626] hover:border-[#22C55E] p-4 text-left transition-colors cursor-pointer"
        >
          <p className="font-mono text-[10px] uppercase text-[#A1A1AA]">CONTRACT_VALUE</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-[#F5F5F5] tabular-nums">
            {formatCurrency(m.totalContractValue)}
          </p>
          <p className="mt-1 font-mono text-[11px] text-[#A1A1AA] tabular-nums">
            {m.currentContracts} ACTIVE · {m.expiringContracts} EXPIRING
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('payments')}
          className="bg-[#0D0D0D] border border-[#262626] hover:border-[#22C55E] p-4 text-left transition-colors cursor-pointer"
        >
          <p className="font-mono text-[10px] uppercase text-[#A1A1AA]">PAYMENTS_RECEIVED</p>
          <p className="mt-1.5 font-mono text-xl font-bold text-[#22C55E] tabular-nums">
            {formatCurrency(m.paymentsReceived)}
          </p>
          <p className="mt-1 font-mono text-[11px] text-[#F59E0B] tabular-nums">
            {formatCurrency(m.outstandingPayments)} PENDING
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reviews')}
          className="bg-[#0D0D0D] border border-[#262626] hover:border-[#22C55E] p-4 text-left transition-colors cursor-pointer"
        >
          <p className="font-mono text-[10px] uppercase text-[#A1A1AA]">COMPANY_RATING</p>
          <div className="mt-1.5 flex items-center gap-2">
            <span className="font-mono text-2xl font-bold text-[#F5F5F5] tabular-nums">
              {m.avgRating > 0 ? m.avgRating.toFixed(1) : '—'}
            </span>
            {m.avgRating > 0 && <StarRatingDisplay rating={m.avgRating} size={13} />}
          </div>
          <p className="mt-1 font-mono text-[11px] text-[#A1A1AA] tabular-nums">
            {m.reviewCount} REVIEW{m.reviewCount === 1 ? '' : 'S'}
          </p>
        </button>
      </div>

      {/* Risk Standing + Data Quality + Compliance + Funnel */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-[#0D0D0D] border border-[#262626] p-5 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#262626] pb-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#22C55E]" />
                <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">[01] RISK_STANDING</h3>
              </div>
              <div className="flex items-center gap-1.5">
                <StatusIndicator label={data.risk.riskCategory} />
                {dq && <ConfidenceTag confidence={dq.assessmentConfidence} />}
              </div>
            </div>

            <div className="mt-4 flex items-baseline justify-between gap-3">
              <div>
                <span className="font-mono text-3xl font-bold text-[#F5F5F5] tabular-nums">{data.risk.riskScore}</span>
                <span className="text-xs font-mono text-[#A1A1AA]"> / 100</span>
              </div>
              {dq && (
                <div className="text-right font-mono text-xs">
                  <span className="text-[#A1A1AA]">COMPLETENESS: </span>
                  <span className="text-[#F5F5F5] font-bold">{dq.dataCompletenessPercent}%</span>
                </div>
              )}
            </div>

            <p className="mt-2 text-xs text-[#A1A1AA] leading-relaxed">{data.risk.explanation}</p>

            {dq && dq.missingOrOutdatedInfo.length > 0 && (
              <div className="mt-3 p-2.5 bg-[#F59E0B]/10 border border-[#F59E0B]/40 text-[11px] text-[#F59E0B] flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{dq.missingOrOutdatedInfo[0]}</span>
              </div>
            )}

            {timelineChartData.length > 0 && (
              <div className="mt-4 h-32">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timelineChartData} margin={{ top: 4, right: 6, left: -24, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#A1A1AA', fontFamily: 'JetBrains Mono' }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#A1A1AA', fontFamily: 'JetBrains Mono' }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => `${Number(v ?? 0)} / 100`} />
                    <Area type="monotone" dataKey="score" stroke="#22C55E" strokeWidth={2} fill="#22C55E" fillOpacity={0.12} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('intelligence')}
            className="mt-4 font-mono text-xs font-semibold text-[#22C55E] hover:underline text-left cursor-pointer flex items-center gap-1.5"
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>OPEN FULL INTELLIGENCE PROFILE &rarr;</span>
          </button>
        </div>

        <div className="lg:col-span-4 space-y-5">
          <div className="bg-[#0D0D0D] border border-[#262626] p-5">
            <div className="flex items-center justify-between mb-4 border-b border-[#262626] pb-2.5">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-[#22C55E]" />
                <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">[02] CORRECTIVE_PLANS</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('corrective')}
                className="font-mono text-[11px] text-[#22C55E] hover:underline cursor-pointer"
              >
                OPEN &rarr;
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2.5 text-center font-mono">
              <div className="p-2.5 bg-[#050505] border border-[#262626]">
                <p className="text-lg font-bold text-[#F5F5F5] tabular-nums">{corrActive}</p>
                <p className="text-[10px] text-[#A1A1AA]">ACTION_NEEDED</p>
              </div>
              <div className="p-2.5 bg-[#050505] border border-[#F59E0B]/40">
                <p className="text-lg font-bold text-[#F59E0B] tabular-nums">{data.correctiveSummary?.submitted || 0}</p>
                <p className="text-[10px] text-[#F59E0B]">IN_REVIEW</p>
              </div>
              <div className="p-2.5 bg-[#050505] border border-[#22C55E]/40">
                <p className="text-lg font-bold text-[#22C55E] tabular-nums">{data.correctiveSummary?.completed || 0}</p>
                <p className="text-[10px] text-[#22C55E]">APPROVED</p>
              </div>
            </div>
          </div>

          <div className="bg-[#0D0D0D] border border-[#262626] p-5">
            <div className="flex items-center justify-between mb-3 border-b border-[#262626] pb-2.5">
              <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">[03] COMPLIANCE_VAULT</h3>
              <button
                type="button"
                onClick={() => onNavigate('compliance')}
                className="font-mono text-[11px] text-[#22C55E] hover:underline cursor-pointer"
              >
                MANAGE &rarr;
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2.5 text-center font-mono">
              <div className="p-2.5 bg-[#050505] border border-[#22C55E]/40">
                <p className="text-lg font-bold text-[#22C55E] tabular-nums">{data.complianceSummary.valid || 0}</p>
                <p className="text-[10px] text-[#22C55E]">VALID</p>
              </div>
              <div className="p-2.5 bg-[#050505] border border-[#F59E0B]/40">
                <p className="text-lg font-bold text-[#F59E0B] tabular-nums">
                  {data.complianceSummary.expiring_soon || 0}
                </p>
                <p className="text-[10px] text-[#F59E0B]">EXPIRING</p>
              </div>
              <div className="p-2.5 bg-[#050505] border border-[#EF4444]/40">
                <p className="text-lg font-bold text-[#EF4444] tabular-nums">{data.complianceSummary.expired || 0}</p>
                <p className="text-[10px] text-[#EF4444]">EXPIRED</p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-3 bg-[#0D0D0D] border border-[#262626] p-5">
          <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5] mb-3 border-b border-[#262626] pb-2.5">
            [04] APPLICATION_FUNNEL
          </h3>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.applicationBreakdown} margin={{ top: 8, right: 6, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#262626" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#A1A1AA', fontFamily: 'JetBrains Mono' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#A1A1AA', fontFamily: 'JetBrains Mono' }} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="value">
                  {data.applicationBreakdown.map((entry, i) => (
                    <Cell key={entry.name} fill={APP_COLORS[i % APP_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Contracts & Notifications */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="bg-[#0D0D0D] border border-[#262626]">
          <div className="px-5 py-3.5 border-b border-[#262626] flex items-center justify-between">
            <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">[CONTRACTS] ACTIVE_AND_EXPIRING</h3>
            <button
              type="button"
              onClick={() => onNavigate('contracts')}
              className="font-mono text-[11px] text-[#22C55E] hover:underline cursor-pointer"
            >
              ALL &rarr;
            </button>
          </div>
          {data.upcomingExpirations.length === 0 ? (
            <p className="p-6 text-xs text-[#A1A1AA] font-mono">NO ACTIVE CONTRACTS EXPIRING SOON.</p>
          ) : (
            <div className="divide-y divide-[#262626]">
              {data.upcomingExpirations.map((c) => (
                <div key={c.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-[#F5F5F5]">{c.title}</p>
                    <p className="text-[11px] font-mono text-[#A1A1AA]">
                      {c.contract_code} · {c.company_name} · ENDS {c.end_date}
                    </p>
                  </div>
                  <StatusIndicator label={c.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#0D0D0D] border border-[#262626]">
          <div className="px-5 py-3.5 border-b border-[#262626] flex items-center justify-between">
            <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">[ALERTS] RECENT_SIGNALS</h3>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="font-mono text-[11px] text-[#22C55E] hover:underline cursor-pointer"
            >
              ALL &rarr;
            </button>
          </div>
          {data.recentNotifications.length === 0 ? (
            <p className="p-6 text-xs text-[#A1A1AA] font-mono">NO UNREAD NOTIFICATIONS.</p>
          ) : (
            <div className="divide-y divide-[#262626]">
              {data.recentNotifications.map((n) => (
                <div key={n.id} className="px-5 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#F5F5F5]">{n.title}</p>
                    {!n.is_read && <span className="font-mono text-[10px] font-bold text-[#22C55E]">[UNREAD]</span>}
                  </div>
                  <p className="text-xs text-[#A1A1AA] mt-0.5">{n.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Reviews */}
      <div className="bg-[#0D0D0D] border border-[#262626]">
        <div className="px-5 py-3.5 border-b border-[#262626] flex items-center justify-between">
          <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">[REVIEWS] COMPANY_FEEDBACK</h3>
          <button
            type="button"
            onClick={() => onNavigate('reviews')}
            className="font-mono text-[11px] text-[#22C55E] hover:underline cursor-pointer"
          >
            PORTAL &rarr;
          </button>
        </div>
        {data.recentReviews.length === 0 ? (
          <p className="p-6 text-xs text-[#A1A1AA] font-mono">COMPLETED PROJECTS UNLOCK VERIFIED REVIEWS.</p>
        ) : (
          <div className="divide-y divide-[#262626]">
            {data.recentReviews.map((r) => (
              <div key={r.id} className="px-5 py-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#F5F5F5]">
                    {r.company_name} · <span className="font-normal text-[#A1A1AA]">{r.project_title}</span>
                  </p>
                  <StarRatingDisplay rating={r.rating} />
                </div>
                <p className="text-xs text-[#A1A1AA] mt-1.5">{r.feedback}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
