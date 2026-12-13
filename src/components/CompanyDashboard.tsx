import React, { useEffect, useState } from 'react';
import {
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
import { apiRequest } from '../api.ts';
import type { WorkspaceTab } from '../types.ts';
import { StarRatingDisplay, StatusIndicator, formatCurrency } from './ui/Primitives.tsx';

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
}

const RISK_COLORS: Record<string, string> = {
  'Low Risk': '#16a34a',
  'Medium Risk': '#d97706',
  'High Risk': '#dc2626',
};

const PROJECT_COLORS = ['#0d9488', '#16a34a', '#dc2626', '#64748b'];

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
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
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
      {/* Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('vendors')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Registered Vendors</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{m.totalVendors}</p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Avg rating {m.avgVendorRating > 0 ? `${m.avgVendorRating}/5` : 'No reviews'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('projects')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Active / Completed Projects</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {m.activeProjects} / {m.completedProjects}
          </p>
          <p className="mt-1 text-xs text-red-700 tabular-nums">
            {m.delayedProjects} delayed
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('opportunities')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Pending Applications</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{m.pendingApplications}</p>
          <p className="mt-1 text-xs text-amber-700 tabular-nums">
            {m.expiringContracts} contracts expiring in 7d
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('payments')}
          className="bg-white border border-slate-200 rounded-xl p-5 text-left hover:border-slate-300 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">Outstanding Payments</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {formatCurrency(m.outstandingPayments)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {formatCurrency(m.totalPaid)} paid of {formatCurrency(m.totalContractValue)}
          </p>
        </button>
      </div>

      {/* Charts Row */}
      <div className="grid lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900">Vendor Risk Distribution</h3>
            <button
              type="button"
              onClick={() => onNavigate('risk')}
              className="text-xs text-teal-700 hover:underline cursor-pointer"
            >
              Inspect Risk
            </button>
          </div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.riskDistribution}
                  dataKey="count"
                  nameKey="category"
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={75}
                  paddingAngle={3}
                >
                  {data.riskDistribution.map((entry) => (
                    <Cell key={entry.category} fill={RISK_COLORS[entry.category] || '#64748b'} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap justify-center gap-4 text-xs text-slate-600">
            {data.riskDistribution.map((r) => (
              <span key={r.category} className="tabular-nums">
                {r.category}: <strong className="text-slate-900">{r.count}</strong>
              </span>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900">Project Delivery Status</h3>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="text-xs text-teal-700 hover:underline cursor-pointer"
            >
              View Projects
            </button>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.projectStatusChart} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                  {data.projectStatusChart.map((entry, idx) => (
                    <Cell key={entry.name} fill={PROJECT_COLORS[idx % PROJECT_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900">Contract Payment Analytics</h3>
            <button
              type="button"
              onClick={() => onNavigate('contracts')}
              className="text-xs text-teal-700 hover:underline cursor-pointer"
            >
              Open Ledger
            </button>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={paymentSplitData} margin={{ top: 8, right: 8, left: 6, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip formatter={(v) => formatCurrency(Number(v ?? 0))} />
                <Bar dataKey="amount" radius={[4, 4, 0, 0]}>
                  <Cell fill="#0f172a" />
                  <Cell fill="#d97706" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Watchlist & Top Performers */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Elevated &amp; High-Risk Watchlist</h3>
            <button
              type="button"
              onClick={() => onNavigate('risk')}
              className="text-xs text-blue-700 hover:underline cursor-pointer"
            >
              Risk Engine
            </button>
          </div>
          {data.highRiskVendors.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">All vendors are currently within Low Risk thresholds.</p>
          ) : (
            <div className="divide-y divide-slate-200">
              {data.highRiskVendors.map((v) => (
                <div key={v.id} className="px-6 py-4 flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{v.vendor_name}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{v.business_category}</p>
                    <p className="text-xs text-slate-600 mt-1.5">{v.explanation}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <StatusIndicator label={v.risk_category} />
                    <p className="mt-1 font-mono text-xs text-slate-700 tabular-nums">
                      Score {v.risk_score}/100
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Top-Rated Vendors</h3>
            <button
              type="button"
              onClick={() => onNavigate('reviews')}
              className="text-xs text-blue-700 hover:underline cursor-pointer"
            >
              All Reviews
            </button>
          </div>
          <div className="divide-y divide-slate-200">
            {data.topVendors.map((v) => (
              <div key={v.id} className="px-6 py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{v.vendor_name}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {v.business_category} · {v.review_count} review{v.review_count === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <div className="flex items-center justify-end gap-2">
                    <StarRatingDisplay rating={v.avg_rating || 0} />
                    <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {v.avg_rating ? Number(v.avg_rating).toFixed(1) : 'N/A'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    Risk {v.risk_score ?? 0}/100
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Activities & Recent Reviews */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Recent Project Activity</h3>
          </div>
          {data.recentActivities.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No project timeline activity recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-200">
              {data.recentActivities.map((act) => (
                <div key={act.id} className="px-6 py-3.5">
                  <p className="text-sm text-slate-900">{act.event_summary}</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {act.project_title} · {act.actor_name} · {act.created_at.slice(0, 10)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Recent Two-Way Reviews</h3>
          </div>
          {data.recentReviews.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">Completed projects can be reviewed in the Reviews module.</p>
          ) : (
            <div className="divide-y divide-slate-200">
              {data.recentReviews.map((rev) => (
                <div key={rev.id} className="px-6 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-slate-900">
                      {rev.vendor_name} · {rev.reviewer_role === 'company' ? 'Company Review' : 'Vendor Review'}
                    </p>
                    <StarRatingDisplay rating={rev.rating} />
                  </div>
                  <p className="text-xs text-slate-600 mt-1 line-clamp-2">{rev.feedback}</p>
                  <p className="text-[11px] text-slate-400 mt-1">{rev.project_title}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
