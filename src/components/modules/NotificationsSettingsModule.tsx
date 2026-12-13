import React, { useEffect, useState } from 'react';
import { CheckCheck, Mail } from 'lucide-react';
import { apiRequest } from '../../api.ts';
import type { AuthContextData, NotificationRecord, WorkspaceTab } from '../../types.ts';
import { EmptyState, StatusIndicator } from '../ui/Primitives.tsx';

export function NotificationsModule({
  onNavigate,
  onNotificationsChanged,
}: {
  onNavigate: (tab: WorkspaceTab) => void;
  onNotificationsChanged: () => void;
}) {
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);

  async function loadNotifications() {
    setLoading(true);
    try {
      const rows = await apiRequest<NotificationRecord[]>('/api/notifications');
      setItems(rows);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadNotifications();
  }, []);

  async function markRead(id: number) {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
    await loadNotifications();
    onNotificationsChanged();
  }

  async function markAllRead() {
    await apiRequest('/api/notifications/mark-all-read', { method: 'POST' });
    await loadNotifications();
    onNotificationsChanged();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Notifications Center</h2>
          <p className="text-sm text-slate-500">
            Persistent alerts synchronized with real SMTP email delivery status.
          </p>
        </div>
        <button
          type="button"
          onClick={markAllRead}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
        >
          <CheckCheck className="w-4 h-4" />
          <span>Mark All as Read</span>
        </button>
      </div>

      {loading ? (
        <div className="h-44 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : items.length === 0 ? (
        <EmptyState title="No notifications yet" description="Event updates appear here automatically." />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {items.map((n) => (
            <div
              key={n.id}
              className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                n.is_read ? 'bg-white' : 'bg-teal-50/35'
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                  {!n.is_read && (
                    <span className="text-[11px] font-semibold text-teal-700">Unread</span>
                  )}
                  <StatusIndicator label={n.email_status === 'sent' ? 'Email Sent' : n.email_status === 'not_configured' ? 'SMTP Not Configured' : n.email_status === 'failed' ? 'Email Failed' : 'In-App'} />
                </div>
                <p className="text-sm text-slate-600 mt-1">{n.message}</p>
                <p className="text-xs text-slate-400 mt-1">{n.created_at.slice(0, 16).replace('T', ' ')}</p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (!n.is_read) markRead(n.id);
                    onNavigate((n.link_tab as WorkspaceTab) || 'overview');
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Open Module
                </button>
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={() => markRead(n.id)}
                    className="px-3 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-50 rounded-lg cursor-pointer"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProfileSettingsModule({
  auth,
  onUpdated,
}: {
  auth: AuthContextData;
  onUpdated: (ctx: AuthContextData) => void;
}) {
  const isCompany = auth.user.role === 'company';
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [companyForm, setCompanyForm] = useState({
    full_name: auth.user.full_name || '',
    company_name: auth.companyProfile?.company_name || '',
    industry: auth.companyProfile?.industry || '',
    website: auth.companyProfile?.website || '',
    phone: auth.companyProfile?.phone || '',
    address: auth.companyProfile?.address || '',
    description: auth.companyProfile?.description || '',
  });

  const [vendorForm, setVendorForm] = useState({
    vendor_name: auth.vendorProfile?.vendor_name || '',
    business_category: auth.vendorProfile?.business_category || '',
    services_offered: auth.vendorProfile?.services_offered || '',
    contact_name: auth.vendorProfile?.contact_name || auth.user.full_name || '',
    phone: auth.vendorProfile?.phone || '',
    location: auth.vendorProfile?.location || '',
    years_experience: auth.vendorProfile?.years_experience || 1,
    description: auth.vendorProfile?.description || '',
  });

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const updated = await apiRequest<AuthContextData>(
        isCompany ? '/api/profile/company' : '/api/profile/vendor',
        {
          method: 'PUT',
          body: JSON.stringify(isCompany ? companyForm : vendorForm),
        }
      );
      onUpdated(updated);
      setMessage('Profile updated successfully.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-xl font-bold text-slate-900">
          {isCompany ? 'Company Profile & Email Integration' : 'Vendor Profile & Email Integration'}
        </h2>
        <p className="text-sm text-slate-500">
          Manage your organization profile and verify live SMTP email configuration status.
        </p>
      </div>

      {/* SMTP Configuration Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Mail className="w-5 h-5 text-slate-700" />
            <h3 className="text-sm font-bold text-slate-900">Real SMTP Email Delivery Status</h3>
          </div>
          <StatusIndicator label={auth.emailStatus.configured ? 'Configured' : 'Not Configured'} />
        </div>
        {auth.emailStatus.configured ? (
          <p className="text-xs text-slate-600">
            Active SMTP Host: <strong className="font-mono text-slate-900">{auth.emailStatus.host}</strong> (Port{' '}
            <span className="font-mono">{auth.emailStatus.port}</span>) · Sender:{' '}
            <span className="font-mono">{auth.emailStatus.from}</span>
          </p>
        ) : (
          <div className="text-xs text-slate-600 space-y-2">
            <p>
              SMTP credentials are not currently set. VendorPulse honestly records in-app notifications without pretending emails were sent.
            </p>
            <p className="font-mono bg-slate-50 border border-slate-200 rounded-lg p-3 text-[11px] text-slate-800">
              SMTP_HOST=smtp.gmail.com{'\n'}
              SMTP_PORT=587{'\n'}
              SMTP_SECURE=false{'\n'}
              SMTP_USER=your-email@gmail.com{'\n'}
              SMTP_PASS=your-16-char-app-password{'\n'}
              SMTP_FROM=&quot;VendorPulse &lt;your-email@gmail.com&gt;&quot;
            </p>
            <p>{auth.emailStatus.instructions}</p>
          </div>
        )}
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">{error}</div>}
      {message && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">{message}</div>
      )}

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-sm">
        {isCompany ? (
          <>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Company Name</label>
                <input
                  type="text"
                  required
                  value={companyForm.company_name}
                  onChange={(e) => setCompanyForm({ ...companyForm, company_name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Account Owner Name</label>
                <input
                  type="text"
                  required
                  value={companyForm.full_name}
                  onChange={(e) => setCompanyForm({ ...companyForm, full_name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Industry</label>
                <input
                  type="text"
                  value={companyForm.industry}
                  onChange={(e) => setCompanyForm({ ...companyForm, industry: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Website</label>
                <input
                  type="text"
                  value={companyForm.website}
                  onChange={(e) => setCompanyForm({ ...companyForm, website: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                <input
                  type="text"
                  value={companyForm.phone}
                  onChange={(e) => setCompanyForm({ ...companyForm, phone: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                <input
                  type="text"
                  value={companyForm.address}
                  onChange={(e) => setCompanyForm({ ...companyForm, address: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Company Description</label>
              <textarea
                rows={3}
                value={companyForm.description}
                onChange={(e) => setCompanyForm({ ...companyForm, description: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </>
        ) : (
          <>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Vendor Business Name</label>
                <input
                  type="text"
                  required
                  value={vendorForm.vendor_name}
                  onChange={(e) => setVendorForm({ ...vendorForm, vendor_name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Business Category</label>
                <select
                  value={vendorForm.business_category}
                  onChange={(e) => setVendorForm({ ...vendorForm, business_category: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option>Cybersecurity &amp; Cloud</option>
                  <option>Logistics &amp; Supply Chain</option>
                  <option>Hardware &amp; IoT</option>
                  <option>Enterprise Software</option>
                  <option>Compliance &amp; Audit</option>
                </select>
              </div>
            </div>
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Contact Name</label>
                <input
                  type="text"
                  required
                  value={vendorForm.contact_name}
                  onChange={(e) => setVendorForm({ ...vendorForm, contact_name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Location</label>
                <input
                  type="text"
                  value={vendorForm.location}
                  onChange={(e) => setVendorForm({ ...vendorForm, location: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Years Experience</label>
                <input
                  type="number"
                  min={0}
                  value={vendorForm.years_experience}
                  onChange={(e) => setVendorForm({ ...vendorForm, years_experience: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Services Offered</label>
              <input
                type="text"
                value={vendorForm.services_offered}
                onChange={(e) => setVendorForm({ ...vendorForm, services_offered: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Business Description</label>
              <textarea
                rows={3}
                value={vendorForm.description}
                onChange={(e) => setVendorForm({ ...vendorForm, description: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Profile Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
