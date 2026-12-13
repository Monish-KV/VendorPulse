import React, { useEffect, useState } from 'react';
import { CheckSquare, Plus, Square } from 'lucide-react';
import { apiRequest } from '../../api.ts';
import type { ProjectRecord, UserRole } from '../../types.ts';
import { EmptyState, Modal, StatusIndicator } from '../ui/Primitives.tsx';

export default function ProjectsModule({ role }: { role: UserRole }) {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [milestoneProject, setMilestoneProject] = useState<ProjectRecord | null>(null);
  const [msForm, setMsForm] = useState({
    title: '',
    description: '',
    due_date: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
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

  async function toggleMilestone(milestoneId: number, currentCompleted: number) {
    try {
      await apiRequest(`/api/milestones/${milestoneId}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_completed: currentCompleted === 0 }),
      });
      await loadProjects();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update milestone.');
    }
  }

  async function handleStatusChange(projectId: number, nextStatus: string) {
    try {
      await apiRequest(`/api/projects/${projectId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadProjects();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update project status.');
    }
  }

  async function handleAddMilestone(e: React.FormEvent) {
    e.preventDefault();
    if (!milestoneProject) return;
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
      await loadProjects();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to add milestone.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Project Delivery &amp; Milestones</h2>
          <p className="text-sm text-slate-500">
            Track project milestones, automatic overdue detection, progress percentages, and audit history.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {['All', 'In Progress', 'Completed', 'Delayed', 'Not Started'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">{error}</div>}

      {loading ? (
        <div className="h-60 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : projects.length === 0 ? (
        <EmptyState
          title="No projects in this status"
          description="Projects are created automatically when a company approves a vendor proposal."
        />
      ) : (
        <div className="space-y-5">
          {projects.map((p) => (
            <div key={p.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-base font-bold text-slate-900">{p.title}</h3>
                    <StatusIndicator label={p.status} />
                    {p.is_demo === 1 && <span className="text-[11px] text-slate-400">· Demo</span>}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {role === 'company' ? `Vendor: ${p.vendor_name}` : `Company: ${p.company_name}`} · Start{' '}
                    {p.start_date} · Deadline <strong className="text-slate-700">{p.deadline}</strong>
                  </p>
                  <p className="text-sm text-slate-600 mt-2">{p.description}</p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <select
                    value={p.status}
                    onChange={(e) => handleStatusChange(p.id, e.target.value)}
                    className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Not Started">Not Started</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                    <option value="Delayed">Delayed</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setMilestoneProject(p)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Milestone</span>
                  </button>
                </div>
              </div>

              {/* Progress Bar */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-700">Overall Completion</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">{p.progress_percent}%</span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      p.status === 'Delayed'
                        ? 'bg-[#DC2626]'
                        : p.status === 'Completed'
                        ? 'bg-[#16A34A]'
                        : 'bg-[#1D4ED8]'
                    }`}
                    style={{ width: `${p.progress_percent}%` }}
                  />
                </div>
              </div>

              {/* Milestones + History Split */}
              <div className="grid lg:grid-cols-2 gap-6 pt-2 border-t border-slate-100">
                <div>
                  <h4 className="text-xs font-semibold text-slate-700 mb-2.5">
                    Milestones ({p.milestones.filter((m) => m.is_completed).length}/{p.milestones.length})
                  </h4>
                  {p.milestones.length === 0 ? (
                    <p className="text-xs text-slate-500">No milestones added yet.</p>
                  ) : (
                    <ul className="space-y-2">
                      {p.milestones.map((ms) => (
                        <li key={ms.id} className="flex items-start gap-2.5 text-xs">
                          <button
                            type="button"
                            onClick={() => toggleMilestone(ms.id, ms.is_completed)}
                            className="mt-0.5 text-slate-700 hover:text-[#1D4ED8] cursor-pointer"
                            aria-label={`Toggle milestone ${ms.title}`}
                          >
                            {ms.is_completed ? (
                              <CheckSquare className="w-4 h-4 text-emerald-600" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-400" />
                            )}
                          </button>
                          <div className="flex-1">
                            <p className={ms.is_completed ? 'line-through text-slate-400' : 'font-medium text-slate-800'}>
                              {ms.title}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Due {ms.due_date}
                              {ms.description ? ` · ${ms.description}` : ''}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-slate-700 mb-2.5">Project History</h4>
                  {p.history.length === 0 ? (
                    <p className="text-xs text-slate-500">No updates logged yet.</p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {p.history.slice(0, 4).map((h) => (
                        <li key={h.id} className="text-slate-600">
                          <span className="font-medium text-slate-800">{h.actor_name}:</span> {h.event_summary}{' '}
                          <span className="text-[11px] text-slate-400">({h.created_at.slice(0, 10)})</span>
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

      <Modal
        open={Boolean(milestoneProject)}
        onClose={() => setMilestoneProject(null)}
        title={`Add Milestone: ${milestoneProject?.title || ''}`}
      >
        <form onSubmit={handleAddMilestone} className="space-y-3.5 text-sm">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Milestone Title</label>
            <input
              type="text"
              required
              value={msForm.title}
              onChange={(e) => setMsForm({ ...msForm, title: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
            <input
              type="date"
              required
              value={msForm.due_date}
              onChange={(e) => setMsForm({ ...msForm, due_date: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <textarea
              rows={2}
              value={msForm.description}
              onChange={(e) => setMsForm({ ...msForm, description: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setMilestoneProject(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
            >
              Add Milestone
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
