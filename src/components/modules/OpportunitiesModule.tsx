import React, { useEffect, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { apiRequest } from '../../api.ts';
import type { UserRole, WorkApplication, WorkOpportunity } from '../../types.ts';
import { EmptyState, Modal, StatusIndicator, TerminalSectionHeader, formatCurrency } from '../ui/Primitives.tsx';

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
      <TerminalSectionHeader
        prefix={role === 'company' ? '> COMPANY // OPPORTUNITIES' : '> VENDOR // MARKETPLACE'}
        title={role === 'company' ? '[04] OPPORTUNITIES_&_BIDS' : '[02] WORK_MARKETPLACE'}
        subtitle={
          role === 'company'
            ? 'Publish scoped work packages and approve vendor proposals to automatically launch tracked delivery projects.'
            : 'Browse open enterprise work scopes, submit costed proposals, and track approval decisions.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center border border-[#262626] bg-[#0D0D0D]">
              <button
                type="button"
                onClick={() => setActiveSubTab('opportunities')}
                className={`px-3 py-2 font-mono text-xs font-bold transition-colors cursor-pointer ${
                  activeSubTab === 'opportunities'
                    ? 'bg-[#22C55E] text-black'
                    : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
                }`}
              >
                OPPORTUNITIES ({opportunities.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('applications')}
                className={`px-3 py-2 font-mono text-xs font-bold border-l border-[#262626] transition-colors cursor-pointer ${
                  activeSubTab === 'applications'
                    ? 'bg-[#22C55E] text-black'
                    : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
                }`}
              >
                {role === 'company' ? 'BIDS' : 'MY_BIDS'} ({applications.length})
              </button>
            </div>

            {role === 'company' && (
              <button
                type="button"
                onClick={openNewOppModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>PUBLISH OPPORTUNITY</span>
              </button>
            )}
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

      {activeSubTab === 'opportunities' && (
        <>
          <div className="bg-[#0D0D0D] border border-[#262626] p-4 flex flex-col sm:flex-row gap-3">
            <div className="flex-1 flex items-center gap-2 bg-[#050505] border border-[#262626] focus-within:border-[#22C55E] px-3 py-1.5">
              <Search className="w-4 h-4 text-[#A1A1AA]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadAll()}
                placeholder="Search opportunities by title, company, or scope..."
                className="w-full text-xs text-[#F5F5F5] bg-transparent placeholder:text-[#52525B] focus:outline-none"
              />
              <button
                type="button"
                onClick={loadAll}
                className="font-mono text-[11px] font-bold text-[#22C55E] hover:underline cursor-pointer uppercase"
              >
                Query
              </button>
            </div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3 py-2 font-mono text-xs text-[#F5F5F5] border border-[#262626] bg-[#050505] focus:border-[#22C55E] focus:outline-none"
            >
              <option value="All">ALL_CATEGORIES</option>
              <option value="Cybersecurity & Cloud">Cybersecurity &amp; Cloud</option>
              <option value="Logistics & Supply Chain">Logistics &amp; Supply Chain</option>
              <option value="Hardware & IoT">Hardware &amp; IoT</option>
              <option value="Enterprise Software">Enterprise Software</option>
              <option value="Compliance & Audit">Compliance &amp; Audit</option>
            </select>
          </div>

          {loading ? (
            <div className="h-48 bg-[#0D0D0D] border border-[#262626] animate-pulse" />
          ) : opportunities.length === 0 ? (
            <EmptyState
              title="No work opportunities available"
              description={
                role === 'company'
                  ? 'Publish your first scoped work opportunity to start receiving vendor proposals.'
                  : 'No published opportunities match your current search filters.'
              }
              actionLabel={role === 'company' ? 'PUBLISH OPPORTUNITY' : undefined}
              onAction={role === 'company' ? openNewOppModal : undefined}
            />
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {opportunities.map((opp) => (
                <div key={opp.id} className="bg-[#0D0D0D] border border-[#262626] p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-[11px] text-[#A1A1AA]">
                          {opp.company_name} · {opp.category}
                          {opp.is_demo === 1 ? ' · [DEMO]' : ''}
                        </p>
                        <h3 className="mt-1 font-mono text-sm font-bold text-[#F5F5F5]">{opp.title}</h3>
                      </div>
                      <StatusIndicator label={opp.status} />
                    </div>
                    <p className="mt-3 text-sm text-[#A1A1AA] leading-relaxed">{opp.description}</p>
                    {opp.requirements && (
                      <p className="mt-2.5 text-xs text-[#A1A1AA] bg-[#050505] border border-[#262626] p-2.5">
                        <strong className="font-mono text-[11px] uppercase text-[#F5F5F5]">Requirements:</strong>{' '}
                        {opp.requirements}
                      </p>
                    )}
                  </div>

                  <div className="mt-5 pt-4 border-t border-[#262626] flex items-center justify-between gap-3">
                    <div className="font-mono text-xs text-[#A1A1AA] tabular-nums">
                      BUDGET <strong className="text-[#F5F5F5]">{formatCurrency(opp.budget)}</strong> · DUE{' '}
                      <span className="text-[#F5F5F5]">{opp.deadline}</span>
                    </div>

                    {role === 'company' ? (
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-[#22C55E] tabular-nums">
                          {opp.application_count} BIDS
                        </span>
                        <button
                          type="button"
                          onClick={() => openEditOppModal(opp)}
                          className="p-1.5 text-[#A1A1AA] hover:text-[#F5F5F5] bg-[#050505] border border-[#262626] cursor-pointer"
                          title="Edit"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteOpportunity(opp.id)}
                          className="p-1.5 text-[#EF4444] bg-[#EF4444]/10 border border-[#EF4444]/40 hover:bg-[#EF4444]/20 cursor-pointer"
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
                        className="px-3.5 py-1.5 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-40 cursor-pointer"
                      >
                        APPLY NOW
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
        <div className="bg-[#0D0D0D] border border-[#262626] overflow-hidden">
          {applications.length === 0 ? (
            <div className="p-8 text-center font-mono text-xs text-[#A1A1AA]">NO_APPLICATIONS_SUBMITTED</div>
          ) : (
            <div className="divide-y divide-[#262626]">
              {applications.map((app) => (
                <div key={app.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h4 className="font-mono text-sm font-bold text-[#F5F5F5]">{app.opportunity_title}</h4>
                      <StatusIndicator label={app.status} />
                      {role === 'company' && app.risk_category && (
                        <StatusIndicator label={app.risk_category} />
                      )}
                      {role === 'company' && app.risk_score !== undefined && (
                        <span className="font-mono text-xs text-[#A1A1AA] tabular-nums">
                          RISK:{app.risk_score}/100
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-xs text-[#A1A1AA]">
                      {role === 'company' ? `VENDOR: ${app.vendor_name}` : `COMPANY: ${app.company_name}`} · BID:{' '}
                      <strong className="text-[#F5F5F5] tabular-nums">{formatCurrency(app.expected_cost)}</strong> · EST{' '}
                      <span className="tabular-nums text-[#F5F5F5]">{app.estimated_days}D</span>
                    </p>
                    <p className="text-sm text-[#F5F5F5] leading-relaxed">{app.proposal}</p>
                    {app.company_notes && (
                      <p className="font-mono text-xs text-[#A1A1AA]">Decision note: {app.company_notes}</p>
                    )}
                  </div>

                  {role === 'company' && app.status === 'Pending' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleDecision(app.id, 'Approved')}
                        className="px-3.5 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
                      >
                        APPROVE &amp; LAUNCH PROJECT
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDecision(app.id, 'Rejected')}
                        className="px-3.5 py-2 font-mono text-xs font-semibold text-[#EF4444] bg-[#EF4444]/10 hover:bg-[#EF4444]/20 border border-[#EF4444]/50 cursor-pointer"
                      >
                        REJECT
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
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">Title</label>
            <input
              type="text"
              required
              value={oppForm.title}
              onChange={(e) => setOppForm({ ...oppForm, title: e.target.value })}
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Category
              </label>
              <select
                value={oppForm.category}
                onChange={(e) => setOppForm({ ...oppForm, category: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              >
                <option>Cybersecurity &amp; Cloud</option>
                <option>Logistics &amp; Supply Chain</option>
                <option>Hardware &amp; IoT</option>
                <option>Enterprise Software</option>
                <option>Compliance &amp; Audit</option>
              </select>
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Budget (USD)
              </label>
              <input
                type="number"
                required
                min={100}
                value={oppForm.budget}
                onChange={(e) => setOppForm({ ...oppForm, budget: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Application Deadline
              </label>
              <input
                type="date"
                required
                value={oppForm.deadline}
                onChange={(e) => setOppForm({ ...oppForm, deadline: e.target.value })}
                className="w-full px-3 py-2 text-xs font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
            {editingOpp && (
              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">Status</label>
                <select
                  value={oppForm.status}
                  onChange={(e) => setOppForm({ ...oppForm, status: e.target.value as 'Open' | 'Closed' })}
                  className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                >
                  <option value="Open">Open</option>
                  <option value="Closed">Closed</option>
                </select>
              </div>
            )}
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Description
            </label>
            <textarea
              rows={3}
              required
              value={oppForm.description}
              onChange={(e) => setOppForm({ ...oppForm, description: e.target.value })}
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Requirements
            </label>
            <textarea
              rows={2}
              value={oppForm.requirements}
              onChange={(e) => setOppForm({ ...oppForm, requirements: e.target.value })}
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setOppModalOpen(false)}
              className="px-4 py-2 font-mono text-xs font-semibold text-[#A1A1AA] bg-[#050505] border border-[#262626] hover:text-[#F5F5F5] cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              className="px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
            >
              {editingOpp ? 'UPDATE OPPORTUNITY' : 'PUBLISH OPPORTUNITY'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Vendor Apply Modal */}
      <Modal
        open={Boolean(applyingOpp)}
        onClose={() => setApplyingOpp(null)}
        title={`Submit Proposal: ${applyingOpp?.title || ''}`}
        subtitle={
          applyingOpp ? `Published by ${applyingOpp.company_name} · Target Budget ${formatCurrency(applyingOpp.budget)}` : ''
        }
      >
        <form onSubmit={handleSubmitApplication} className="space-y-3.5 text-sm">
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Technical Proposal
            </label>
            <textarea
              rows={4}
              required
              value={applyForm.proposal}
              onChange={(e) => setApplyForm({ ...applyForm, proposal: e.target.value })}
              placeholder="Outline your delivery approach, compliance qualifications, and staffing..."
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Expected Cost (USD)
              </label>
              <input
                type="number"
                required
                min={100}
                value={applyForm.expected_cost}
                onChange={(e) => setApplyForm({ ...applyForm, expected_cost: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Estimated Delivery (Days)
              </label>
              <input
                type="number"
                required
                min={1}
                value={applyForm.estimated_days}
                onChange={(e) => setApplyForm({ ...applyForm, estimated_days: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setApplyingOpp(null)}
              className="px-4 py-2 font-mono text-xs font-semibold text-[#A1A1AA] bg-[#050505] border border-[#262626] hover:text-[#F5F5F5] cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              className="px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
            >
              SUBMIT PROPOSAL
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
