import React, { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Download, Plus, Upload } from 'lucide-react';
import { apiRequest, downloadProtectedFile } from '../../api.ts';
import type { CorrectiveAction, UserRole, VendorProfile } from '../../types.ts';
import { EmptyState, Modal, StatusIndicator, formatUtcTimestamp } from '../ui/Primitives.tsx';

export default function CorrectiveActionsModule({ role }: { role: UserRole }) {
  const [actions, setActions] = useState<CorrectiveAction[]>([]);
  const [vendors, setVendors] = useState<VendorProfile[]>([]);
  const [statusFilter, setStatusFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Company Create Corrective Action Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    vendor_id: 0,
    title: '',
    description: '',
    related_risk_factor: 'Overdue Milestones & Delivery Delays',
    assigned_party: '',
    due_date: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    priority: 'High' as 'Low' | 'Medium' | 'High' | 'Critical',
  });

  // Vendor Update / Submit Modal
  const [vendorAction, setVendorAction] = useState<CorrectiveAction | null>(null);
  const [vendorStatus, setVendorStatus] = useState<'In Progress' | 'Submitted for Review'>('In Progress');
  const [vendorNotes, setVendorNotes] = useState('');
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);

  // Company Review Modal
  const [reviewAction, setReviewAction] = useState<CorrectiveAction | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'Approve' | 'Reject'>('Approve');
  const [reviewNotes, setReviewNotes] = useState('');

  async function loadAll() {
    setLoading(true);
    try {
      const rows = await apiRequest<CorrectiveAction[]>(
        `/api/corrective-actions?status=${encodeURIComponent(statusFilter)}`
      );
      setActions(rows);
      if (role === 'company') {
        const vRows = await apiRequest<VendorProfile[]>('/api/vendors');
        setVendors(vRows);
        if (vRows.length > 0 && createForm.vendor_id === 0) {
          setCreateForm((prev) => ({
            ...prev,
            vendor_id: vRows[0].id,
            assigned_party: vRows[0].vendor_name,
          }));
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load corrective actions.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [statusFilter]);

  async function handleCreateAction(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      await apiRequest('/api/corrective-actions', {
        method: 'POST',
        body: JSON.stringify(createForm),
      });
      setCreateOpen(false);
      setCreateForm((prev) => ({ ...prev, title: '', description: '' }));
      setFeedback('Corrective action created, assigned to vendor, and logged to audit trail.');
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create corrective action.');
    }
  }

  async function handleVendorUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!vendorAction) return;
    setError(null);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append('status', vendorStatus);
      fd.append('vendor_notes', vendorNotes);
      if (evidenceFile) {
        fd.append('evidence_file', evidenceFile);
      }
      await apiRequest(`/api/corrective-actions/${vendorAction.id}/vendor-update`, {
        method: 'PATCH',
        body: fd,
      });
      setVendorAction(null);
      setVendorNotes('');
      setEvidenceFile(null);
      setFeedback(`Corrective action updated to "${vendorStatus}". Company notified.`);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to submit corrective action update.');
    }
  }

  async function handleCompanyReview(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewAction) return;
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ message: string; riskAssessment: { riskScore: number; riskCategory: string } }>(
        `/api/corrective-actions/${reviewAction.id}/company-review`,
        {
          method: 'PATCH',
          body: JSON.stringify({ decision: reviewDecision, company_review_notes: reviewNotes }),
        }
      );
      setReviewAction(null);
      setReviewNotes('');
      setFeedback(
        `${res.message} Risk evaluated from underlying operational factors: ${res.riskAssessment.riskScore}/100 (${res.riskAssessment.riskCategory}).`
      );
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to review corrective action.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0F172A]">Vendor Corrective Action Management</h2>
          <p className="text-sm text-[#64748B]">
            {role === 'company'
              ? 'Assign remediation plans linked to risk drivers, review vendor evidence, and verify completion.'
              : 'Track assigned remediation items, submit progress notes with evidence, and request verification review.'}
          </p>
        </div>

        {role === 'company' && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Assign Corrective Action</span>
          </button>
        )}
      </div>

      {/* Status Filter Bar */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E2E8F0] rounded-lg w-fit">
        {['All', 'Pending', 'In Progress', 'Submitted for Review', 'Overdue', 'Completed'].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
              statusFilter === st ? 'bg-[#1D4ED8] text-white' : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-[#DC2626]">{error}</div>}
      {feedback && (
        <div className="p-3 bg-green-50 border border-green-200 rounded-md text-xs text-[#16A34A]">{feedback}</div>
      )}

      {loading ? (
        <div className="h-56 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
      ) : actions.length === 0 ? (
        <EmptyState
          title="No corrective actions in this view"
          description={
            role === 'company'
              ? 'Assign a structured corrective action plan to remediate overdue milestones, expired compliance, or incidents.'
              : 'You have no corrective action plans matching this status filter.'
          }
          actionLabel={role === 'company' ? 'Assign Corrective Action' : undefined}
          onAction={role === 'company' ? () => setCreateOpen(true) : undefined}
        />
      ) : (
        <div className="space-y-4">
          {actions.map((ca) => (
            <div key={ca.id} className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#64748B]">CA-{String(ca.id).padStart(4, '0')}</span>
                    <h3 className="text-base font-bold text-[#0F172A]">{ca.title}</h3>
                    <StatusIndicator label={ca.priority} />
                    <StatusIndicator label={ca.status} />
                    {ca.is_demo === 1 && <span className="text-[11px] text-[#64748B]">· Demo</span>}
                  </div>
                  <p className="text-xs text-[#64748B]">
                    {role === 'company' ? `Vendor: ${ca.vendor_name}` : `Company: ${ca.company_name}`} · Risk Factor:{' '}
                    <strong className="text-[#0F172A]">{ca.related_risk_factor}</strong> · Assigned:{' '}
                    <span className="text-[#0F172A]">{ca.assigned_party}</span> · Due{' '}
                    <span className={`font-mono font-semibold ${ca.status === 'Overdue' ? 'text-[#DC2626]' : 'text-[#0F172A]'}`}>
                      {ca.due_date}
                    </span>
                  </p>
                  <p className="text-sm text-[#0F172A] pt-1 leading-relaxed">{ca.description}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {ca.evidence_file_path && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadProtectedFile(
                          `/api/corrective-actions/${ca.id}/evidence`,
                          ca.evidence_original_filename || 'corrective-evidence'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F172A] bg-[#F8FAFC] hover:bg-slate-100 border border-[#E2E8F0] rounded-md cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Evidence</span>
                    </button>
                  )}

                  {role === 'vendor' && ca.status !== 'Completed' && (
                    <button
                      type="button"
                      onClick={() => {
                        setVendorAction(ca);
                        setVendorStatus('Submitted for Review');
                        setVendorNotes(ca.vendor_notes || '');
                        setEvidenceFile(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Update / Submit Evidence</span>
                    </button>
                  )}

                  {role === 'company' && ca.status !== 'Completed' && (
                    <button
                      type="button"
                      onClick={() => {
                        setReviewAction(ca);
                        setReviewDecision('Approve');
                        setReviewNotes(ca.company_review_notes || '');
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Review &amp; Sign Off</span>
                    </button>
                  )}
                </div>
              </div>

              {(ca.vendor_notes || ca.company_review_notes) && (
                <div className="grid md:grid-cols-2 gap-3 text-xs">
                  {ca.vendor_notes && (
                    <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded">
                      <p className="font-semibold text-[#0F172A]">Latest Vendor Submission</p>
                      <p className="text-[#64748B] mt-1">{ca.vendor_notes}</p>
                    </div>
                  )}
                  {ca.company_review_notes && (
                    <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded">
                      <p className="font-semibold text-[#0F172A]">Company Verification Notes</p>
                      <p className="text-[#64748B] mt-1">{ca.company_review_notes}</p>
                    </div>
                  )}
                </div>
              )}

              {/* Activity Timeline */}
              {ca.updates && ca.updates.length > 0 && (
                <div className="pt-3 border-t border-[#E2E8F0]">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B] mb-2 flex items-center gap-1.5">
                    <ClipboardCheck className="w-3.5 h-3.5 text-[#1D4ED8]" />
                    <span>Remediation Audit Trail ({ca.updates.length})</span>
                  </p>
                  <div className="space-y-1.5">
                    {ca.updates.slice(0, 4).map((u) => (
                      <div key={u.id} className="text-xs flex flex-wrap items-center justify-between gap-2 text-[#64748B]">
                        <span>
                          <strong className="text-[#0F172A]">{u.actor_name}</strong> ({u.actor_role}) →{' '}
                          <span className="font-medium text-[#1D4ED8]">{u.status_after}</span>: {u.note}
                          {u.evidence_filename ? ` [File: ${u.evidence_filename}]` : ''}
                        </span>
                        <span className="font-mono text-[11px]">{formatUtcTimestamp(u.created_at)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Company Create Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Assign Corrective Action Plan"
        subtitle="Note: Vendor risk scores only improve when underlying delivery, compliance, or incident metrics recover."
      >
        <form onSubmit={handleCreateAction} className="space-y-3.5 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Target Vendor</label>
              <select
                value={createForm.vendor_id}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  const v = vendors.find((x) => x.id === id);
                  setCreateForm({
                    ...createForm,
                    vendor_id: id,
                    assigned_party: v?.vendor_name || createForm.assigned_party,
                  });
                }}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md bg-white"
              >
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.vendor_name} (Risk: {v.risk_score ?? 0})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Priority</label>
              <select
                value={createForm.priority}
                onChange={(e) =>
                  setCreateForm({ ...createForm, priority: e.target.value as 'Low' | 'Medium' | 'High' | 'Critical' })
                }
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md bg-white"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Action Title</label>
            <input
              type="text"
              required
              value={createForm.title}
              onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
              placeholder="e.g., Renew ISO 27001 Certificate & Recover Milestone Schedule"
              className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Linked Risk Factor</label>
              <select
                value={createForm.related_risk_factor}
                onChange={(e) => setCreateForm({ ...createForm, related_risk_factor: e.target.value })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md bg-white"
              >
                <option>Overdue Milestones &amp; Delivery Delays</option>
                <option>Expired Compliance Documentation</option>
                <option>Unresolved Security or SLA Incident</option>
                <option>Low Service Quality Rating</option>
                <option>Contractual SLA Governance</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Due Date</label>
              <input
                type="date"
                required
                value={createForm.due_date}
                onChange={(e) => setCreateForm({ ...createForm, due_date: e.target.value })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Assigned Responsible Party</label>
            <input
              type="text"
              required
              value={createForm.assigned_party}
              onChange={(e) => setCreateForm({ ...createForm, assigned_party: e.target.value })}
              className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Required Remediation Steps</label>
            <textarea
              rows={3}
              required
              value={createForm.description}
              onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
              placeholder="Specify exact deliverables and evidence needed to close this corrective action..."
              className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
            >
              Assign Corrective Action
            </button>
          </div>
        </form>
      </Modal>

      {/* Vendor Progress & Evidence Modal */}
      <Modal
        open={Boolean(vendorAction)}
        onClose={() => setVendorAction(null)}
        title={`Update Plan: ${vendorAction?.title || ''}`}
        subtitle="Submit progress notes and attach supporting remediation evidence (PDF, PNG, JPG, DOC, TXT)."
      >
        <form onSubmit={handleVendorUpdate} className="space-y-3.5 text-sm">
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Submission Status</label>
            <select
              value={vendorStatus}
              onChange={(e) => setVendorStatus(e.target.value as 'In Progress' | 'Submitted for Review')}
              className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md bg-white"
            >
              <option value="In Progress">Save Progress (In Progress)</option>
              <option value="Submitted for Review">Request Company Verification (Submitted for Review)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Remediation Progress Notes</label>
            <textarea
              rows={3}
              required
              value={vendorNotes}
              onChange={(e) => setVendorNotes(e.target.value)}
              placeholder="Detail concrete remediation actions completed..."
              className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Upload Supporting Evidence (Optional)</label>
            <input
              type="file"
              onChange={(e) => setEvidenceFile(e.target.files?.[0] || null)}
              className="w-full text-xs text-[#64748B] file:mr-3 file:py-1.5 file:px-3 file:rounded file:border file:border-[#E2E8F0] file:bg-[#F8FAFC] file:text-[#0F172A]"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setVendorAction(null)}
              className="px-4 py-2 text-xs font-semibold text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
            >
              Submit Update
            </button>
          </div>
        </form>
      </Modal>

      {/* Company Review Modal */}
      <Modal
        open={Boolean(reviewAction)}
        onClose={() => setReviewAction(null)}
        title={`Verify Corrective Action: ${reviewAction?.title || ''}`}
        subtitle="Approving completion verifies remediation and triggers re-evaluation of underlying operational risk factors."
      >
        <form onSubmit={handleCompanyReview} className="space-y-3.5 text-sm">
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Verification Decision</label>
            <select
              value={reviewDecision}
              onChange={(e) => setReviewDecision(e.target.value as 'Approve' | 'Reject')}
              className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md bg-white"
            >
              <option value="Approve">Approve &amp; Mark Completed</option>
              <option value="Reject">Return to Vendor for Additional Work</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Verification Notes</label>
            <textarea
              rows={3}
              required
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              placeholder="Document review findings and whether underlying delays/documents/incidents have been resolved..."
              className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setReviewAction(null)}
              className="px-4 py-2 text-xs font-semibold text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
            >
              Submit Decision
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
