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
import { ClipboardCheck, ShieldAlert, TrendingUp } from 'lucide-react';
import { apiRequest } from '../api.ts';
import type { ContractRecord, NotificationRecord, RiskAssessment, WorkspaceTab } from '../types.ts';
import { StarRatingDisplay, StatusIndicator, formatCurrency } from './ui/Primitives.tsx';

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

const APP_COLORS = ['#16A34A', '#D97706', '#DC2626'];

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
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-24 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-lg text-sm text-[#DC2626]">
        {error || 'Unable to load vendor dashboard.'}
      </div>
    );
  }

  const m = data.metrics;
  const corrActive = (data.correctiveSummary?.pending || 0) + (data.correctiveSummary?.in_progress || 0) + (data.correctiveSummary?.overdue || 0);
  const timelineChartData = data.riskTimeline.map((pt) => ({
    date: pt.recorded_at.slice(0, 10),
    score: pt.risk_score,
  }));

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white border border-[#E2E8F0] rounded-lg px-6 py-4">
        <div>
          <p className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#1D4ED8]">
            Vendor Portal · Delivery &amp; Compliance Readiness
          </p>
          <h2 className="text-lg font-bold text-[#0F172A] mt-0.5">
            Opportunities, Contracts, Risk Standing &amp; Remediation Progress
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('opportunities')}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer whitespace-nowrap"
          >
            Browse Opportunities ({m.openOpportunities})
          </button>
          <button
            type="button"
            onClick={() => onNavigate('corrective')}
            className="px-3.5 py-2 text-xs font-semibold text-[#0F172A] bg-[#F8FAFC] hover:bg-slate-100 border border-[#E2E8F0] rounded-md cursor-pointer whitespace-nowrap"
          >
            Corrective Actions ({corrActive})
          </button>
        </div>
      </div>

      {/* Vendor Operational Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('opportunities')}
          className="bg-white border border-[#E2E8F0] rounded-lg p-4 text-left hover:border-[#1D4ED8] transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">Opportunities</p>
          <p className="mt-1.5 text-2xl font-bold font-mono text-[#0F172A] tabular-nums">{m.openOpportunities}</p>
          <p className="mt-1 text-xs font-mono text-[#64748B] tabular-nums">
            {m.submittedApplications} bids ({m.approvedApplications} won)
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('projects')}
          className="bg-white border border-[#E2E8F0] rounded-lg p-4 text-left hover:border-[#1D4ED8] transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">Projects</p>
          <p className="mt-1.5 text-2xl font-bold font-mono text-[#0F172A] tabular-nums">
            {m.activeProjects} <span className="text-sm font-normal text-[#64748B]">/ {m.completedProjects}</span>
          </p>
          <p className={`mt-1 text-xs font-mono tabular-nums ${m.delayedProjects > 0 ? 'text-[#DC2626]' : 'text-[#16A34A]'}`}>
            {m.delayedProjects} delayed
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('contracts')}
          className="bg-white border border-[#E2E8F0] rounded-lg p-4 text-left hover:border-[#1D4ED8] transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">Contract Value</p>
          <p className="mt-1.5 text-xl font-bold font-mono text-[#0F172A] tabular-nums">
            {formatCurrency(m.totalContractValue)}
          </p>
          <p className="mt-1 text-xs font-mono text-[#64748B] tabular-nums">
            {m.currentContracts} active · {m.expiringContracts} expiring
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('payments')}
          className="bg-white border border-[#E2E8F0] rounded-lg p-4 text-left hover:border-[#1D4ED8] transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">Payments Received</p>
          <p className="mt-1.5 text-xl font-bold font-mono text-[#16A34A] tabular-nums">
            {formatCurrency(m.paymentsReceived)}
          </p>
          <p className="mt-1 text-xs font-mono text-[#D97706] tabular-nums">
            {formatCurrency(m.outstandingPayments)} pending
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reviews')}
          className="bg-white border border-[#E2E8F0] rounded-lg p-4 text-left hover:border-[#1D4ED8] transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">Company Rating</p>
          <div className="mt-1.5 flex items-center gap-2">
            <span className="text-2xl font-bold font-mono text-[#0F172A] tabular-nums">
              {m.avgRating > 0 ? m.avgRating.toFixed(1) : '—'}
            </span>
            {m.avgRating > 0 && <StarRatingDisplay rating={m.avgRating} size={13} />}
          </div>
          <p className="mt-1 text-xs font-mono text-[#64748B] tabular-nums">
            {m.reviewCount} review{m.reviewCount === 1 ? '' : 's'}
          </p>
        </button>
      </div>

      {/* Risk Standing + Risk Trend + Corrective Actions + Compliance */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#1D4ED8]" />
                <h3 className="text-sm font-semibold text-[#0F172A]">Your Risk Standing &amp; Trajectory</h3>
              </div>
              <StatusIndicator label={data.risk.riskCategory} />
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-3xl font-bold font-mono text-[#0F172A] tabular-nums">{data.risk.riskScore}</span>
              <span className="text-xs font-mono text-[#64748B]">/ 100</span>
            </div>
            <p className="mt-1.5 text-xs text-[#64748B] leading-relaxed">{data.risk.explanation}</p>

            {timelineChartData.length > 0 && (
              <div className="mt-4 h-32">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timelineChartData} margin={{ top: 4, right: 6, left: -24, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#64748B' }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#64748B' }} />
                    <Tooltip formatter={(v) => `${Number(v ?? 0)} / 100`} />
                    <Area type="monotone" dataKey="score" stroke="#1D4ED8" strokeWidth={2} fill="#DBEAFE" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('risk')}
            className="mt-4 text-xs font-semibold text-[#1D4ED8] hover:underline text-left cursor-pointer flex items-center gap-1"
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Inspect Risk Factors &amp; Historical Timeline</span>
          </button>
        </div>

        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-[#1D4ED8]" />
                <h3 className="text-sm font-semibold text-[#0F172A]">Assigned Corrective Actions</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('corrective')}
                className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
              >
                Open Plans
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded">
                <p className="font-mono text-lg font-bold text-[#0F172A] tabular-nums">{corrActive}</p>
                <p className="text-[11px] text-[#64748B]">Action Needed</p>
              </div>
              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded">
                <p className="font-mono text-lg font-bold text-[#D97706] tabular-nums">
                  {data.correctiveSummary?.submitted || 0}
                </p>
                <p className="text-[11px] text-[#D97706]">In Review</p>
              </div>
              <div className="p-2.5 bg-green-50 border border-green-200 rounded">
                <p className="font-mono text-lg font-bold text-[#16A34A] tabular-nums">
                  {data.correctiveSummary?.completed || 0}
                </p>
                <p className="text-[11px] text-[#16A34A]">Approved</p>
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-lg p-6">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-[#0F172A]">Compliance Vault Readiness</h3>
              <button
                type="button"
                onClick={() => onNavigate('compliance')}
                className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
              >
                Manage Docs
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="p-2.5 bg-green-50 border border-green-200 rounded">
                <p className="text-lg font-bold font-mono text-[#16A34A] tabular-nums">{data.complianceSummary.valid || 0}</p>
                <p className="text-[11px] text-[#16A34A]">Valid</p>
              </div>
              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded">
                <p className="text-lg font-bold font-mono text-[#D97706] tabular-nums">{data.complianceSummary.expiring_soon || 0}</p>
                <p className="text-[11px] text-[#D97706]">Expiring</p>
              </div>
              <div className="p-2.5 bg-red-50 border border-red-200 rounded">
                <p className="text-lg font-bold font-mono text-[#DC2626] tabular-nums">{data.complianceSummary.expired || 0}</p>
                <p className="text-[11px] text-[#DC2626]">Expired</p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-3 bg-white border border-[#E2E8F0] rounded-lg p-6">
          <h3 className="text-sm font-semibold text-[#0F172A] mb-3">Application Funnel</h3>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.applicationBreakdown} margin={{ top: 8, right: 6, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="value" radius={[3, 3, 0, 0]}>
                  {data.applicationBreakdown.map((entry, i) => (
                    <Cell key={entry.name} fill={APP_COLORS[i % APP_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Upcoming Expirations, Reviews & Notifications */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="px-6 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0F172A]">Active &amp; Expiring Contracts</h3>
            <button
              type="button"
              onClick={() => onNavigate('contracts')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              All Contracts
            </button>
          </div>
          {data.upcomingExpirations.length === 0 ? (
            <p className="p-6 text-xs text-[#64748B]">No active contracts expiring soon.</p>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {data.upcomingExpirations.map((c) => (
                <div key={c.id} className="px-6 py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-[#0F172A]">{c.title}</p>
                    <p className="text-xs font-mono text-[#64748B]">
                      {c.contract_code} · {c.company_name} · Ends {c.end_date}
                    </p>
                  </div>
                  <StatusIndicator label={c.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="px-6 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0F172A]">Recent Alerts</h3>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>
          {data.recentNotifications.length === 0 ? (
            <p className="p-6 text-xs text-[#64748B]">You are caught up on all notifications.</p>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {data.recentNotifications.map((n) => (
                <div key={n.id} className="px-6 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-[#0F172A]">{n.title}</p>
                    {!n.is_read && <span className="text-[11px] font-semibold text-[#1D4ED8]">Unread</span>}
                  </div>
                  <p className="text-xs text-[#64748B] mt-0.5">{n.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Company Feedback Received */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
        <div className="px-6 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#0F172A]">Recent Company Performance Reviews</h3>
          <button
            type="button"
            onClick={() => onNavigate('reviews')}
            className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
          >
            Reviews Portal
          </button>
        </div>
        {data.recentReviews.length === 0 ? (
          <p className="p-6 text-xs text-[#64748B]">Company ratings and feedback appear here once projects complete.</p>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {data.recentReviews.map((r) => (
              <div key={r.id} className="px-6 py-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#0F172A]">
                    {r.company_name} · <span className="font-normal text-[#64748B]">{r.project_title}</span>
                  </p>
                  <StarRatingDisplay rating={r.rating} />
                </div>
                <p className="text-xs text-[#64748B] mt-1.5">{r.feedback}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
