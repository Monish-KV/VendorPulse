import React, { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Download, Plus, Upload } from 'lucide-react';
import { apiRequest, downloadProtectedFile } from '../../api.ts';
import type { CorrectiveAction, UserRole, VendorProfile } from '../../types.ts';
import { EmptyState, Modal, StatusIndicator, TerminalSectionHeader, formatUtcTimestamp } from '../ui/Primitives.tsx';

export default function CorrectiveActionsModule({ role }: { role: UserRole }) {
  const [actions, setActions] = useState<CorrectiveAction[]>([]);
  const [vendors, setVendors] = useState<VendorProfile[]>([]);
  const [statusFilter, setStatusFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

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

  const [vendorAction, setVendorAction] = useState<CorrectiveAction | null>(null);
  const [vendorStatus, setVendorStatus] = useState<'In Progress' | 'Submitted for Review'>('In Progress');
  const [vendorNotes, setVendorNotes] = useState('');
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);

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
        `${res.message} Risk evaluated from operational factors: ${res.riskAssessment.riskScore}/100 (${res.riskAssessment.riskCategory}).`
      );
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to review corrective action.');
    }
  }

  return (
    <div className="space-y-6">
      <TerminalSectionHeader
        prefix={role === 'company' ? '> COMPANY // REMEDIATION' : '> VENDOR // REMEDIATION'}
        title="[09] CORRECTIVE_ACTION_PLANS"
        subtitle={
          role === 'company'
            ? 'Assign remediation plans linked to risk drivers, inspect vendor evidence artifacts, and verify closure.'
            : 'Track assigned remediation items, submit progress notes with supporting evidence, and request verification.'
        }
        actions={
          role === 'company' ? (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>ASSIGN CORRECTIVE ACTION</span>
            </button>
          ) : undefined
        }
      />

      {/* Status Filter Bar */}
      <div className="flex flex-wrap items-center border border-[#262626] bg-[#0D0D0D] w-fit">
        {['All', 'Pending', 'In Progress', 'Submitted for Review', 'Overdue', 'Completed'].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 font-mono text-[11px] font-bold border-r last:border-r-0 border-[#262626] cursor-pointer ${
              statusFilter === st ? 'bg-[#22C55E] text-black' : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
            }`}
          >
            {st.toUpperCase()}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3 bg-[#EF4444]/10 border border-[#EF4444]/50 font-mono text-xs text-[#EF4444]">
          [ERROR] {error}
        </div>
      )}
      {feedback && (
        <div className="p-3 bg-[#22C55E]/10 border border-[#22C55E]/50 font-mono text-xs text-[#22C55E]">
          [OK] {feedback}
        </div>
      )}

      {loading ? (
        <div className="h-56 bg-[#0D0D0D] border border-[#262626] animate-pulse" />
      ) : actions.length === 0 ? (
        <EmptyState
          title="No corrective actions in this view"
          description={
            role === 'company'
              ? 'Assign a structured corrective action plan to remediate overdue milestones, expired compliance, or incidents.'
              : 'You have no corrective action plans matching this status filter.'
          }
          actionLabel={role === 'company' ? 'ASSIGN CORRECTIVE ACTION' : undefined}
          onAction={role === 'company' ? () => setCreateOpen(true) : undefined}
        />
      ) : (
        <div className="space-y-4">
          {actions.map((ca) => (
            <div key={ca.id} className="bg-[#0D0D0D] border border-[#262626] p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#22C55E]">
                      CA-{String(ca.id).padStart(4, '0')}
                    </span>
                    <h3 className="font-mono text-sm font-bold text-[#F5F5F5]">{ca.title}</h3>
                    <StatusIndicator label={ca.priority} />
                    <StatusIndicator label={ca.status} />
                    {ca.is_demo === 1 && <span className="font-mono text-[10px] text-[#A1A1AA]">[DEMO]</span>}
                  </div>
                  <p className="font-mono text-[11px] text-[#A1A1AA]">
                    {role === 'company' ? `VENDOR: ${ca.vendor_name}` : `COMPANY: ${ca.company_name}`} · DRIVER:{' '}
                    <strong className="text-[#F5F5F5]">{ca.related_risk_factor}</strong> · OWNER:{' '}
                    <span className="text-[#F5F5F5]">{ca.assigned_party}</span> · DUE{' '}
                    <span className={`font-bold ${ca.status === 'Overdue' ? 'text-[#EF4444]' : 'text-[#F5F5F5]'}`}>
                      {ca.due_date}
                    </span>
                  </p>
                  <p className="text-sm text-[#F5F5F5] pt-1 leading-relaxed">{ca.description}</p>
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
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-xs font-semibold text-[#F5F5F5] bg-[#050505] hover:bg-[#171717] border border-[#262626] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>EVIDENCE</span>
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
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>SUBMIT EVIDENCE</span>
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
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>REVIEW &amp; SIGN OFF</span>
                    </button>
                  )}
                </div>
              </div>

              {(ca.vendor_notes || ca.company_review_notes) && (
                <div className="grid md:grid-cols-2 gap-3 text-xs">
                  {ca.vendor_notes && (
                    <div className="p-3 bg-[#050505] border border-[#262626]">
                      <p className="font-mono text-[10px] font-bold uppercase text-[#22C55E]">
                        Latest Vendor Submission
                      </p>
                      <p className="text-[#F5F5F5] mt-1">{ca.vendor_notes}</p>
                    </div>
                  )}
                  {ca.company_review_notes && (
                    <div className="p-3 bg-[#050505] border border-[#262626]">
                      <p className="font-mono text-[10px] font-bold uppercase text-[#A1A1AA]">
                        Company Verification Notes
                      </p>
                      <p className="text-[#F5F5F5] mt-1">{ca.company_review_notes}</p>
                    </div>
                  )}
                </div>
              )}

              {/* Activity Timeline */}
              {ca.updates && ca.updates.length > 0 && (
                <div className="pt-3 border-t border-[#262626]">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA] mb-2 flex items-center gap-1.5">
                    <ClipboardCheck className="w-3.5 h-3.5 text-[#22C55E]" />
                    <span>Remediation Audit Trail ({ca.updates.length})</span>
                  </p>
                  <div className="space-y-1.5">
                    {ca.updates.slice(0, 4).map((u) => (
                      <div key={u.id} className="text-xs flex flex-wrap items-center justify-between gap-2 text-[#A1A1AA]">
                        <span>
                          <strong className="font-mono text-[#F5F5F5]">{u.actor_name}</strong> ({u.actor_role}) -&gt;{' '}
                          <span className="font-mono font-semibold text-[#22C55E]">{u.status_after}</span>: {u.note}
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
        subtitle="Vendor risk scores only improve when underlying delivery, compliance, or incident metrics recover."
      >
        <form onSubmit={handleCreateAction} className="space-y-3.5 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Target Vendor
              </label>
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
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              >
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.vendor_name} (Risk: {v.risk_score ?? 0})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Priority
              </label>
              <select
                value={createForm.priority}
                onChange={(e) =>
                  setCreateForm({ ...createForm, priority: e.target.value as 'Low' | 'Medium' | 'High' | 'Critical' })
                }
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Action Title
            </label>
            <input
              type="text"
              required
              value={createForm.title}
              onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
              placeholder="e.g., Renew ISO 27001 Certificate & Recover Milestone Schedule"
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Linked Risk Factor
              </label>
              <select
                value={createForm.related_risk_factor}
                onChange={(e) => setCreateForm({ ...createForm, related_risk_factor: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              >
                <option>Overdue Milestones &amp; Delivery Delays</option>
                <option>Expired Compliance Documentation</option>
                <option>Unresolved Security or SLA Incident</option>
                <option>Low Service Quality Rating</option>
                <option>Contractual SLA Governance</option>
              </select>
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Due Date
              </label>
              <input
                type="date"
                required
                value={createForm.due_date}
                onChange={(e) => setCreateForm({ ...createForm, due_date: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Assigned Responsible Party
            </label>
            <input
              type="text"
              required
              value={createForm.assigned_party}
              onChange={(e) => setCreateForm({ ...createForm, assigned_party: e.target.value })}
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Required Remediation Steps
            </label>
            <textarea
              rows={3}
              required
              value={createForm.description}
              onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
              placeholder="Specify exact deliverables and evidence needed to close this corrective action..."
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 font-mono text-xs font-semibold text-[#A1A1AA] bg-[#050505] border border-[#262626] cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              className="px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
            >
              ASSIGN CORRECTIVE ACTION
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
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Submission Status
            </label>
            <select
              value={vendorStatus}
              onChange={(e) => setVendorStatus(e.target.value as 'In Progress' | 'Submitted for Review')}
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            >
              <option value="In Progress">Save Progress (In Progress)</option>
              <option value="Submitted for Review">Request Company Verification (Submitted for Review)</option>
            </select>
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Remediation Progress Notes
            </label>
            <textarea
              rows={3}
              required
              value={vendorNotes}
              onChange={(e) => setVendorNotes(e.target.value)}
              placeholder="Detail concrete remediation actions completed..."
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Upload Supporting Evidence (Optional)
            </label>
            <input
              type="file"
              onChange={(e) => setEvidenceFile(e.target.files?.[0] || null)}
              className="w-full text-xs text-[#A1A1AA] file:mr-3 file:py-1.5 file:px-3 file:border file:border-[#262626] file:bg-[#050505] file:text-[#F5F5F5] file:font-mono"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setVendorAction(null)}
              className="px-4 py-2 font-mono text-xs font-semibold text-[#A1A1AA] bg-[#050505] border border-[#262626] cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              className="px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
            >
              SUBMIT UPDATE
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
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Verification Decision
            </label>
            <select
              value={reviewDecision}
              onChange={(e) => setReviewDecision(e.target.value as 'Approve' | 'Reject')}
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            >
              <option value="Approve">Approve &amp; Mark Completed</option>
              <option value="Reject">Return to Vendor for Additional Work</option>
            </select>
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Verification Notes
            </label>
            <textarea
              rows={3}
              required
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              placeholder="Document review findings and whether underlying delays/documents/incidents have been resolved..."
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setReviewAction(null)}
              className="px-4 py-2 font-mono text-xs font-semibold text-[#A1A1AA] bg-[#050505] border border-[#262626] cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              className="px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
            >
              SUBMIT DECISION
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
