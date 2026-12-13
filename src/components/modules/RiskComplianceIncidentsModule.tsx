import React, { useEffect, useState } from 'react';
import { Download, FileUp, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { apiRequest, downloadProtectedFile } from '../../api.ts';
import type { ComplianceDocument, IncidentRecord, ProjectRecord, RiskAssessment, UserRole, VendorProfile } from '../../types.ts';
import { EmptyState, Modal, StatusIndicator } from '../ui/Primitives.tsx';

export function RiskAssessmentModule({ role }: { role: UserRole }) {
  const [assessments, setAssessments] = useState<RiskAssessment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadAssessments() {
    setLoading(true);
    try {
      const rows = await apiRequest<RiskAssessment[]>('/api/risk-assessments');
      setAssessments(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load risk assessments.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAssessments();
  }, []);

  async function handleRecalculate(vendorId: number) {
    try {
      await apiRequest(`/api/risk-assessments/${vendorId}/recalculate`, { method: 'POST' });
      await loadAssessments();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Recalculation failed.');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Explainable Vendor Risk Assessment</h2>
        <p className="text-sm text-slate-500">
          Deterministic 0–100 scoring computed automatically from delayed projects, overdue milestones, low ratings, expired compliance, and open incidents.
        </p>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">{error}</div>}

      {loading ? (
        <div className="h-56 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : assessments.length === 0 ? (
        <EmptyState title="No vendor risk records" description="Vendor risk scores generate automatically when vendors register." />
      ) : (
        <div className="space-y-5">
          {assessments.map((a) => {
            const barColor =
              a.risk_category === 'High Risk'
                ? 'bg-red-600'
                : a.risk_category === 'Medium Risk'
                ? 'bg-amber-500'
                : 'bg-emerald-600';
            return (
              <div key={a.vendor_id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-base font-bold text-slate-900">{a.vendor_name}</h3>
                      <StatusIndicator label={a.risk_category} />
                      {a.is_demo === 1 && <span className="text-[11px] text-slate-400">· Demo</span>}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {a.business_category} · Last updated {a.updated_at?.slice(0, 10)}
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <span className="text-2xl font-bold font-mono text-slate-900 tabular-nums">
                        {a.risk_score}
                      </span>
                      <span className="text-xs text-slate-500"> / 100</span>
                    </div>
                    {role === 'company' && (
                      <button
                        type="button"
                        onClick={() => handleRecalculate(a.vendor_id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Recalculate</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div className={`h-full ${barColor}`} style={{ width: `${a.risk_score}%` }} />
                </div>

                <p className="text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                  {a.explanation}
                </p>

                <div className="grid md:grid-cols-2 gap-6">
                  <div>
                    <h4 className="text-xs font-semibold text-slate-700 mb-2">Contributing Score Factors</h4>
                    <ul className="space-y-2 text-xs">
                      {a.factors.map((f, idx) => (
                        <li key={idx} className="flex items-start justify-between gap-3 p-2.5 border border-slate-200 rounded-lg">
                          <div>
                            <p className="font-semibold text-slate-900">{f.label}</p>
                            <p className="text-slate-500 mt-0.5">{f.detail}</p>
                          </div>
                          <span
                            className={`font-mono font-semibold tabular-nums shrink-0 ${
                              f.impact > 0 ? 'text-red-700' : 'text-emerald-700'
                            }`}
                          >
                            {f.impact > 0 ? `+${f.impact}` : f.impact} pts
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h4 className="text-xs font-semibold text-slate-700 mb-2">Recommended Corrective Actions</h4>
                    <ul className="space-y-2 text-xs text-slate-700">
                      {a.recommendations.map((rec, idx) => (
                        <li key={idx} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                          {idx + 1}. {rec}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ComplianceModule({ role }: { role: UserRole }) {
  const [docs, setDocs] = useState<ComplianceDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<ComplianceDocument | null>(null);
  const [docForm, setDocForm] = useState({
    document_name: '',
    category: 'Security & Privacy',
    expiry_date: new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
    notes: '',
  });
  const [file, setFile] = useState<File | null>(null);

  async function loadDocs() {
    setLoading(true);
    try {
      const rows = await apiRequest<ComplianceDocument[]>('/api/compliance');
      setDocs(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load compliance documents.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDocs();
  }, []);

  async function handleSaveDoc(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const fd = new FormData();
      fd.append('document_name', docForm.document_name);
      fd.append('category', docForm.category);
      fd.append('expiry_date', docForm.expiry_date);
      fd.append('notes', docForm.notes);
      if (file) {
        fd.append('document_file', file);
      }

      if (editingDoc) {
        await apiRequest(`/api/compliance/${editingDoc.id}`, { method: 'PUT', body: fd });
        setFeedback('Compliance document updated and risk score recalculated.');
      } else {
        await apiRequest('/api/compliance', { method: 'POST', body: fd });
        setFeedback('Compliance document uploaded and risk score recalculated.');
      }
      setModalOpen(false);
      setEditingDoc(null);
      setFile(null);
      await loadDocs();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save document.');
    }
  }

  async function handleDelete(id: number) {
    try {
      await apiRequest(`/api/compliance/${id}`, { method: 'DELETE' });
      setFeedback('Compliance document removed.');
      await loadDocs();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Compliance &amp; Document Vault</h2>
          <p className="text-sm text-slate-500">
            {role === 'vendor'
              ? 'Upload certifications and licenses. Expiring or expired documents automatically impact your risk score.'
              : 'Inspect vendor compliance certifications, expiry dates, and download uploaded evidence files.'}
          </p>
        </div>

        {role === 'vendor' && (
          <button
            type="button"
            onClick={() => {
              setEditingDoc(null);
              setDocForm({
                document_name: '',
                category: 'Security & Privacy',
                expiry_date: new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
                notes: '',
              });
              setFile(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap cursor-pointer"
          >
            <FileUp className="w-4 h-4" />
            <span>Upload Document</span>
          </button>
        )}
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">{error}</div>}
      {feedback && (
        <div className="p-3 bg-teal-50 border border-teal-200 rounded-lg text-xs text-teal-900">{feedback}</div>
      )}

      {loading ? (
        <div className="h-48 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : docs.length === 0 ? (
        <EmptyState
          title="No compliance documents uploaded"
          description="Upload SOC2, ISO, insurance, or regulatory certificates to maintain Valid standing."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Document</th>
                  {role === 'company' && <th className="py-3 px-4">Vendor</th>}
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Upload Date</th>
                  <th className="py-3 px-4">Expiry Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {docs.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{d.document_name}</div>
                      {d.original_filename && (
                        <div className="text-xs text-slate-500 font-mono">{d.original_filename}</div>
                      )}
                      {d.notes && <div className="text-xs text-slate-500 mt-0.5">{d.notes}</div>}
                    </td>
                    {role === 'company' && <td className="py-3.5 px-4 text-xs text-slate-700">{d.vendor_name}</td>}
                    <td className="py-3.5 px-4 text-xs text-slate-600">{d.category}</td>
                    <td className="py-3.5 px-4 text-xs tabular-nums text-slate-600">{d.upload_date}</td>
                    <td className="py-3.5 px-4 text-xs tabular-nums font-medium text-slate-900">{d.expiry_date}</td>
                    <td className="py-3.5 px-4">
                      <StatusIndicator label={d.status} />
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {d.file_path && (
                          <button
                            type="button"
                            onClick={() => downloadProtectedFile(`/api/compliance/${d.id}/download`, d.original_filename)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>File</span>
                          </button>
                        )}
                        {role === 'vendor' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDoc(d);
                                setDocForm({
                                  document_name: d.document_name,
                                  category: d.category,
                                  expiry_date: d.expiry_date,
                                  notes: d.notes || '',
                                });
                                setFile(null);
                                setModalOpen(true);
                              }}
                              className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                            >
                              Replace
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(d.id)}
                              className="p-1.5 text-red-700 bg-red-50 hover:bg-red-100 rounded cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingDoc ? 'Update Compliance Document' : 'Upload Compliance Document'}
        subtitle="Supported file uploads: PDF, PNG, JPG, TXT, DOC, DOCX (max 8MB)."
      >
        <form onSubmit={handleSaveDoc} className="space-y-3.5 text-sm">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Document Name</label>
            <input
              type="text"
              required
              value={docForm.document_name}
              onChange={(e) => setDocForm({ ...docForm, document_name: e.target.value })}
              placeholder="e.g., SOC2 Type II Report 2026"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={docForm.category}
                onChange={(e) => setDocForm({ ...docForm, category: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option>Security &amp; Privacy</option>
                <option>Insurance</option>
                <option>Regulatory License</option>
                <option>Quality Assurance</option>
                <option>Tax &amp; Financial</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Expiry Date</label>
              <input
                type="date"
                required
                value={docForm.expiry_date}
                onChange={(e) => setDocForm({ ...docForm, expiry_date: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Attach File (Optional)</label>
            <input
              type="file"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:bg-slate-100 file:text-slate-800 hover:file:bg-slate-200"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <textarea
              rows={2}
              value={docForm.notes}
              onChange={(e) => setDocForm({ ...docForm, notes: e.target.value })}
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
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              Save Document
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function IncidentsModule({ role }: { role: UserRole }) {
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [vendors, setVendors] = useState<VendorProfile[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [severityFilter, setSeverityFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [reportModal, setReportModal] = useState(false);
  const [reportForm, setReportForm] = useState({
    vendor_id: 0,
    project_id: '',
    title: '',
    description: '',
    incident_date: new Date().toISOString().slice(0, 10),
    severity: 'Medium',
  });

  const [editingIncident, setEditingIncident] = useState<IncidentRecord | null>(null);
  const [editForm, setEditForm] = useState({
    status: 'Under Investigation',
    severity: 'Medium',
    resolution_details: '',
  });

  async function loadAll() {
    setLoading(true);
    try {
      const rows = await apiRequest<IncidentRecord[]>(
        `/api/incidents?severity=${encodeURIComponent(severityFilter)}`
      );
      setIncidents(rows);
      if (role === 'company') {
        const [vRows, pRows] = await Promise.all([
          apiRequest<VendorProfile[]>('/api/vendors'),
          apiRequest<ProjectRecord[]>('/api/projects'),
        ]);
        setVendors(vRows);
        setProjects(pRows);
        if (vRows.length > 0 && reportForm.vendor_id === 0) {
          setReportForm((prev) => ({ ...prev, vendor_id: vRows[0].id }));
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load incidents.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [severityFilter]);

  async function handleReportIncident(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/incidents', {
        method: 'POST',
        body: JSON.stringify({
          ...reportForm,
          project_id: reportForm.project_id ? Number(reportForm.project_id) : null,
        }),
      });
      setReportModal(false);
      setFeedback('Incident reported. Vendor risk assessment updated and party notified.');
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to report incident.');
    }
  }

  async function handleUpdateIncident(e: React.FormEvent) {
    e.preventDefault();
    if (!editingIncident) return;
    setError(null);
    try {
      await apiRequest(`/api/incidents/${editingIncident.id}`, {
        method: 'PATCH',
        body: JSON.stringify(editForm),
      });
      setEditingIncident(null);
      setFeedback('Incident status updated and vendor risk recalculated.');
      await loadAll();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update incident.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Incident Management</h2>
          <p className="text-sm text-slate-500">
            Track SLA breaches, security events, and operational escalations tied directly to vendor risk scoring.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
          >
            <option value="All">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>

          {role === 'company' && (
            <button
              type="button"
              onClick={() => setReportModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Report Incident</span>
            </button>
          )}
        </div>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">{error}</div>}
      {feedback && (
        <div className="p-3 bg-teal-50 border border-teal-200 rounded-lg text-xs text-teal-900">{feedback}</div>
      )}

      {loading ? (
        <div className="h-48 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : incidents.length === 0 ? (
        <EmptyState
          title="No incidents recorded"
          description="Operational incidents logged by companies appear here with severity tracking and resolution notes."
        />
      ) : (
        <div className="space-y-4">
          {incidents.map((inc) => (
            <div key={inc.id} className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-base font-bold text-slate-900">{inc.title}</h3>
                    <StatusIndicator label={inc.severity} />
                    <StatusIndicator label={inc.status} />
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {role === 'company' ? `Vendor: ${inc.vendor_name}` : `Reported by: ${inc.company_name}`} · Date:{' '}
                    {inc.incident_date}
                    {inc.project_title ? ` · Project: ${inc.project_title}` : ''}
                  </p>
                  <p className="mt-3 text-sm text-slate-700">{inc.description}</p>
                  {inc.resolution_details && (
                    <p className="mt-2.5 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
                      <strong>Resolution Notes:</strong> {inc.resolution_details}
                    </p>
                  )}
                </div>

                {role === 'company' && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingIncident(inc);
                      setEditForm({
                        status: inc.status,
                        severity: inc.severity,
                        resolution_details: inc.resolution_details || '',
                      });
                    }}
                    className="px-3.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg shrink-0 cursor-pointer"
                  >
                    Update Status
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Report Incident Modal */}
      <Modal
        open={reportModal}
        onClose={() => setReportModal(false)}
        title="Report Vendor Incident"
        subtitle="Reporting an open incident immediately updates the vendor's risk score."
      >
        <form onSubmit={handleReportIncident} className="space-y-3.5 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Vendor Involved</label>
              <select
                value={reportForm.vendor_id}
                onChange={(e) => setReportForm({ ...reportForm, vendor_id: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.vendor_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Related Project (Optional)</label>
              <select
                value={reportForm.project_id}
                onChange={(e) => setReportForm({ ...reportForm, project_id: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">None</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Severity</label>
              <select
                value={reportForm.severity}
                onChange={(e) => setReportForm({ ...reportForm, severity: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Incident Date</label>
              <input
                type="date"
                required
                value={reportForm.incident_date}
                onChange={(e) => setReportForm({ ...reportForm, incident_date: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Incident Title</label>
            <input
              type="text"
              required
              value={reportForm.title}
              onChange={(e) => setReportForm({ ...reportForm, title: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <textarea
              rows={3}
              required
              value={reportForm.description}
              onChange={(e) => setReportForm({ ...reportForm, description: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setReportModal(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              Submit Incident
            </button>
          </div>
        </form>
      </Modal>

      {/* Update Incident Modal */}
      <Modal
        open={Boolean(editingIncident)}
        onClose={() => setEditingIncident(null)}
        title={`Update Incident: ${editingIncident?.title || ''}`}
      >
        <form onSubmit={handleUpdateIncident} className="space-y-3.5 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={editForm.status}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="Open">Open</option>
                <option value="Under Investigation">Under Investigation</option>
                <option value="Resolved">Resolved</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Severity</label>
              <select
                value={editForm.severity}
                onChange={(e) => setEditForm({ ...editForm, severity: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Resolution Details</label>
            <textarea
              rows={3}
              value={editForm.resolution_details}
              onChange={(e) => setEditForm({ ...editForm, resolution_details: e.target.value })}
              placeholder="Document remediation steps and root cause resolution..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setEditingIncident(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              Save Update
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
