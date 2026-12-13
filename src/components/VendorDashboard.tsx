import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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
  applicationBreakdown: Array<{ name: string; value: number }>;
}

const APP_COLORS = ['#16a34a', '#d97706', '#dc2626'];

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
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
        {error || 'Unable to load vendor dashboard.'}
      </div>
    );
  }

  const m = data.metrics;

  return (
    <div className="space-y-6">
      {/* Vendor Operational Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('opportunities')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Available Opportunities</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{m.openOpportunities}</p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {m.submittedApplications} bids ({m.approvedApplications} approved)
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('projects')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Active / Completed Work</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {m.activeProjects} / {m.completedProjects}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {m.delayedProjects} delayed
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('contracts')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Total Contract Value</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {formatCurrency(m.totalContractValue)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {m.currentContracts} current · {m.expiringContracts} expiring soon
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('payments')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Payments Received</p>
          <p className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
            {formatCurrency(m.paymentsReceived)}
          </p>
          <p className="mt-1 text-xs text-amber-700 tabular-nums">
            {formatCurrency(m.outstandingPayments)} outstanding
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reviews')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Average Company Rating</p>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              {m.avgRating > 0 ? m.avgRating.toFixed(1) : '—'}
            </span>
            {m.avgRating > 0 && <StarRatingDisplay rating={m.avgRating} />}
          </div>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {m.reviewCount} verified review{m.reviewCount === 1 ? '' : 's'}
          </p>
        </button>
      </div>

      {/* Risk Standing + Compliance + Application Funnel */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Your Risk Standing</h3>
              <StatusIndicator label={data.risk.riskCategory} />
            </div>
            <p className="mt-4 text-3xl font-bold font-mono text-slate-900 tabular-nums">
              {data.risk.riskScore} <span className="text-sm font-normal text-slate-500">/ 100</span>
            </p>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">{data.risk.explanation}</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('risk')}
            className="mt-5 text-xs font-medium text-teal-700 hover:underline text-left cursor-pointer"
          >
            Inspect risk factors &amp; recommendations
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Compliance Vault Status</h3>
              <button
                type="button"
                onClick={() => onNavigate('compliance')}
                className="text-xs text-blue-700 hover:underline cursor-pointer"
              >
                Manage Docs
              </button>
            </div>
            <div className="mt-5 grid grid-cols-3 gap-3 text-center">
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
                <p className="text-xl font-bold text-emerald-800 tabular-nums">{data.complianceSummary.valid || 0}</p>
                <p className="text-[11px] text-emerald-700 mt-0.5">Valid</p>
              </div>
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
                <p className="text-xl font-bold text-amber-800 tabular-nums">{data.complianceSummary.expiring_soon || 0}</p>
                <p className="text-[11px] text-amber-700 mt-0.5">Expiring</p>
              </div>
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                <p className="text-xl font-bold text-red-800 tabular-nums">{data.complianceSummary.expired || 0}</p>
                <p className="text-[11px] text-red-700 mt-0.5">Expired</p>
              </div>
            </div>
          </div>
          <p className="mt-4 text-xs text-slate-500">
            Total tracked compliance certificates: <strong className="text-slate-900 tabular-nums">{data.complianceSummary.total || 0}</strong>
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Application Success Overview</h3>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.applicationBreakdown} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Bar dataKey="value" radius={[4, 4, 0, 0]}>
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
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Upcoming Contract Expirations</h3>
            <button
              type="button"
              onClick={() => onNavigate('contracts')}
              className="text-xs text-blue-700 hover:underline cursor-pointer"
            >
              All Contracts
            </button>
          </div>
          {data.upcomingExpirations.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No active contracts expiring soon.</p>
          ) : (
            <div className="divide-y divide-slate-200">
              {data.upcomingExpirations.map((c) => (
                <div key={c.id} className="px-6 py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{c.title}</p>
                    <p className="text-xs text-slate-500">
                      {c.contract_code} · {c.company_name} · Ends {c.end_date}
                    </p>
                  </div>
                  <StatusIndicator label={c.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Recent Notifications</h3>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="text-xs text-blue-700 hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>
          {data.recentNotifications.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">You are caught up on all notifications.</p>
          ) : (
            <div className="divide-y divide-slate-200">
              {data.recentNotifications.map((n) => (
                <div key={n.id} className="px-6 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-slate-900">{n.title}</p>
                    {!n.is_read && <span className="text-[11px] font-semibold text-teal-700">Unread</span>}
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Company Feedback Received */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Recent Company Feedback</h3>
          <button
            type="button"
            onClick={() => onNavigate('reviews')}
            className="text-xs text-blue-700 hover:underline cursor-pointer"
          >
            Reviews Portal
          </button>
        </div>
        {data.recentReviews.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">Company ratings and feedback will appear here once projects are completed.</p>
        ) : (
          <div className="divide-y divide-slate-200">
            {data.recentReviews.map((r) => (
              <div key={r.id} className="px-6 py-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">
                    {r.company_name} · <span className="font-normal text-slate-600">{r.project_title}</span>
                  </p>
                  <StarRatingDisplay rating={r.rating} />
                </div>
                <p className="text-xs text-slate-600 mt-1.5">{r.feedback}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
