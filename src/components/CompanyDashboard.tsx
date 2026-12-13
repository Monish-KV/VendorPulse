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
import { AlertTriangle, ClipboardCheck, ShieldAlert, TrendingUp } from 'lucide-react';
import { apiRequest } from '../api.ts';
import type { WorkspaceTab } from '../types.ts';
import { StarRatingDisplay, StatusIndicator, formatCurrency, formatUtcTimestamp } from './ui/Primitives.tsx';

interface CompanyDashboardPayload {
  metrics: {
    totalVendors: number;
    activeProjects: number;
    completedProjects: number;
    delayedProjects: number;
    pendingApplications: number;
    expiringContracts: number;
    totalContractValue: number;
    totalPaid: number;
    outstandingPayments: number;
    avgVendorRating: number;
    totalVendorReviews: number;
    openIncidents: number;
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
  'Low Risk': '#16A34A',
  'Medium Risk': '#D97706',
  'High Risk': '#DC2626',
};

const PROJECT_COLORS = ['#1D4ED8', '#16A34A', '#DC2626', '#64748B'];

export default function CompanyDashboard({
  onNavigate,
}: {
  onNavigate: (tab: WorkspaceTab) => void;
}) {
  const [data, setData] = useState<CompanyDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<CompanyDashboardPayload>('/api/dashboard/company')
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load company analytics.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-lg text-sm text-[#DC2626]">
        {error || 'Unable to display company analytics.'}
      </div>
    );
  }

