import React, { useEffect, useState } from 'react';
import { Eye, Plus, Scale, ScanSearch, Search, Trash2 } from 'lucide-react';
import { apiRequest } from '../../api.ts';
import type { RiskHistoryEntry, UserRole, VendorProfile } from '../../types.ts';
import {
  ConfidenceTag,
  EmptyState,
  Modal,
  StarRatingDisplay,
  StatusIndicator,
  TerminalSectionHeader,
  formatUtcTimestamp,
} from '../ui/Primitives.tsx';

interface VendorDetailPayload {
  vendor: VendorProfile;
  reviews: Array<{ id: number; company_name: string; project_title: string; rating: number; feedback: string; created_at: string }>;
  compliance: Array<{ id: number; document_name: string; category: string; expiry_date: string }>;
  projects: Array<{ id: number; title: string; status: string; progress_percent: number; deadline: string; company_name: string }>;
  riskHistory?: RiskHistoryEntry[];
}

export default function VendorsModule({
  role,
  onOpenIntelligence,
  onAddToCompare,
}: {
  role: UserRole;
  onOpenIntelligence?: (id: number) => void;
  onAddToCompare?: (id: number) => void;
}) {
  const [vendors, setVendors] = useState<VendorProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [riskFilter, setRiskFilter] = useState('All');
  const [sort, setSort] = useState('name');

  const [selectedDetail, setSelectedDetail] = useState<VendorDetailPayload | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    vendor_name: '',
    business_category: 'Cybersecurity & Cloud',
    services_offered: '',
    contact_name: '',
    contact_email: '',
    phone: '',
    location: '',
    years_experience: 3,
    description: '',
  });

  async function loadVendors() {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ search, category, risk: riskFilter, sort });
      const rows = await apiRequest<VendorProfile[]>(`/api/vendors?${qs.toString()}`);
      setVendors(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load vendors.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadVendors();
  }, [category, riskFilter, sort]);

  async function openVendorDetail(id: number) {
    try {
      const detail = await apiRequest<VendorDetailPayload>(`/api/vendors/${id}`);
      setSelectedDetail(detail);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load vendor profile.');
    }
  }

  async function handleCreateVendor(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/vendors', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setShowCreateModal(false);
      setForm({
        vendor_name: '',
        business_category: 'Cybersecurity & Cloud',
        services_offered: '',
        contact_name: '',
        contact_email: '',
        phone: '',
        location: '',
        years_experience: 3,
        description: '',
      });
      await loadVendors();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to add vendor.');
    }
  }

  async function handleDeleteVendor(id: number) {
    try {
      await apiRequest(`/api/vendors/${id}`, { method: 'DELETE' });
      setSelectedDetail(null);
      await loadVendors();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to delete vendor.');
    }
  }

  return (
    <div className="space-y-6">
      <TerminalSectionHeader
        prefix={role === 'company' ? '> COMPANY // VENDORS' : '> VENDOR // DIRECTORY'}
        title="[01] VENDOR_REGISTRY"
        subtitle="Search vetted suppliers, inspect deterministic risk scores, confidence levels, data completeness, and compliance telemetry."
        actions={
          role === 'company' ? (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>REGISTER VENDOR</span>
            </button>
          ) : undefined
        }
      />

      {error && (
        <div className="p-3 bg-[#EF4444]/10 border border-[#EF4444]/50 font-mono text-xs text-[#EF4444]">
          [ERROR] {error}
        </div>
      )}

      {/* Search & Filters */}
      <div className="bg-[#0D0D0D] border border-[#262626] p-4 grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="lg:col-span-2 flex items-center gap-2 bg-[#050505] border border-[#262626] focus-within:border-[#22C55E] px-3 py-1.5">
          <Search className="w-4 h-4 text-[#A1A1AA] shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadVendors()}
            placeholder="Search vendor name, services, location..."
            className="w-full text-xs text-[#F5F5F5] bg-transparent placeholder:text-[#52525B] focus:outline-none"
          />
          <button
            type="button"
            onClick={loadVendors}
            className="font-mono text-[11px] font-bold text-[#22C55E] hover:underline shrink-0 cursor-pointer uppercase"
          >
            Query
          </button>
        </div>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="px-3 py-2 text-xs font-mono text-[#F5F5F5] border border-[#262626] bg-[#050505] focus:border-[#22C55E] focus:outline-none"
        >
          <option value="All">ALL_CATEGORIES</option>
          <option value="Cybersecurity & Cloud">Cybersecurity &amp; Cloud</option>
          <option value="Logistics & Supply Chain">Logistics &amp; Supply Chain</option>
          <option value="Hardware & IoT">Hardware &amp; IoT</option>
          <option value="Enterprise Software">Enterprise Software</option>
          <option value="Compliance & Audit">Compliance &amp; Audit</option>
        </select>

        <select
          value={riskFilter}
          onChange={(e) => setRiskFilter(e.target.value)}
          className="px-3 py-2 text-xs font-mono text-[#F5F5F5] border border-[#262626] bg-[#050505] focus:border-[#22C55E] focus:outline-none"
        >
          <option value="All">ALL_RISK_TIERS</option>
          <option value="Low Risk">Low Risk</option>
          <option value="Medium Risk">Medium Risk</option>
          <option value="High Risk">High Risk</option>
        </select>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="px-3 py-2 text-xs font-mono text-[#F5F5F5] border border-[#262626] bg-[#050505] focus:border-[#22C55E] focus:outline-none"
        >
          <option value="name">SORT: NAME (A–Z)</option>
          <option value="risk_desc">SORT: HIGHEST RISK</option>
          <option value="risk_asc">SORT: LOWEST RISK</option>
          <option value="rating_desc">SORT: TOP RATED</option>
          <option value="projects_desc">SORT: MOST COMPLETED</option>
        </select>
      </div>

      {loading ? (
        <div className="h-56 bg-[#0D0D0D] border border-[#262626] animate-pulse" />
      ) : vendors.length === 0 ? (
        <EmptyState
          title="No matching vendors found"
          description="Adjust your category or risk level filters, or register a new vendor profile."
        />
      ) : (
        <div className="bg-[#0D0D0D] border border-[#262626] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#050505] border-b border-[#262626] font-mono text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  <th className="py-3 px-4">Vendor</th>
                  <th className="py-3 px-4">Category &amp; Location</th>
                  <th className="py-3 px-4">Rating</th>
                  <th className="py-3 px-4 text-right">Completed</th>
                  <th className="py-3 px-4 text-right">Risk Score</th>
                  <th className="py-3 px-4">Data Quality</th>
                  <th className="py-3 px-4">Tier</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#262626] text-sm">
                {vendors.map((v) => (
                  <tr key={v.id} className="hover:bg-[#141414] transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-mono text-xs font-bold text-[#F5F5F5]">
                        {v.vendor_name}
                        {v.is_demo === 1 && (
                          <span className="ml-2 text-[10px] font-normal text-[#A1A1AA]">[DEMO]</span>
                        )}
                      </div>
                      <div className="text-xs text-[#A1A1AA] mt-0.5 truncate max-w-xs">{v.services_offered}</div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#A1A1AA]">
                      <div className="text-[#F5F5F5]">{v.business_category}</div>
                      <div className="font-mono text-[11px]">{v.location || 'Remote'}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-1.5">
                        <StarRatingDisplay rating={v.avg_rating || 0} />
                        <span className="text-xs font-mono text-[#A1A1AA] tabular-nums">
                          {v.avg_rating ? Number(v.avg_rating).toFixed(1) : '—'}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#F5F5F5]">
                      {v.completed_projects || 0}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs font-bold tabular-nums text-[#F5F5F5]">
                      {v.risk_score ?? 0}/100
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-col items-start gap-1">
                        <ConfidenceTag confidence={v.assessment_confidence} />
                        <span className="font-mono text-[10px] text-[#A1A1AA] tabular-nums">
                          {v.data_completeness_percent ?? 0}% complete
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusIndicator label={v.risk_category || 'Low Risk'} />
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {onOpenIntelligence && (
                          <button
                            type="button"
                            onClick={() => onOpenIntelligence(v.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 font-mono text-[11px] font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer whitespace-nowrap"
                            title="Open Unified Intelligence Profile"
                          >
                            <ScanSearch className="w-3 h-3" />
                            <span>INTEL</span>
                          </button>
                        )}
                        {role === 'company' && onAddToCompare && (
                          <button
                            type="button"
                            onClick={() => onAddToCompare(v.id)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 font-mono text-[11px] font-semibold text-[#F5F5F5] bg-[#050505] hover:bg-[#171717] border border-[#262626] hover:border-[#22C55E] cursor-pointer whitespace-nowrap"
                            title="Add to Comparison Workspace"
                          >
                            <Scale className="w-3 h-3" />
                            <span>CMP</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openVendorDetail(v.id)}
                          className="inline-flex items-center gap-1 px-2 py-1.5 font-mono text-[11px] font-semibold text-[#A1A1AA] hover:text-[#F5F5F5] bg-[#050505] border border-[#262626] cursor-pointer"
                          title="Quick Summary"
                        >
                          <Eye className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Vendor Quick Summary Modal */}
      <Modal
        open={Boolean(selectedDetail)}
        onClose={() => setSelectedDetail(null)}
        title={selectedDetail?.vendor.vendor_name || ''}
        subtitle={
          selectedDetail
            ? `${selectedDetail.vendor.business_category} · ${selectedDetail.vendor.location || 'Global'} · ${selectedDetail.vendor.years_experience} yrs exp`
            : ''
        }
        maxWidth="max-w-2xl"
      >
        {selectedDetail && (
          <div className="space-y-5 text-sm">
            <div className="grid sm:grid-cols-3 gap-4 p-4 bg-[#050505] border border-[#262626]">
              <div>
                <p className="font-mono text-[10px] uppercase text-[#A1A1AA]">Risk Standing</p>
                <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-lg font-bold text-[#F5F5F5] tabular-nums">
                    {selectedDetail.vendor.risk_score ?? 0}/100
                  </span>
                  <StatusIndicator label={selectedDetail.vendor.risk_category || 'Low Risk'} />
                </div>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase text-[#A1A1AA]">Average Rating</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <StarRatingDisplay rating={selectedDetail.vendor.avg_rating || 0} />
                  <span className="font-mono font-semibold text-[#F5F5F5] tabular-nums">
                    {selectedDetail.vendor.avg_rating ? Number(selectedDetail.vendor.avg_rating).toFixed(1) : 'N/A'}
                  </span>
                </div>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase text-[#A1A1AA]">Primary Contact</p>
                <p className="mt-1 font-medium text-[#F5F5F5]">{selectedDetail.vendor.contact_name}</p>
                <p className="font-mono text-[11px] text-[#A1A1AA] truncate">{selectedDetail.vendor.contact_email}</p>
              </div>
            </div>

            <div>
              <h4 className="font-mono text-[11px] font-bold uppercase text-[#22C55E] mb-1">
                Business Overview &amp; Services
              </h4>
              <p className="text-[#F5F5F5] leading-relaxed">{selectedDetail.vendor.description || 'No overview provided.'}</p>
              <p className="mt-2 font-mono text-xs text-[#A1A1AA]">Services: {selectedDetail.vendor.services_offered}</p>
            </div>

            <div>
              <h4 className="font-mono text-[11px] font-bold uppercase text-[#22C55E] mb-2">Risk Explanation</h4>
              <p className="text-xs text-[#F5F5F5] p-3 bg-[#050505] border border-[#262626] leading-relaxed">
                {selectedDetail.vendor.risk_explanation}
              </p>
            </div>

            {selectedDetail.riskHistory && selectedDetail.riskHistory.length > 0 && (
              <div>
                <h4 className="font-mono text-[11px] font-bold uppercase text-[#A1A1AA] mb-2">
                  Recent Risk History ({selectedDetail.riskHistory.length})
                </h4>
                <div className="border border-[#262626] divide-y divide-[#262626] max-h-40 overflow-y-auto bg-[#050505]">
                  {selectedDetail.riskHistory.slice(0, 6).map((h) => (
                    <div key={h.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="text-[#F5F5F5] truncate">{h.trigger_event}</span>
                      <span className="font-mono font-semibold text-[#22C55E] shrink-0">
                        {h.risk_score}/100 ({h.score_delta > 0 ? `+${h.score_delta}` : h.score_delta}) ·{' '}
                        {formatUtcTimestamp(h.recorded_at).slice(0, 10)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <h4 className="font-mono text-[11px] font-bold uppercase text-[#A1A1AA] mb-2">
                  Compliance Documents ({selectedDetail.compliance.length})
                </h4>
                {selectedDetail.compliance.length === 0 ? (
                  <p className="text-xs text-[#A1A1AA]">No documents uploaded.</p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {selectedDetail.compliance.map((doc) => (
                      <li key={doc.id} className="p-2.5 bg-[#050505] border border-[#262626]">
                        <p className="font-medium text-[#F5F5F5]">{doc.document_name}</p>
                        <p className="font-mono text-[11px] text-[#A1A1AA] mt-0.5">
                          {doc.category} · EXP {doc.expiry_date}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h4 className="font-mono text-[11px] font-bold uppercase text-[#A1A1AA] mb-2">
                  Verified Reviews ({selectedDetail.reviews.length})
                </h4>
                {selectedDetail.reviews.length === 0 ? (
                  <p className="text-xs text-[#A1A1AA]">No company reviews submitted yet.</p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {selectedDetail.reviews.map((rev) => (
                      <li key={rev.id} className="p-2.5 bg-[#050505] border border-[#262626]">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-[#F5F5F5]">{rev.company_name}</span>
                          <StarRatingDisplay rating={rev.rating} size={12} />
                        </div>
                        <p className="text-[#A1A1AA] mt-1">{rev.feedback}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-[#262626] flex flex-wrap items-center justify-between gap-3">
              {onOpenIntelligence && (
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedDetail.vendor.id;
                    setSelectedDetail(null);
                    onOpenIntelligence(id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
                >
                  <ScanSearch className="w-3.5 h-3.5" />
                  <span>OPEN FULL INTELLIGENCE DOSSIER</span>
                </button>
              )}

              {role === 'company' && selectedDetail.vendor.created_by_company_id !== null && (
                <button
                  type="button"
                  onClick={() => handleDeleteVendor(selectedDetail.vendor.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-xs font-semibold text-[#EF4444] bg-[#EF4444]/10 border border-[#EF4444]/50 hover:bg-[#EF4444]/20 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>DELETE COMPANY-ADDED VENDOR</span>
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Register Vendor Modal */}
      <Modal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Register External Vendor"
        subtitle="Add a supplier profile directly into your company vendor directory."
      >
        <form onSubmit={handleCreateVendor} className="space-y-3.5 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Vendor Business Name
              </label>
              <input
                type="text"
                required
                value={form.vendor_name}
                onChange={(e) => setForm({ ...form, vendor_name: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Category
              </label>
              <select
                value={form.business_category}
                onChange={(e) => setForm({ ...form, business_category: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              >
                <option>Cybersecurity &amp; Cloud</option>
                <option>Logistics &amp; Supply Chain</option>
                <option>Hardware &amp; IoT</option>
                <option>Enterprise Software</option>
                <option>Compliance &amp; Audit</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Contact Name
              </label>
              <input
                type="text"
                required
                value={form.contact_name}
                onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Contact Email
              </label>
              <input
                type="email"
                required
                value={form.contact_email}
                onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">Location</label>
              <input
                type="text"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Years Exp.
              </label>
              <input
                type="number"
                min={0}
                value={form.years_experience}
                onChange={(e) => setForm({ ...form, years_experience: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs font-mono text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Services Offered
            </label>
            <input
              type="text"
              value={form.services_offered}
              onChange={(e) => setForm({ ...form, services_offered: e.target.value })}
              placeholder="e.g., SOC2 Audits, Cloud Migration, IAM Architecture"
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
              Description
            </label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="px-4 py-2 font-mono text-xs font-semibold text-[#A1A1AA] bg-[#050505] border border-[#262626] hover:text-[#F5F5F5] cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              className="px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
            >
              SAVE VENDOR
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
