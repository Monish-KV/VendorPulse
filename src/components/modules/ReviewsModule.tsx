import React, { useEffect, useState } from 'react';
import { MessageSquarePlus } from 'lucide-react';
import { apiRequest } from '../../api.ts';
import type { ReviewRecord, UserRole } from '../../types.ts';
import { EmptyState, Modal, StarRatingDisplay, StarRatingInput, TerminalSectionHeader } from '../ui/Primitives.tsx';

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
    vendorReviews.length > 0 ? vendorReviews.reduce((a, r) => a + r.rating, 0) / vendorReviews.length : 0;
  const avgCompany =
    companyReviews.length > 0 ? companyReviews.reduce((a, r) => a + r.rating, 0) / companyReviews.length : 0;

  return (
    <div className="space-y-6">
      <TerminalSectionHeader
        prefix={role === 'company' ? '> COMPANY // PERFORMANCE' : '> VENDOR // PERFORMANCE'}
        title="[07] TWO_WAY_REVIEWS"
        subtitle="Mutual post-delivery accountability: companies rate vendors and vendors rate companies once projects reach Completed state."
        actions={
          <button
            type="button"
            disabled={eligible.length === 0}
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-40 whitespace-nowrap cursor-pointer"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>
              {eligible.length > 0 ? `WRITE REVIEW (${eligible.length} ELIGIBLE)` : 'NO COMPLETED PROJECTS PENDING'}
            </span>
          </button>
        }
      />

      {/* Analytics Split */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-[#0D0D0D] border border-[#262626] p-5">
          <p className="font-mono text-[11px] font-bold uppercase text-[#22C55E]">
            Vendor Performance Ratings (From Companies)
          </p>
          <div className="mt-2 flex items-center gap-3">
            <span className="text-3xl font-bold font-mono text-[#F5F5F5] tabular-nums">
              {avgVendor > 0 ? avgVendor.toFixed(1) : '—'}
            </span>
            <StarRatingDisplay rating={avgVendor} size={18} />
            <span className="font-mono text-xs text-[#A1A1AA] tabular-nums">({vendorReviews.length} reviews)</span>
          </div>
          <div className="mt-4 space-y-1.5">
            {[5, 4, 3, 2, 1].map((star) => {
              const count = vendorReviews.filter((r) => r.rating === star).length;
              const pct = vendorReviews.length > 0 ? (count / vendorReviews.length) * 100 : 0;
              return (
                <div key={star} className="flex items-center gap-2 text-xs">
                  <span className="w-8 font-mono text-[#A1A1AA] tabular-nums">{star}★</span>
                  <div className="flex-1 h-2 bg-[#171717] border border-[#262626] overflow-hidden">
                    <div className="h-full bg-[#F59E0B]" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="w-6 text-right font-mono text-[#A1A1AA] tabular-nums">{count}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-[#0D0D0D] border border-[#262626] p-5">
          <p className="font-mono text-[11px] font-bold uppercase text-[#22C55E]">
            Company Collaboration Ratings (From Vendors)
          </p>
          <div className="mt-2 flex items-center gap-3">
            <span className="text-3xl font-bold font-mono text-[#F5F5F5] tabular-nums">
              {avgCompany > 0 ? avgCompany.toFixed(1) : '—'}
            </span>
            <StarRatingDisplay rating={avgCompany} size={18} />
            <span className="font-mono text-xs text-[#A1A1AA] tabular-nums">({companyReviews.length} reviews)</span>
          </div>
          <div className="mt-4 space-y-1.5">
            {[5, 4, 3, 2, 1].map((star) => {
              const count = companyReviews.filter((r) => r.rating === star).length;
              const pct = companyReviews.length > 0 ? (count / companyReviews.length) * 100 : 0;
              return (
                <div key={star} className="flex items-center gap-2 text-xs">
                  <span className="w-8 font-mono text-[#A1A1AA] tabular-nums">{star}★</span>
                  <div className="flex-1 h-2 bg-[#171717] border border-[#262626] overflow-hidden">
                    <div className="h-full bg-[#22C55E]" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="w-6 text-right font-mono text-[#A1A1AA] tabular-nums">{count}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-[#EF4444]/10 border border-[#EF4444]/50 font-mono text-xs text-[#EF4444]">
          [ERROR] {error}
        </div>
      )}
      {feedbackMsg && (
        <div className="p-3 bg-[#22C55E]/10 border border-[#22C55E]/50 font-mono text-xs text-[#22C55E]">
          [OK] {feedbackMsg}
        </div>
      )}

      {/* Filter & Sort Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center border border-[#262626] bg-[#0D0D0D]">
          {[
            { id: 'all', label: 'ALL REVIEWS' },
            { id: 'company', label: 'COMPANY -> VENDOR' },
            { id: 'vendor', label: 'VENDOR -> COMPANY' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id)}
              className={`px-3 py-1.5 font-mono text-[11px] font-bold border-r last:border-r-0 border-[#262626] cursor-pointer ${
                roleFilter === tab.id ? 'bg-[#22C55E] text-black' : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="px-3 py-1.5 font-mono text-xs text-[#F5F5F5] border border-[#262626] bg-[#050505] focus:border-[#22C55E] focus:outline-none"
        >
          <option value="date_desc">SORT: NEWEST FIRST</option>
          <option value="rating_desc">SORT: HIGHEST RATING</option>
          <option value="rating_asc">SORT: LOWEST RATING</option>
        </select>
      </div>

      {loading ? (
        <div className="h-44 bg-[#0D0D0D] border border-[#262626] animate-pulse" />
      ) : reviews.length === 0 ? (
        <EmptyState
          title="No reviews recorded yet"
          description="Only completed projects can be reviewed, ensuring one verified review per party."
        />
      ) : (
        <div className="space-y-3">
          {reviews.map((r) => (
            <div key={r.id} className="bg-[#0D0D0D] border border-[#262626] p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-sm font-bold text-[#F5F5F5]">
                    {r.reviewer_role === 'company'
                      ? `${r.company_name} -> ${r.vendor_name}`
                      : `${r.vendor_name} -> ${r.company_name}`}
                  </p>
                  <p className="font-mono text-[11px] text-[#A1A1AA] mt-0.5">
                    PROJECT: {r.project_title} · REVIEWER: {r.reviewer_name} · {r.created_at.slice(0, 10)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <StarRatingDisplay rating={r.rating} size={15} />
                  <span className="font-mono text-xs font-bold text-[#F5F5F5] tabular-nums">{r.rating}.0</span>
                </div>
              </div>
              <p className="mt-3 text-sm text-[#A1A1AA] leading-relaxed">{r.feedback}</p>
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
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Completed Project
            </label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            >
              {eligible.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({role === 'company' ? p.vendor_name : p.company_name})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1.5">
              Overall Star Rating
            </label>
            <StarRatingInput value={rating} onChange={setRating} />
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Written Feedback
            </label>
            <textarea
              rows={4}
              required
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="Share concrete observations on delivery quality, communication, and timeliness..."
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 font-mono text-xs font-semibold text-[#A1A1AA] bg-[#050505] border border-[#262626] cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              className="px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
            >
              SUBMIT VERIFIED REVIEW
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