  const m = data.metrics;
  const paymentSplitData = [
    { name: 'Paid', amount: data.paymentAnalytics.paid },
    { name: 'Outstanding', amount: data.paymentAnalytics.outstanding },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white border border-[#E2E8F0] rounded-lg px-6 py-4">
        <div>
          <p className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[#1D4ED8]">
            Enterprise Control Center · Portfolio Telemetry
          </p>
          <h2 className="text-lg font-bold text-[#0F172A] mt-0.5">
            Company Governance, Risk Exposure &amp; Delivery Operations
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('risk')}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            Risk Simulator &amp; Timeline
          </button>
          <button
            type="button"
            onClick={() => onNavigate('corrective')}
            className="px-3.5 py-2 text-xs font-semibold text-[#0F172A] bg-[#F8FAFC] hover:bg-slate-100 border border-[#E2E8F0] rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            Corrective Actions ({m.activeCorrectiveActions})
          </button>
          <button
            type="button"
            onClick={() => onNavigate('audit_logs')}
            className="px-3.5 py-2 text-xs font-semibold text-[#0F172A] bg-[#F8FAFC] hover:bg-slate-100 border border-[#E2E8F0] rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            Audit Ledger
          </button>
        </div>
      </div>

      {/* Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('vendors')}
          className="bg-white border border-[#E2E8F0] rounded-lg p-4 text-left hover:border-[#1D4ED8] transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">Vendors</p>
          <p className="mt-1.5 text-2xl font-bold font-mono text-[#0F172A] tabular-nums">{m.totalVendors}</p>
          <p className="mt-1 text-xs text-[#64748B] font-mono tabular-nums">
            Avg {m.avgVendorRating > 0 ? `${m.avgVendorRating}/5` : '—'}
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
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">Contract Exposure</p>
          <p className="mt-1.5 text-xl font-bold font-mono text-[#0F172A] tabular-nums">
            {formatCurrency(m.totalContractValue)}
          </p>
          <p className={`mt-1 text-xs font-mono tabular-nums ${m.expiringContracts > 0 ? 'text-[#D97706]' : 'text-[#64748B]'}`}>
            {m.expiringContracts} expiring 7d
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('payments')}
          className="bg-white border border-[#E2E8F0] rounded-lg p-4 text-left hover:border-[#1D4ED8] transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">Outstanding Pay</p>
          <p className="mt-1.5 text-xl font-bold font-mono text-[#D97706] tabular-nums">
            {formatCurrency(m.outstandingPayments)}
          </p>
          <p className="mt-1 text-xs font-mono text-[#16A34A] tabular-nums">
            {formatCurrency(m.totalPaid)} paid
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('incidents')}
          className="bg-white border border-[#E2E8F0] rounded-lg p-4 text-left hover:border-[#1D4ED8] transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">Open Incidents</p>
          <p className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${m.openIncidents > 0 ? 'text-[#DC2626]' : 'text-[#0F172A]'}`}>
            {m.openIncidents}
          </p>
          <p className="mt-1 text-xs text-[#64748B] font-mono tabular-nums">
            {m.pendingApplications} pending bids
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('corrective')}
          className="bg-white border border-[#E2E8F0] rounded-lg p-4 text-left hover:border-[#1D4ED8] transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">Corrective Plans</p>
          <p className="mt-1.5 text-2xl font-bold font-mono text-[#1D4ED8] tabular-nums">
            {m.activeCorrectiveActions}
          </p>
          <p className={`mt-1 text-xs font-mono tabular-nums ${m.overdueCorrectiveActions > 0 ? 'text-[#DC2626]' : 'text-[#64748B]'}`}>
            {m.overdueCorrectiveActions} overdue
          </p>
        </button>
      </div>

      {/* Risk Intelligence & Exposure Visuals */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#1D4ED8]" />
              <h3 className="text-sm font-semibold text-[#0F172A]">Portfolio Risk Score Trend</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('risk')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              Timeline &amp; Simulator
            </button>
          </div>
          {data.riskTrendSeries.length === 0 ? (
            <p className="text-xs text-[#64748B] py-16 text-center">No risk history points recorded yet.</p>
          ) : (
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.riskTrendSeries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#64748B' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#64748B' }} />
                  <Tooltip formatter={(v) => `${Number(v ?? 0)} / 100`} />
                  <Area type="monotone" dataKey="avg_score" stroke="#1D4ED8" strokeWidth={2} fill="#DBEAFE" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-3 bg-white border border-[#E2E8F0] rounded-lg p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-[#0F172A]">Risk Exposure Matrix</h3>
            <button
              type="button"
              onClick={() => onNavigate('risk')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              Inspect
            </button>
          </div>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.riskDistribution}
                  dataKey="count"
                  nameKey="category"
                  cx="50%"
                  cy="50%"
                  innerRadius={40}
                  outerRadius={66}
                  paddingAngle={3}
                >
                  {data.riskDistribution.map((entry) => (
                    <Cell key={entry.category} fill={RISK_COLORS[entry.category] || '#64748B'} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 space-y-1 text-xs">
            {data.riskDistribution.map((r) => (
              <div key={r.category} className="flex items-center justify-between text-[#64748B]">
                <span>{r.category}</span>
                <span className="font-mono font-semibold text-[#0F172A] tabular-nums">{r.count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-lg p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-[#0F172A]">Delivery &amp; Payment Split</h3>
            <button
              type="button"
              onClick={() => onNavigate('contracts')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              Ledger
            </button>
          </div>
          <div className="h-32">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.projectStatusChart} margin={{ top: 4, right: 6, left: -22, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748B' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="value" radius={[3, 3, 0, 0]}>
                  {data.projectStatusChart.map((entry, idx) => (
                    <Cell key={entry.name} fill={PROJECT_COLORS[idx % PROJECT_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-4 pt-3 border-t border-[#E2E8F0] grid grid-cols-2 gap-3 text-xs">
            {paymentSplitData.map((p, idx) => (
              <div key={p.name} className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded">
                <p className="text-[#64748B]">{p.name}</p>
                <p className={`mt-0.5 font-mono font-bold tabular-nums ${idx === 0 ? 'text-[#16A34A]' : 'text-[#D97706]'}`}>
                  {formatCurrency(p.amount)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Watchlist, Corrective Actions Summary & Incidents */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#DC2626]" />
              <h3 className="text-sm font-semibold text-[#0F172A]">Elevated &amp; High-Risk Vendor Watchlist</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('risk')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              Full Risk Console
            </button>
          </div>
          {data.highRiskVendors.length === 0 ? (
            <p className="p-6 text-xs text-[#64748B]">All portfolio vendors are currently within Low Risk thresholds.</p>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {data.highRiskVendors.map((v) => (
                <div key={v.id} className="px-6 py-4 flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-[#0F172A]">{v.vendor_name}</p>
                    <p className="text-xs text-[#64748B] mt-0.5">{v.business_category}</p>
                    <p className="text-xs text-[#64748B] mt-1.5 leading-relaxed">{v.explanation}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <StatusIndicator label={v.risk_category} />
                    <p className="mt-1.5 font-mono text-xs font-bold text-[#0F172A] tabular-nums">
                      {v.risk_score}/100
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 space-y-6">
          {/* Corrective Actions Summary */}
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-[#1D4ED8]" />
                <h3 className="text-sm font-semibold text-[#0F172A]">Corrective Action Remediation</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('corrective')}
                className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
              >
                Manage Plans
              </button>
            </div>
            <div className="grid grid-cols-4 gap-3 text-center">
              <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded">
                <p className="font-mono text-lg font-bold text-[#0F172A] tabular-nums">
                  {data.correctiveActionSummary?.active || 0}
                </p>
                <p className="text-[11px] text-[#64748B]">In Progress</p>
              </div>
              <div className="p-3 bg-amber-50 border border-amber-200 rounded">
                <p className="font-mono text-lg font-bold text-[#D97706] tabular-nums">
                  {data.correctiveActionSummary?.submitted_for_review || 0}
                </p>
                <p className="text-[11px] text-[#D97706]">For Review</p>
              </div>
              <div className="p-3 bg-red-50 border border-red-200 rounded">
                <p className="font-mono text-lg font-bold text-[#DC2626] tabular-nums">
                  {data.correctiveActionSummary?.overdue || 0}
                </p>
                <p className="text-[11px] text-[#DC2626]">Overdue</p>
              </div>
              <div className="p-3 bg-green-50 border border-green-200 rounded">
                <p className="font-mono text-lg font-bold text-[#16A34A] tabular-nums">
                  {data.correctiveActionSummary?.completed || 0}
                </p>
                <p className="text-[11px] text-[#16A34A]">Completed</p>
              </div>
            </div>
          </div>

          {/* Recent Incidents */}
          <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
            <div className="px-6 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#D97706]" />
                <h3 className="text-sm font-semibold text-[#0F172A]">Recent Operational Incidents</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('incidents')}
                className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
              >
                All Incidents
              </button>
            </div>
            {data.recentIncidents.length === 0 ? (
              <p className="p-6 text-xs text-[#64748B]">No incidents reported.</p>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {data.recentIncidents.map((inc) => (
                  <div key={inc.id} className="px-6 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0F172A] truncate">{inc.title}</p>
                      <p className="text-[11px] text-[#64748B] font-mono">
                        {inc.vendor_name} · {inc.incident_date}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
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

      {/* Top Performers, Recent Activity & Reviews */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0F172A]">Top-Rated Vendors</h3>
            <button
              type="button"
              onClick={() => onNavigate('vendors')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              Directory
            </button>
          </div>
          <div className="divide-y divide-[#E2E8F0]">
            {data.topVendors.map((v) => (
              <div key={v.id} className="px-5 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#0F172A] truncate">{v.vendor_name}</p>
                  <p className="text-[11px] text-[#64748B] truncate">{v.business_category}</p>
                </div>
                <div className="text-right shrink-0">
                  <div className="flex items-center justify-end gap-1.5">
                    <StarRatingDisplay rating={v.avg_rating || 0} size={12} />
                    <span className="font-mono text-xs font-semibold text-[#0F172A] tabular-nums">
                      {v.avg_rating ? Number(v.avg_rating).toFixed(1) : '—'}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-[#64748B] tabular-nums">
                    Risk {v.risk_score ?? 0}/100
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0]">
            <h3 className="text-sm font-semibold text-[#0F172A]">Project Delivery Feed</h3>
          </div>
          {data.recentActivities.length === 0 ? (
            <p className="p-5 text-xs text-[#64748B]">No project timeline activity recorded yet.</p>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {data.recentActivities.slice(0, 5).map((act) => (
                <div key={act.id} className="px-5 py-3">
                  <p className="text-xs text-[#0F172A]">{act.event_summary}</p>
                  <p className="text-[11px] font-mono text-[#64748B] mt-1">
                    {act.project_title} · {formatUtcTimestamp(act.created_at)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0F172A]">Recent Verified Reviews</h3>
            <button
              type="button"
              onClick={() => onNavigate('reviews')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
            >
              All
            </button>
          </div>
          {data.recentReviews.length === 0 ? (
            <p className="p-5 text-xs text-[#64748B]">Completed projects unlock verified reviews.</p>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {data.recentReviews.slice(0, 4).map((rev) => (
                <div key={rev.id} className="px-5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#0F172A] truncate">{rev.vendor_name}</p>
                    <StarRatingDisplay rating={rev.rating} size={12} />
                  </div>
                  <p className="text-xs text-[#64748B] mt-1 line-clamp-2">{rev.feedback}</p>
                  <p className="text-[11px] font-mono text-[#64748B] mt-1">{rev.project_title}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
