import React, { useEffect, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { apiRequest } from '../../api.ts';
import type { RiskHistoryEntry, UserRole, VendorProfile } from '../../types.ts';
import { EmptyState, Modal, StarRatingDisplay, StatusIndicator, formatUtcTimestamp } from '../ui/Primitives.tsx';

interface VendorDetailPayload {
  vendor: VendorProfile;
  reviews: Array<{ id: number; company_name: string; project_title: string; rating: number; feedback: string; created_at: string }>;
  compliance: Array<{ id: number; document_name: string; category: string; expiry_date: string }>;
  projects: Array<{ id: number; title: string; status: string; progress_percent: number; deadline: string; company_name: string }>;
  riskHistory?: RiskHistoryEntry[];
}

export default function VendorsModule({ role }: { role: UserRole }) {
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0F172A]">Vendor Directory</h2>
          <p className="text-sm text-[#64748B]">
            Search vetted suppliers, inspect deterministic risk scores, historical trends, ratings, and compliance records.
          </p>
        </div>
        {role === 'company' && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Register Vendor</span>
          </button>
        )}
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-[#DC2626]">{error}</div>
      )}

      {/* Search & Filters */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="lg:col-span-2 flex items-center gap-2 border border-[#E2E8F0] rounded-md px-3 py-1.5">
          <Search className="w-4 h-4 text-[#64748B] shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadVendors()}
            placeholder="Search vendor name, services, location..."
            className="w-full text-sm focus:outline-none"
          />
          <button
            type="button"
            onClick={loadVendors}
            className="text-xs font-semibold text-[#1D4ED8] hover:underline shrink-0 cursor-pointer"
          >
            Search
          </button>
        </div>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="px-3 py-2 text-sm border border-[#E2E8F0] rounded-md bg-white"
        >
          <option value="All">All Categories</option>
          <option value="Cybersecurity & Cloud">Cybersecurity &amp; Cloud</option>
          <option value="Logistics & Supply Chain">Logistics &amp; Supply Chain</option>
          <option value="Hardware & IoT">Hardware &amp; IoT</option>
          <option value="Enterprise Software">Enterprise Software</option>
          <option value="Compliance & Audit">Compliance &amp; Audit</option>
        </select>

        <select
          value={riskFilter}
          onChange={(e) => setRiskFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-[#E2E8F0] rounded-md bg-white"
        >
          <option value="All">All Risk Levels</option>
          <option value="Low Risk">Low Risk</option>
          <option value="Medium Risk">Medium Risk</option>
          <option value="High Risk">High Risk</option>
        </select>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="px-3 py-2 text-sm border border-[#E2E8F0] rounded-md bg-white"
        >
          <option value="name">Sort: Name (A–Z)</option>
          <option value="risk_desc">Sort: Highest Risk</option>
          <option value="risk_asc">Sort: Lowest Risk</option>
          <option value="rating_desc">Sort: Top Rated</option>
          <option value="projects_desc">Sort: Most Completed</option>
        </select>
      </div>

      {loading ? (
        <div className="h-56 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
      ) : vendors.length === 0 ? (
        <EmptyState
          title="No matching vendors found"
          description="Adjust your category or risk level filters, or register a new vendor profile."
        />
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                  <th className="py-3 px-4">Vendor</th>
                  <th className="py-3 px-4">Category &amp; Location</th>
                  <th className="py-3 px-4">Rating</th>
                  <th className="py-3 px-4 text-right">Completed</th>
                  <th className="py-3 px-4 text-right">Risk Score</th>
                  <th className="py-3 px-4">Risk Tier</th>
                  <th className="py-3 px-4 text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] text-sm">
                {vendors.map((v) => (
                  <tr key={v.id} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-[#0F172A]">
                        {v.vendor_name}
                        {v.is_demo === 1 && (
                          <span className="ml-2 text-[11px] font-mono font-normal text-[#64748B]">· DEMO</span>
                        )}
                      </div>
                      <div className="text-xs text-[#64748B] mt-0.5 truncate max-w-xs">{v.services_offered}</div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#64748B]">
                      <div className="text-[#0F172A]">{v.business_category}</div>
                      <div>{v.location || 'Remote'}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-1.5">
                        <StarRatingDisplay rating={v.avg_rating || 0} />
                        <span className="text-xs font-mono text-[#64748B] tabular-nums">
                          {v.avg_rating ? Number(v.avg_rating).toFixed(1) : '—'}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#0F172A]">
                      {v.completed_projects || 0}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-bold tabular-nums text-[#0F172A]">
                      {v.risk_score ?? 0}/100
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusIndicator label={v.risk_category || 'Low Risk'} />
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openVendorDetail(v.id)}
                        className="px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded transition-colors cursor-pointer"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Vendor Detail Modal */}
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
          <div className="space-y-6 text-sm">
            <div className="grid sm:grid-cols-3 gap-4 p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
              <div>
                <p className="text-xs text-[#64748B]">Risk Assessment</p>
                <div className="mt-1 flex items-center gap-2">
                  <span className="font-mono text-lg font-bold text-[#0F172A] tabular-nums">
                    {selectedDetail.vendor.risk_score ?? 0}/100
                  </span>
                  <StatusIndicator label={selectedDetail.vendor.risk_category || 'Low Risk'} />
                </div>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Average Rating</p>
                <div className="mt-1 flex items-center gap-2">
                  <StarRatingDisplay rating={selectedDetail.vendor.avg_rating || 0} />
                  <span className="font-mono font-semibold tabular-nums">
                    {selectedDetail.vendor.avg_rating ? Number(selectedDetail.vendor.avg_rating).toFixed(1) : 'N/A'}
                  </span>
                </div>
              </div>
              <div>
                <p className="text-xs text-[#64748B]">Primary Contact</p>
                <p className="mt-1 font-medium text-[#0F172A]">{selectedDetail.vendor.contact_name}</p>
                <p className="text-xs text-[#64748B] truncate">{selectedDetail.vendor.contact_email}</p>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase text-[#64748B] mb-1">Business Overview &amp; Services</h4>
              <p className="text-[#0F172A] leading-relaxed">{selectedDetail.vendor.description || 'No overview provided.'}</p>
              <p className="mt-2 text-xs text-[#64748B]">Services: {selectedDetail.vendor.services_offered}</p>
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase text-[#64748B] mb-2">Risk Explanation</h4>
              <p className="text-xs text-[#0F172A] p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md">
                {selectedDetail.vendor.risk_explanation}
              </p>
            </div>

            {selectedDetail.riskHistory && selectedDetail.riskHistory.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold uppercase text-[#64748B] mb-2">
                  Recent Risk History ({selectedDetail.riskHistory.length})
                </h4>
                <div className="border border-[#E2E8F0] rounded-md divide-y divide-[#E2E8F0] max-h-40 overflow-y-auto">
                  {selectedDetail.riskHistory.slice(0, 6).map((h) => (
                    <div key={h.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="text-[#0F172A] truncate">{h.trigger_event}</span>
                      <span className="font-mono font-semibold text-[#1D4ED8] shrink-0">
                        {h.risk_score}/100 ({h.score_delta > 0 ? `+${h.score_delta}` : h.score_delta}) · {formatUtcTimestamp(h.recorded_at).slice(0, 10)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <h4 className="text-xs font-semibold uppercase text-[#64748B] mb-2">
                  Compliance Documents ({selectedDetail.compliance.length})
                </h4>
                {selectedDetail.compliance.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No documents uploaded.</p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {selectedDetail.compliance.map((doc) => (
                      <li key={doc.id} className="p-2.5 border border-[#E2E8F0] rounded-md">
                        <p className="font-medium text-[#0F172A]">{doc.document_name}</p>
                        <p className="font-mono text-[#64748B] mt-0.5">
                          {doc.category} · Expires {doc.expiry_date}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase text-[#64748B] mb-2">
                  Verified Reviews ({selectedDetail.reviews.length})
                </h4>
                {selectedDetail.reviews.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No company reviews submitted yet.</p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {selectedDetail.reviews.map((rev) => (
                      <li key={rev.id} className="p-2.5 border border-[#E2E8F0] rounded-md">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-[#0F172A]">{rev.company_name}</span>
                          <StarRatingDisplay rating={rev.rating} size={12} />
                        </div>
                        <p className="text-[#64748B] mt-1">{rev.feedback}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {role === 'company' && selectedDetail.vendor.created_by_company_id !== null && (
              <div className="pt-4 border-t border-[#E2E8F0] flex justify-end">
                <button
                  type="button"
                  onClick={() => handleDeleteVendor(selectedDetail.vendor.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#DC2626] bg-red-50 hover:bg-red-100 rounded-md cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Company-Added Vendor</span>
                </button>
              </div>
            )}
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
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Vendor Business Name</label>
              <input
                type="text"
                required
                value={form.vendor_name}
                onChange={(e) => setForm({ ...form, vendor_name: e.target.value })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Category</label>
              <select
                value={form.business_category}
                onChange={(e) => setForm({ ...form, business_category: e.target.value })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md bg-white"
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
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Contact Name</label>
              <input
                type="text"
                required
                value={form.contact_name}
                onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Contact Email</label>
              <input
                type="email"
                required
                value={form.contact_email}
                onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Location</label>
              <input
                type="text"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Years Exp.</label>
              <input
                type="number"
                min={0}
                value={form.years_experience}
                onChange={(e) => setForm({ ...form, years_experience: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Services Offered</label>
            <input
              type="text"
              value={form.services_offered}
              onChange={(e) => setForm({ ...form, services_offered: e.target.value })}
              placeholder="e.g., SOC2 Audits, Cloud Migration, IAM Architecture"
              className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#0F172A] mb-1">Description</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="px-4 py-2 text-xs font-semibold text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
            >
              Save Vendor
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
