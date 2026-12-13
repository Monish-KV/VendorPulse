import React, { useEffect, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { apiRequest } from '../../api.ts';
import type { UserRole, WorkApplication, WorkOpportunity } from '../../types.ts';
import { EmptyState, Modal, StatusIndicator, formatCurrency } from '../ui/Primitives.tsx';

export default function OpportunitiesModule({
  role,
  onProjectCreated,
}: {
  role: UserRole;
  onProjectCreated?: () => void;
}) {
  const [opportunities, setOpportunities] = useState<WorkOpportunity[]>([]);
  const [applications, setApplications] = useState<WorkApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [activeSubTab, setActiveSubTab] = useState<'opportunities' | 'applications'>('opportunities');
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Company create/edit opportunity modal
  const [oppModalOpen, setOppModalOpen] = useState(false);
  const [editingOpp, setEditingOpp] = useState<WorkOpportunity | null>(null);
  const [oppForm, setOppForm] = useState({
    title: '',
    category: 'Cybersecurity & Cloud',
    description: '',
    requirements: '',
    budget: 25000,
    deadline: new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10),
    status: 'Open' as 'Open' | 'Closed',
  });

  // Vendor apply modal
  const [applyingOpp, setApplyingOpp] = useState<WorkOpportunity | null>(null);
  const [applyForm, setApplyForm] = useState({
    proposal: '',
    expected_cost: 24000,
    estimated_days: 30,
  });

  async function loadAll() {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ search, category });
      const [opps, apps] = await Promise.all([
        apiRequest<WorkOpportunity[]>(`/api/opportunities?${qs.toString()}`),
        apiRequest<WorkApplication[]>('/api/applications'),
      ]);
      setOpportunities(opps);
      setApplications(apps);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load opportunities.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [category]);

  function openNewOppModal() {
    setEditingOpp(null);
    setOppForm({
      title: '',
      category: 'Cybersecurity & Cloud',
      description: '',
      requirements: '',
      budget: 25000,
      deadline: new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10),
      status: 'Open',
    });
    setOppModalOpen(true);
  }

  function openEditOppModal(opp: WorkOpportunity) {
    setEditingOpp(opp);
    setOppForm({
      title: opp.title,
      category: opp.category,
      description: opp.description,
      requirements: opp.requirements,
      budget: opp.budget,
      deadline: opp.deadline,
      status: opp.status,
    });
    setOppModalOpen(true);
  }

  async function handleSaveOpportunity(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      if (editingOpp) {
        await apiRequest(`/api/opportunities/${editingOpp.id}`, {
          method: 'PUT',
          body: JSON.stringify(oppForm),
        });
        setFeedback('Work opportunity updated.');
      } else {
        await apiRequest('/api/opportunities', {
          method: 'POST',
          body: JSON.stringify(oppForm),
        });
        setFeedback('Work opportunity published.');
      }
      setOppModalOpen(false);
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save opportunity.');
    }
  }

  async function handleDeleteOpportunity(id: number) {
    try {
      await apiRequest(`/api/opportunities/${id}`, { method: 'DELETE' });
      setFeedback('Opportunity deleted.');
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete opportunity.');
    }
  }

  async function handleSubmitApplication(e: React.FormEvent) {
    e.preventDefault();
    if (!applyingOpp) return;
    setError(null);
    try {
      await apiRequest(`/api/opportunities/${applyingOpp.id}/apply`, {
        method: 'POST',
        body: JSON.stringify(applyForm),
      });
      setApplyingOpp(null);
      setFeedback('Proposal submitted and company notified.');
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to submit proposal.');
    }
  }

  async function handleDecision(appId: number, decision: 'Approved' | 'Rejected') {
    setError(null);
    try {
      const res = await apiRequest<{ message: string; projectId: number | null }>(`/api/applications/${appId}/decision`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      setFeedback(
        decision === 'Approved'
          ? 'Application approved! A new project and starter milestones were automatically created.'
          : 'Application declined and vendor notified.'
      );
      await loadAll();
      if (decision === 'Approved' && res.projectId && onProjectCreated) {
        onProjectCreated();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Decision failed.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {role === 'company' ? 'Work Opportunities & Vendor Bids' : 'Work Marketplace & Applications'}
          </h2>
          <p className="text-sm text-slate-500">
            {role === 'company'
              ? 'Publish scoped work packages and approve proposals to automatically launch projects.'
              : 'Browse open opportunities, submit costed proposals, and track approval status.'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveSubTab('opportunities')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeSubTab === 'opportunities' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Opportunities ({opportunities.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('applications')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeSubTab === 'applications' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {role === 'company' ? 'Applications' : 'My Applications'} ({applications.length})
            </button>
          </div>

          {role === 'company' && (
            <button
              type="button"
              onClick={openNewOppModal}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Publish Opportunity</span>
            </button>
          )}
        </div>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">{error}</div>}
      {feedback && (
        <div className="p-3 bg-green-50 border border-green-200 rounded-md text-xs text-[#16A34A]">{feedback}</div>
      )}

      {activeSubTab === 'opportunities' && (
        <>
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3">
            <div className="flex-1 flex items-center gap-2 border border-slate-300 rounded-lg px-3 py-1.5">
              <Search className="w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadAll()}
                placeholder="Search opportunities by title, company, or scope..."
                className="w-full text-sm focus:outline-none"
              />
              <button type="button" onClick={loadAll} className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer">
                Search
              </button>
            </div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="All">All Categories</option>
              <option value="Cybersecurity & Cloud">Cybersecurity &amp; Cloud</option>
              <option value="Logistics & Supply Chain">Logistics &amp; Supply Chain</option>
              <option value="Hardware & IoT">Hardware &amp; IoT</option>
              <option value="Enterprise Software">Enterprise Software</option>
              <option value="Compliance & Audit">Compliance &amp; Audit</option>
            </select>
          </div>

          {loading ? (
            <div className="h-48 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ) : opportunities.length === 0 ? (
            <EmptyState
              title="No work opportunities available"
              description={
                role === 'company'
                  ? 'Publish your first scoped work opportunity to start receiving vendor proposals.'
                  : 'No published opportunities match your current search filters.'
              }
              actionLabel={role === 'company' ? 'Publish Opportunity' : undefined}
              onAction={role === 'company' ? openNewOppModal : undefined}
            />
          ) : (
            <div className="grid md:grid-cols-2 gap-5">
              {opportunities.map((opp) => (
                <div key={opp.id} className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-slate-500">
                          {opp.company_name} · {opp.category}
                          {opp.is_demo === 1 ? ' · Demo' : ''}
                        </p>
                        <h3 className="mt-1 text-base font-bold text-slate-900">{opp.title}</h3>
                      </div>
                      <StatusIndicator label={opp.status} />
                    </div>
                    <p className="mt-3 text-sm text-slate-600 leading-relaxed">{opp.description}</p>
                    {opp.requirements && (
                      <p className="mt-2.5 text-xs text-slate-500">
                        <strong className="text-slate-700">Requirements:</strong> {opp.requirements}
                      </p>
                    )}
                  </div>

                  <div className="mt-5 pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
                    <div className="text-xs text-slate-600 tabular-nums">
                      Budget <strong className="text-slate-900">{formatCurrency(opp.budget)}</strong> · Due {opp.deadline}
                    </div>

                    {role === 'company' ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-500 tabular-nums">{opp.application_count} bids</span>
                        <button
                          type="button"
                          onClick={() => openEditOppModal(opp)}
                          className="p-1.5 text-slate-600 hover:text-slate-900 bg-slate-100 rounded-md cursor-pointer"
                          title="Edit"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteOpportunity(opp.id)}
                          className="p-1.5 text-red-700 hover:bg-red-50 bg-slate-100 rounded-md cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : opp.my_application_status ? (
                      <StatusIndicator label={opp.my_application_status} />
                    ) : (
                      <button
                        type="button"
                        disabled={opp.status !== 'Open'}
                        onClick={() => {
                          setApplyingOpp(opp);
                          setApplyForm({
                            proposal: '',
                            expected_cost: opp.budget || 20000,
                            estimated_days: 30,
                          });
                        }}
                        className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        Apply Now
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {activeSubTab === 'applications' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {applications.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No applications submitted yet.</div>
          ) : (
            <div className="divide-y divide-slate-200">
              {applications.map((app) => (
                <div key={app.id} className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h4 className="text-sm font-bold text-slate-900">{app.opportunity_title}</h4>
                      <StatusIndicator label={app.status} />
                      {role === 'company' && app.risk_category && (
                        <StatusIndicator label={`${app.risk_category} (${app.risk_score ?? 0})`} />
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {role === 'company' ? `Vendor: ${app.vendor_name}` : `Company: ${app.company_name}`} · Bid:{' '}
                      <strong className="text-slate-900 tabular-nums">{formatCurrency(app.expected_cost)}</strong> · Est.{' '}
                      <span className="tabular-nums">{app.estimated_days}</span> days
                    </p>
                    <p className="text-sm text-slate-700 leading-relaxed">{app.proposal}</p>
                    {app.company_notes && (
                      <p className="text-xs text-slate-500">Decision note: {app.company_notes}</p>
                    )}
                  </div>

                  {role === 'company' && app.status === 'Pending' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleDecision(app.id, 'Approved')}
                        className="px-3.5 py-2 text-xs font-medium text-white bg-[#16A34A] hover:bg-green-700 rounded-lg cursor-pointer"
                      >
                        Approve &amp; Create Project
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDecision(app.id, 'Rejected')}
                        className="px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Company Create/Edit Opportunity Modal */}
      <Modal
        open={oppModalOpen}
        onClose={() => setOppModalOpen(false)}
        title={editingOpp ? 'Edit Work Opportunity' : 'Publish Work Opportunity'}
      >
        <form onSubmit={handleSaveOpportunity} className="space-y-3.5 text-sm">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Title</label>
            <input
              type="text"
              required
              value={oppForm.title}
              onChange={(e) => setOppForm({ ...oppForm, title: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={oppForm.category}
                onChange={(e) => setOppForm({ ...oppForm, category: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option>Cybersecurity &amp; Cloud</option>
                <option>Logistics &amp; Supply Chain</option>
                <option>Hardware &amp; IoT</option>
                <option>Enterprise Software</option>
                <option>Compliance &amp; Audit</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Budget (USD)</label>
              <input
                type="number"
                required
                min={100}
                value={oppForm.budget}
                onChange={(e) => setOppForm({ ...oppForm, budget: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Application Deadline</label>
              <input
                type="date"
                required
                value={oppForm.deadline}
                onChange={(e) => setOppForm({ ...oppForm, deadline: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            {editingOpp && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={oppForm.status}
                  onChange={(e) => setOppForm({ ...oppForm, status: e.target.value as 'Open' | 'Closed' })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Open">Open</option>
                  <option value="Closed">Closed</option>
                </select>
              </div>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <textarea
              rows={3}
              required
              value={oppForm.description}
              onChange={(e) => setOppForm({ ...oppForm, description: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Requirements</label>
            <textarea
              rows={2}
              value={oppForm.requirements}
              onChange={(e) => setOppForm({ ...oppForm, requirements: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setOppModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
            >
              {editingOpp ? 'Update Opportunity' : 'Publish Opportunity'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Vendor Apply Modal */}
      <Modal
        open={Boolean(applyingOpp)}
        onClose={() => setApplyingOpp(null)}
        title={`Submit Proposal: ${applyingOpp?.title || ''}`}
        subtitle={applyingOpp ? `Published by ${applyingOpp.company_name} · Target Budget ${formatCurrency(applyingOpp.budget)}` : ''}
      >
        <form onSubmit={handleSubmitApplication} className="space-y-3.5 text-sm">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Technical Proposal</label>
            <textarea
              rows={4}
              required
              value={applyForm.proposal}
              onChange={(e) => setApplyForm({ ...applyForm, proposal: e.target.value })}
              placeholder="Outline your delivery approach, compliance qualifications, and staffing..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Expected Cost (USD)</label>
              <input
                type="number"
                required
                min={100}
                value={applyForm.expected_cost}
                onChange={(e) => setApplyForm({ ...applyForm, expected_cost: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Estimated Delivery (Days)</label>
              <input
                type="number"
                required
                min={1}
                value={applyForm.estimated_days}
                onChange={(e) => setApplyForm({ ...applyForm, estimated_days: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setApplyingOpp(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
            >
              Submit Proposal
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
