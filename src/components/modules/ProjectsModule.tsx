import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckSquare, FileCheck, Plus, Square } from 'lucide-react';
import { apiRequest } from '../../api.ts';
import type { ProjectMilestone, ProjectRecord, UserRole } from '../../types.ts';
import { EmptyState, Modal, StatusIndicator, TerminalSectionHeader } from '../ui/Primitives.tsx';

export default function ProjectsModule({ role }: { role: UserRole }) {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [milestoneProject, setMilestoneProject] = useState<ProjectRecord | null>(null);
  const [msForm, setMsForm] = useState({
    title: '',
    description: '',
    due_date: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
  });

  // Delay reason modal for projects marked Delayed
  const [delayModalProject, setDelayModalProject] = useState<ProjectRecord | null>(null);
  const [projectDelayReason, setProjectDelayReason] = useState('');

  // Milestone completion evidence / delay note modal
  const [editingMilestone, setEditingMilestone] = useState<ProjectMilestone | null>(null);
  const [msUpdateForm, setMsUpdateForm] = useState({
    is_completed: false,
    completion_evidence: '',
    delay_reason: '',
  });

  async function loadProjects() {
    setLoading(true);
    try {
      const rows = await apiRequest<ProjectRecord[]>(`/api/projects?status=${encodeURIComponent(statusFilter)}`);
      setProjects(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load projects.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProjects();
  }, [statusFilter]);

  function openMilestoneModal(ms: ProjectMilestone, targetCompleted?: boolean) {
    setEditingMilestone(ms);
    setMsUpdateForm({
      is_completed: targetCompleted !== undefined ? targetCompleted : Boolean(ms.is_completed),
      completion_evidence: ms.completion_evidence || '',
      delay_reason: ms.delay_reason || '',
    });
  }

  async function handleSaveMilestoneUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!editingMilestone) return;
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(`/api/milestones/${editingMilestone.id}`, {
        method: 'PATCH',
        body: JSON.stringify(msUpdateForm),
      });
      setEditingMilestone(null);
      setFeedback('Milestone updated and vendor risk recalculated.');
      await loadProjects();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update milestone.');
    }
  }

  async function handleStatusChange(project: ProjectRecord, nextStatus: string) {
    if (nextStatus === 'Delayed') {
      setDelayModalProject(project);
      setProjectDelayReason(project.delay_reason || '');
      return;
    }
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(`/api/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setFeedback(`Project "${project.title}" updated to ${nextStatus}.`);
      await loadProjects();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update project status.');
    }
  }

  async function handleSaveProjectDelay(e: React.FormEvent) {
    e.preventDefault();
    if (!delayModalProject) return;
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(`/api/projects/${delayModalProject.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'Delayed', delay_reason: projectDelayReason }),
      });
      setDelayModalProject(null);
      setProjectDelayReason('');
      setFeedback('Project marked Delayed with documented delay rationale.');
      await loadProjects();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save project delay reason.');
    }
  }

  async function handleAddMilestone(e: React.FormEvent) {
    e.preventDefault();
    if (!milestoneProject) return;
    setError(null);
    try {
      await apiRequest(`/api/projects/${milestoneProject.id}/milestones`, {
        method: 'POST',
        body: JSON.stringify(msForm),
      });
      setMilestoneProject(null);
      setMsForm({
        title: '',
        description: '',
        due_date: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
      });
      setFeedback('Milestone added to delivery schedule.');
      await loadProjects();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to add milestone.');
    }
  }

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <TerminalSectionHeader
        prefix={role === 'company' ? '> COMPANY // PROJECTS' : '> VENDOR // PROJECTS'}
        title="[05] PROJECT_DELIVERY_&_MILESTONES"
        subtitle="Track delivery schedules, completion evidence, delay rationales, overdue detection, and audit history."
        actions={
          <div className="flex items-center border border-[#262626] bg-[#0D0D0D] overflow-x-auto">
            {['All', 'In Progress', 'Completed', 'Delayed', 'Not Started'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 font-mono text-[11px] font-bold border-r last:border-r-0 border-[#262626] whitespace-nowrap cursor-pointer ${
                  statusFilter === st ? 'bg-[#22C55E] text-black' : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
                }`}
              >
                {st.toUpperCase()}
              </button>
            ))}
          </div>
        }
      />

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
        <div className="h-60 bg-[#0D0D0D] border border-[#262626] animate-pulse" />
      ) : projects.length === 0 ? (
        <EmptyState
          title="No projects in this status"
          description="Projects are created automatically when a company approves a vendor proposal."
        />
      ) : (
        <div className="space-y-4">
          {projects.map((p) => (
            <div key={p.id} className="bg-[#0D0D0D] border border-[#262626] p-5 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="font-mono text-sm font-bold text-[#F5F5F5]">{p.title}</h3>
                    <StatusIndicator label={p.status} />
                    {p.is_demo === 1 && <span className="font-mono text-[10px] text-[#A1A1AA]">[DEMO]</span>}
                  </div>
                  <p className="font-mono text-[11px] text-[#A1A1AA] mt-1">
                    {role === 'company' ? `VENDOR: ${p.vendor_name}` : `COMPANY: ${p.company_name}`} · START{' '}
                    {p.start_date} · DEADLINE <strong className="text-[#F5F5F5]">{p.deadline}</strong>
                  </p>
                  <p className="text-sm text-[#A1A1AA] mt-2">{p.description}</p>
                  {p.delay_reason && (
                    <div className="mt-2.5 p-2.5 bg-[#EF4444]/10 border border-[#EF4444]/40 text-xs text-[#F5F5F5] flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-[#EF4444] shrink-0 mt-0.5" />
                      <div>
                        <span className="font-mono text-[11px] font-bold text-[#EF4444] uppercase mr-1.5">
                          DELAY_REASON:
                        </span>
                        <span>{p.delay_reason}</span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <select
                    value={p.status}
                    onChange={(e) => handleStatusChange(p, e.target.value)}
                    className="px-3 py-1.5 font-mono text-xs font-semibold text-[#F5F5F5] border border-[#262626] bg-[#050505] focus:border-[#22C55E] focus:outline-none"
                  >
                    <option value="Not Started">Not Started</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                    <option value="Delayed">Delayed</option>
                  </select>
                  {p.status === 'Delayed' && (
                    <button
                      type="button"
                      onClick={() => {
                        setDelayModalProject(p);
                        setProjectDelayReason(p.delay_reason || '');
                      }}
                      className="px-2.5 py-1.5 font-mono text-[11px] font-semibold text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/50 cursor-pointer"
                    >
                      EDIT DELAY NOTE
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setMilestoneProject(p)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>MILESTONE</span>
                  </button>
                </div>
              </div>

              {/* Progress Bar */}
              <div>
                <div className="flex items-center justify-between font-mono text-xs mb-1.5">
                  <span className="text-[#A1A1AA]">OVERALL COMPLETION</span>
                  <span className="font-bold text-[#F5F5F5] tabular-nums">{p.progress_percent}%</span>
                </div>
                <div className="w-full h-2 bg-[#171717] border border-[#262626] overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      p.status === 'Delayed'
                        ? 'bg-[#EF4444]'
                        : p.status === 'Completed'
                        ? 'bg-[#22C55E]'
                        : 'bg-[#F59E0B]'
                    }`}
                    style={{ width: `${p.progress_percent}%` }}
                  />
                </div>
              </div>

              {/* Milestones + History Split */}
              <div className="grid lg:grid-cols-2 gap-6 pt-3 border-t border-[#262626]">
                <div>
                  <h4 className="font-mono text-xs font-bold uppercase text-[#22C55E] mb-3">
                    Milestones ({p.milestones.filter((m) => m.is_completed).length}/{p.milestones.length})
                  </h4>
                  {p.milestones.length === 0 ? (
                    <p className="text-xs text-[#A1A1AA]">No milestones added yet.</p>
                  ) : (
                    <ul className="space-y-2.5">
                      {p.milestones.map((ms) => {
                        const isOverdue = !ms.is_completed && ms.due_date < today;
                        return (
                          <li key={ms.id} className="p-2.5 bg-[#050505] border border-[#262626] text-xs space-y-1.5">
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="flex items-start gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => openMilestoneModal(ms, ms.is_completed === 0)}
                                  className="mt-0.5 text-[#A1A1AA] hover:text-[#22C55E] cursor-pointer"
                                  aria-label={`Update milestone ${ms.title}`}
                                >
                                  {ms.is_completed ? (
                                    <CheckSquare className="w-4 h-4 text-[#22C55E]" />
                                  ) : (
                                    <Square className="w-4 h-4 text-[#52525B]" />
                                  )}
                                </button>
                                <div>
                                  <p
                                    className={
                                      ms.is_completed
                                        ? 'line-through text-[#71717A] font-mono'
                                        : 'font-semibold text-[#F5F5F5]'
                                    }
                                  >
                                    {ms.title}
                                  </p>
                                  <p className="font-mono text-[11px] text-[#A1A1AA]">
                                    DUE {ms.due_date}
                                    {isOverdue && <span className="ml-2 text-[#EF4444] font-bold">[OVERDUE]</span>}
                                    {ms.description ? ` · ${ms.description}` : ''}
                                  </p>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => openMilestoneModal(ms)}
                                className="px-2 py-1 font-mono text-[10px] font-semibold text-[#A1A1AA] hover:text-[#F5F5F5] border border-[#262626] shrink-0 cursor-pointer"
                              >
                                EVIDENCE / NOTE
                              </button>
                            </div>

                            {ms.completion_evidence && (
                              <p className="font-mono text-[11px] text-[#22C55E] pl-6 flex items-start gap-1.5">
                                <FileCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>Evidence: {ms.completion_evidence}</span>
                              </p>
                            )}
                            {ms.delay_reason && (
                              <p className="font-mono text-[11px] text-[#F59E0B] pl-6">
                                Delay note: {ms.delay_reason}
                              </p>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                <div>
                  <h4 className="font-mono text-xs font-bold uppercase text-[#A1A1AA] mb-3">Project History</h4>
                  {p.history.length === 0 ? (
                    <p className="text-xs text-[#A1A1AA]">No updates logged yet.</p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {p.history.slice(0, 6).map((h) => (
                        <li key={h.id} className="p-2 bg-[#050505] border border-[#262626] text-[#A1A1AA]">
                          <span className="font-mono font-semibold text-[#F5F5F5]">{h.actor_name}:</span>{' '}
                          {h.event_summary}{' '}
                          <span className="font-mono text-[10px] text-[#71717A]">({h.created_at.slice(0, 10)})</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Milestone Modal */}
      <Modal
        open={Boolean(milestoneProject)}
        onClose={() => setMilestoneProject(null)}
        title={`Add Milestone: ${milestoneProject?.title || ''}`}
      >
        <form onSubmit={handleAddMilestone} className="space-y-3.5 text-sm">
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Milestone Title
            </label>
            <input
              type="text"
              required
              value={msForm.title}
              onChange={(e) => setMsForm({ ...msForm, title: e.target.value })}
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">Due Date</label>
            <input
              type="date"
              required
              value={msForm.due_date}
              onChange={(e) => setMsForm({ ...msForm, due_date: e.target.value })}
              className="w-full px-3 py-2 text-xs font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Description
            </label>
            <textarea
              rows={2}
              value={msForm.description}
              onChange={(e) => setMsForm({ ...msForm, description: e.target.value })}
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setMilestoneProject(null)}
              className="px-4 py-2 font-mono text-xs font-semibold text-[#A1A1AA] bg-[#050505] border border-[#262626] cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              className="px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
            >
              ADD MILESTONE
            </button>
          </div>
        </form>
      </Modal>

      {/* Milestone Evidence & Delay Modal */}
      <Modal
        open={Boolean(editingMilestone)}
        onClose={() => setEditingMilestone(null)}
        title={`Milestone Verification: ${editingMilestone?.title || ''}`}
        subtitle="Attach completion evidence or document delay rationale. Updates project progress & risk score."
      >
        <form onSubmit={handleSaveMilestoneUpdate} className="space-y-3.5 text-sm">
          <label className="flex items-center gap-2.5 p-3 bg-[#050505] border border-[#262626] cursor-pointer">
            <input
              type="checkbox"
              checked={msUpdateForm.is_completed}
              onChange={(e) => setMsUpdateForm({ ...msUpdateForm, is_completed: e.target.checked })}
              className="accent-[#22C55E]"
            />
            <span className="font-mono text-xs font-bold text-[#F5F5F5]">MARK MILESTONE COMPLETED</span>
          </label>

          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Completion Evidence / Deliverable Reference
            </label>
            <textarea
              rows={2}
              value={msUpdateForm.completion_evidence}
              onChange={(e) => setMsUpdateForm({ ...msUpdateForm, completion_evidence: e.target.value })}
              placeholder="e.g., Signed UAT signoff memo #402, deployment checksum, or artifact URL..."
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Delay Reason (If Overdue or Slipped)
            </label>
            <textarea
              rows={2}
              value={msUpdateForm.delay_reason}
              onChange={(e) => setMsUpdateForm({ ...msUpdateForm, delay_reason: e.target.value })}
              placeholder="Explain root cause and revised remediation timeline..."
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setEditingMilestone(null)}
              className="px-4 py-2 font-mono text-xs font-semibold text-[#A1A1AA] bg-[#050505] border border-[#262626] cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              className="px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
            >
              SAVE MILESTONE
            </button>
          </div>
        </form>
      </Modal>

      {/* Project Delay Reason Modal */}
      <Modal
        open={Boolean(delayModalProject)}
        onClose={() => setDelayModalProject(null)}
        title={`Mark Project Delayed: ${delayModalProject?.title || ''}`}
        subtitle="Documenting project delay updates audit history and recalculates vendor delivery risk."
      >
        <form onSubmit={handleSaveProjectDelay} className="space-y-3.5 text-sm">
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Delay Reason
            </label>
            <textarea
              rows={3}
              required
              value={projectDelayReason}
              onChange={(e) => setProjectDelayReason(e.target.value)}
              placeholder="Specify blocker, dependency, or schedule variance..."
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setDelayModalProject(null)}
              className="px-4 py-2 font-mono text-xs font-semibold text-[#A1A1AA] bg-[#050505] border border-[#262626] cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              className="px-4 py-2 font-mono text-xs font-bold text-white bg-[#EF4444] hover:bg-[#DC2626] cursor-pointer"
            >
              CONFIRM DELAYED STATUS
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
