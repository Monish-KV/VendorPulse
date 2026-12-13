import React, { useEffect, useState } from 'react';
import { MessageSquarePlus } from 'lucide-react';
import { apiRequest } from '../../api.ts';
import type { ReviewRecord, UserRole } from '../../types.ts';
import { EmptyState, Modal, StarRatingDisplay, StarRatingInput } from '../ui/Primitives.tsx';

interface EligibleProject {
  id: number;
  title: string;
  company_name: string;
  vendor_name: string;
}

export default function ReviewsModule({ role }: { role: UserRole }) {
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [eligible, setEligible] = useState<EligibleProject[]>([]);
  const [sort, setSort] = useState('date_desc');
  const [roleFilter, setRoleFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [projectId, setProjectId] = useState(0);
  const [rating, setRating] = useState(5);
  const [feedback, setFeedback] = useState('');

  async function loadReviews() {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ sort, reviewer_role: roleFilter });
      const data = await apiRequest<{ reviews: ReviewRecord[]; eligibleProjects: EligibleProject[] }>(
        `/api/reviews?${qs.toString()}`
      );
      setReviews(data.reviews);
      setEligible(data.eligibleProjects);
      if (data.eligibleProjects.length > 0) {
        setProjectId(data.eligibleProjects[0].id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load reviews.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReviews();
  }, [sort, roleFilter]);

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({ project_id: projectId, rating, feedback }),
      });
      setModalOpen(false);
      setFeedback('');
      setRating(5);
      setFeedbackMsg('Verified review submitted and risk assessment updated.');
      await loadReviews();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to submit review.');
    }
  }

  const vendorReviews = reviews.filter((r) => r.reviewer_role === 'company');
  const companyReviews = reviews.filter((r) => r.reviewer_role === 'vendor');
  const avgVendor =
    vendorReviews.length > 0
      ? vendorReviews.reduce((a, r) => a + r.rating, 0) / vendorReviews.length
      : 0;
  const avgCompany =
    companyReviews.length > 0
      ? companyReviews.reduce((a, r) => a + r.rating, 0) / companyReviews.length
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Two-Way Performance Reviews</h2>
          <p className="text-sm text-slate-500">
            Mutual accountability: companies rate vendors and vendors rate companies once projects complete.
          </p>
        </div>

        <button
          type="button"
          disabled={eligible.length === 0}
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-50 rounded-lg whitespace-nowrap cursor-pointer"
        >
          <MessageSquarePlus className="w-4 h-4" />
          <span>
            {eligible.length > 0
              ? `Write Review (${eligible.length} eligible)`
              : 'No Completed Projects Pending Review'}
          </span>
        </button>
      </div>

      {/* Analytics Split */}
      <div className="grid md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <p className="text-xs font-semibold text-[#1D4ED8]">Vendor Performance Ratings (From Companies)</p>
          <div className="mt-2 flex items-center gap-3">
            <span className="text-3xl font-bold font-mono text-slate-900 tabular-nums">
              {avgVendor > 0 ? avgVendor.toFixed(1) : '—'}
            </span>
            <StarRatingDisplay rating={avgVendor} size={18} />
            <span className="text-xs text-slate-500 tabular-nums">({vendorReviews.length} reviews)</span>
          </div>
          <div className="mt-4 space-y-1.5">
            {[5, 4, 3, 2, 1].map((star) => {
              const count = vendorReviews.filter((r) => r.rating === star).length;
              const pct = vendorReviews.length > 0 ? (count / vendorReviews.length) * 100 : 0;
              return (
                <div key={star} className="flex items-center gap-2 text-xs">
                  <span className="w-8 font-mono text-slate-600 tabular-nums">{star}★</span>
                  <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-amber-400" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="w-6 text-right font-mono text-slate-500 tabular-nums">{count}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <p className="text-xs font-semibold text-[#1D4ED8]">Company Collaboration Ratings (From Vendors)</p>
          <div className="mt-2 flex items-center gap-3">
            <span className="text-3xl font-bold font-mono text-slate-900 tabular-nums">
              {avgCompany > 0 ? avgCompany.toFixed(1) : '—'}
            </span>
            <StarRatingDisplay rating={avgCompany} size={18} />
            <span className="text-xs text-slate-500 tabular-nums">({companyReviews.length} reviews)</span>
          </div>
          <div className="mt-4 space-y-1.5">
            {[5, 4, 3, 2, 1].map((star) => {
              const count = companyReviews.filter((r) => r.rating === star).length;
              const pct = companyReviews.length > 0 ? (count / companyReviews.length) * 100 : 0;
              return (
                <div key={star} className="flex items-center gap-2 text-xs">
                  <span className="w-8 font-mono text-slate-600 tabular-nums">{star}★</span>
                  <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-blue-500" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="w-6 text-right font-mono text-slate-500 tabular-nums">{count}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">{error}</div>}
      {feedbackMsg && (
        <div className="p-3 bg-green-50 border border-green-200 rounded-md text-xs text-[#16A34A]">{feedbackMsg}</div>
      )}

      {/* Filter & Sort Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {[
            { id: 'all', label: 'All Reviews' },
            { id: 'company', label: 'Company → Vendor' },
            { id: 'vendor', label: 'Vendor → Company' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                roleFilter === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
        >
          <option value="date_desc">Newest First</option>
          <option value="rating_desc">Highest Rating</option>
          <option value="rating_asc">Lowest Rating</option>
        </select>
      </div>

      {loading ? (
        <div className="h-44 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : reviews.length === 0 ? (
        <EmptyState
          title="No reviews recorded yet"
          description="Only completed projects can be reviewed, ensuring one verified review per party."
        />
      ) : (
        <div className="space-y-3">
          {reviews.map((r) => (
            <div key={r.id} className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {r.reviewer_role === 'company'
                      ? `${r.company_name} reviewed ${r.vendor_name}`
                      : `${r.vendor_name} reviewed ${r.company_name}`}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Project: {r.project_title} · Reviewer: {r.reviewer_name} · {r.created_at.slice(0, 10)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <StarRatingDisplay rating={r.rating} size={16} />
                  <span className="font-mono text-xs font-semibold text-slate-800 tabular-nums">{r.rating}.0</span>
                </div>
              </div>
              <p className="mt-3 text-sm text-slate-700 leading-relaxed">{r.feedback}</p>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={role === 'company' ? 'Review Vendor Performance' : 'Review Company Experience'}
        subtitle="Reviews are permanent and can only be submitted once per completed project."
      >
        <form onSubmit={handleSubmitReview} className="space-y-4 text-sm">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Completed Project</label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(Number(e.target.value))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {eligible.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({role === 'company' ? p.vendor_name : p.company_name})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Overall Star Rating</label>
            <StarRatingInput value={rating} onChange={setRating} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Written Feedback</label>
            <textarea
              rows={4}
              required
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="Share concrete observations on delivery quality, communication, and timeliness..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
            >
              Submit Verified Review
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
