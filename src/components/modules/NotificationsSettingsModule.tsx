import React, { useEffect, useState } from 'react';
import { Check, CheckCheck, KeyRound, LogOut, Mail, Shield, X } from 'lucide-react';
import { apiRequest, setAuthToken } from '../../api.ts';
import type { AuthContextData, NotificationRecord, SessionInfo, WorkspaceTab } from '../../types.ts';
import { EmptyState, Modal, StatusIndicator, formatUtcTimestamp } from '../ui/Primitives.tsx';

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
          <h2 className="text-xl font-bold text-[#0F172A]">Notifications Center</h2>
          <p className="text-sm text-[#64748B]">
            Persistent operational alerts synchronized with real SMTP email delivery status.
          </p>
        </div>
        <button
          type="button"
          onClick={markAllRead}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F172A] bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-md cursor-pointer"
        >
          <CheckCheck className="w-4 h-4" />
          <span>Mark All as Read</span>
        </button>
      </div>

      {loading ? (
        <div className="h-44 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
      ) : items.length === 0 ? (
        <EmptyState title="No notifications yet" description="Event updates appear here automatically." />
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-lg divide-y divide-[#E2E8F0]">
          {items.map((n) => (
            <div
              key={n.id}
              className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                n.is_read ? 'bg-white' : 'bg-blue-50/35'
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <p className="text-sm font-semibold text-[#0F172A]">{n.title}</p>
                  {!n.is_read && <span className="text-[11px] font-semibold text-[#1D4ED8]">Unread</span>}
                  <StatusIndicator
                    label={
                      n.email_status === 'sent'
                        ? 'Email Sent'
                        : n.email_status === 'not_configured'
                        ? 'SMTP Not Configured'
                        : n.email_status === 'failed'
                        ? 'Email Failed'
                        : 'In-App'
                    }
                  />
                </div>
                <p className="text-sm text-[#64748B] mt-1">{n.message}</p>
                <p className="text-xs font-mono text-[#64748B] mt-1">{formatUtcTimestamp(n.created_at)}</p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (!n.is_read) markRead(n.id);
                    onNavigate((n.link_tab as WorkspaceTab) || 'overview');
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-[#0F172A] bg-[#F8FAFC] hover:bg-slate-100 border border-[#E2E8F0] rounded-md cursor-pointer"
                >
                  Open Module
                </button>
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={() => markRead(n.id)}
                    className="px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] hover:bg-blue-50 rounded-md cursor-pointer"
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

interface SecuritySessionsPayload {
  currentSessionRef: string;
  activeCount: number;
  sessions: SessionInfo[];
  recentSecurityEvents: Array<{
    id: number;
    action_type: string;
    entity_type: string;
    description: string;
    ip_address: string;
    session_ref: string;
    created_at: string;
  }>;
}

export function ProfileSettingsModule({
  auth,
  onUpdated,
  onForceSignedOut,
}: {
  auth: AuthContextData;
  onUpdated: (ctx: AuthContextData) => void;
  onForceSignedOut: () => void;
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

  // Security & Session State
  const [secData, setSecData] = useState<SecuritySessionsPayload | null>(null);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwLoading, setPwLoading] = useState(false);
  const [secMsg, setSecMsg] = useState<string | null>(null);
  const [secErr, setSecErr] = useState<string | null>(null);
  const [logoutAllConfirmOpen, setLogoutAllConfirmOpen] = useState(false);

  async function loadSecurityInfo() {
    try {
      const s = await apiRequest<SecuritySessionsPayload>('/api/auth/sessions');
      setSecData(s);
    } catch {
      // Ignore if session ended
    }
  }

  useEffect(() => {
    loadSecurityInfo();
  }, []);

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
      setMessage('Organization profile updated successfully.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  }

  const pwRules = [
    { label: '8+ chars', ok: pwForm.newPassword.length >= 8 },
    { label: 'Uppercase', ok: /[A-Z]/.test(pwForm.newPassword) },
    { label: 'Lowercase', ok: /[a-z]/.test(pwForm.newPassword) },
    { label: 'Number', ok: /[0-9]/.test(pwForm.newPassword) },
    { label: 'Special char', ok: /[^A-Za-z0-9]/.test(pwForm.newPassword) },
  ];

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setSecErr(null);
    setSecMsg(null);
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setSecErr('New password and confirmation do not match.');
      return;
    }
    if (pwRules.some((r) => !r.ok)) {
      setSecErr('New password must satisfy all 5 complexity rules.');
      return;
    }
    setPwLoading(true);
    try {
      const res = await apiRequest<{ message: string; token: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: pwForm.currentPassword,
          newPassword: pwForm.newPassword,
        }),
      });
      if (res.token) setAuthToken(res.token);
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setSecMsg(res.message);
      await loadSecurityInfo();
    } catch (e) {
      setSecErr(e instanceof Error ? e.message : 'Password change failed.');
    } finally {
      setPwLoading(false);
    }
  }

  async function handleRevokeSession(sessionRef: string) {
    setSecErr(null);
    try {
      const res = await apiRequest<{ message: string; revokedCurrent: boolean }>(
        `/api/auth/sessions/${encodeURIComponent(sessionRef)}/revoke`,
        { method: 'POST' }
      );
      if (res.revokedCurrent) {
        onForceSignedOut();
        return;
      }
      setSecMsg(`Revoked session ${sessionRef}.`);
      await loadSecurityInfo();
    } catch (e) {
      setSecErr(e instanceof Error ? e.message : 'Failed to revoke session.');
    }
  }

  async function handleLogoutAllSessions() {
    setSecErr(null);
    try {
      await apiRequest('/api/auth/logout-all', { method: 'POST' });
      setLogoutAllConfirmOpen(false);
      onForceSignedOut();
    } catch (e) {
      setSecErr(e instanceof Error ? e.message : 'Failed to terminate all sessions.');
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-bold text-[#0F172A]">
          {isCompany ? 'Company Settings, Security & SMTP' : 'Vendor Settings, Security & SMTP'}
        </h2>
        <p className="text-sm text-[#64748B]">
          Manage your organization profile, password security, active sessions, and SMTP email delivery status.
        </p>
      </div>

      {/* SMTP Configuration Card */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Mail className="w-5 h-5 text-[#1D4ED8]" />
            <h3 className="text-sm font-bold text-[#0F172A]">Real SMTP Email Delivery Status</h3>
          </div>
          <StatusIndicator label={auth.emailStatus.configured ? 'Configured' : 'Not Configured'} />
        </div>
        {auth.emailStatus.configured ? (
          <p className="text-xs text-[#64748B]">
            Active SMTP Host: <strong className="font-mono text-[#0F172A]">{auth.emailStatus.host}</strong> (Port{' '}
            <span className="font-mono">{auth.emailStatus.port}</span>) · Sender:{' '}
            <span className="font-mono">{auth.emailStatus.from}</span>
          </p>
        ) : (
          <div className="text-xs text-[#64748B] space-y-2">
            <p>
              SMTP credentials are not currently set. VendorPulse records in-app notifications without simulating email delivery.
            </p>
            <p className="font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded p-3 text-[11px] text-[#0F172A]">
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

      {/* ACCOUNT SECURITY SETTINGS */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-[#1D4ED8]" />
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">Account Security &amp; Session Governance</h3>
              <p className="text-xs text-[#64748B]">
                Current Session Ref:{' '}
                <span className="font-mono font-semibold text-[#0F172A]">
                  {secData?.currentSessionRef || auth.sessionRef || 'active'}
                </span>{' '}
                · Active Sessions:{' '}
                <span className="font-mono font-semibold text-[#1D4ED8]">{secData?.activeCount ?? 1}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setLogoutAllConfirmOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#DC2626] bg-red-50 hover:bg-red-100 border border-red-200 rounded-md cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Logout All Active Sessions</span>
          </button>
        </div>

        {secErr && <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-[#DC2626]">{secErr}</div>}
        {secMsg && <div className="p-3 bg-green-50 border border-green-200 rounded-md text-xs text-[#16A34A]">{secMsg}</div>}

        <div className="grid lg:grid-cols-2 gap-6">
          {/* Change Password Form */}
          <form onSubmit={handleChangePassword} className="space-y-3.5 p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#1D4ED8]" />
              <h4 className="text-xs font-bold uppercase tracking-wide text-[#0F172A]">Change Password</h4>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Current Password</label>
              <input
                type="password"
                required
                value={pwForm.currentPassword}
                onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-md bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">New Password</label>
              <input
                type="password"
                required
                value={pwForm.newPassword}
                onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-md bg-white"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {pwRules.map((r) => (
                <span
                  key={r.label}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono rounded border ${
                    r.ok
                      ? 'bg-green-50 text-[#16A34A] border-green-200'
                      : 'bg-white text-[#64748B] border-[#E2E8F0]'
                  }`}
                >
                  {r.ok ? <Check className="w-2.5 h-2.5" /> : <X className="w-2.5 h-2.5" />}
                  {r.label}
                </span>
              ))}
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Confirm New Password</label>
              <input
                type="password"
                required
                value={pwForm.confirmPassword}
                onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-md bg-white"
              />
            </div>
            <button
              type="submit"
              disabled={pwLoading}
              className="w-full py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
            >
              {pwLoading ? 'Updating Password...' : 'Update Password & Revoke Prior Sessions'}
            </button>
          </form>

          {/* Active & Recent Sessions */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#0F172A]">Tracked Server Sessions</h4>
            {!secData || secData.sessions.length === 0 ? (
              <p className="text-xs text-[#64748B]">No active session records found.</p>
            ) : (
              <div className="border border-[#E2E8F0] rounded-lg divide-y divide-[#E2E8F0] max-h-64 overflow-y-auto">
                {secData.sessions.map((s) => (
                  <div key={s.session_ref} className="p-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-[#0F172A]">{s.session_ref}</span>
                        {s.is_current && (
                          <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-blue-50 text-[#1D4ED8] border border-blue-200 rounded">
                            CURRENT
                          </span>
                        )}
                        {s.revoked === 1 && <StatusIndicator label="Revoked" />}
                      </div>
                      <p className="text-[11px] font-mono text-[#64748B] truncate mt-0.5">
                        IP: {s.ip_address || '—'} · Last seen {formatUtcTimestamp(s.last_seen_at)}
                      </p>
                      {s.revoked === 1 && s.revoked_reason && (
                        <p className="text-[10px] font-mono text-[#DC2626]">Reason: {s.revoked_reason}</p>
                      )}
                    </div>
                    {!s.revoked && (
                      <button
                        type="button"
                        onClick={() => handleRevokeSession(s.session_ref)}
                        className="px-2.5 py-1 text-[11px] font-semibold text-[#DC2626] bg-red-50 hover:bg-red-100 rounded cursor-pointer shrink-0"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Recent Security Activity */}
        {secData && secData.recentSecurityEvents.length > 0 && (
          <div className="pt-4 border-t border-[#E2E8F0]">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#0F172A] mb-2">
              Recent Security &amp; Account Activity
            </h4>
            <div className="border border-[#E2E8F0] rounded-lg divide-y divide-[#E2E8F0]">
              {secData.recentSecurityEvents.slice(0, 5).map((ev) => (
                <div key={ev.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-semibold text-[#1D4ED8] bg-blue-50 px-1.5 py-0.5 rounded">
                      {ev.action_type}
                    </span>
                    <span className="text-[#0F172A]">{ev.description}</span>
                  </div>
                  <span className="font-mono text-[11px] text-[#64748B]">
                    {ev.ip_address || '—'} · {formatUtcTimestamp(ev.created_at)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-[#DC2626]">{error}</div>}
      {message && (
        <div className="p-3 bg-green-50 border border-green-200 rounded-md text-xs text-[#16A34A]">{message}</div>
      )}

      {/* Organization Profile Form */}
      <form onSubmit={handleSave} className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4 text-sm">
        <h3 className="text-sm font-bold text-[#0F172A] pb-2 border-b border-[#E2E8F0]">
          {isCompany ? 'Organization Profile' : 'Vendor Business Profile'}
        </h3>
        {isCompany ? (
          <>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">Company Name</label>
                <input
                  type="text"
                  required
                  value={companyForm.company_name}
                  onChange={(e) => setCompanyForm({ ...companyForm, company_name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">Account Owner Name</label>
                <input
                  type="text"
                  required
                  value={companyForm.full_name}
                  onChange={(e) => setCompanyForm({ ...companyForm, full_name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">Industry</label>
                <input
                  type="text"
                  value={companyForm.industry}
                  onChange={(e) => setCompanyForm({ ...companyForm, industry: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">Website</label>
                <input
                  type="text"
                  value={companyForm.website}
                  onChange={(e) => setCompanyForm({ ...companyForm, website: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">Phone</label>
                <input
                  type="text"
                  value={companyForm.phone}
                  onChange={(e) => setCompanyForm({ ...companyForm, phone: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">Address</label>
                <input
                  type="text"
                  value={companyForm.address}
                  onChange={(e) => setCompanyForm({ ...companyForm, address: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Company Description</label>
              <textarea
                rows={3}
                value={companyForm.description}
                onChange={(e) => setCompanyForm({ ...companyForm, description: e.target.value })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
              />
            </div>
          </>
        ) : (
          <>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">Vendor Business Name</label>
                <input
                  type="text"
                  required
                  value={vendorForm.vendor_name}
                  onChange={(e) => setVendorForm({ ...vendorForm, vendor_name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">Business Category</label>
                <select
                  value={vendorForm.business_category}
                  onChange={(e) => setVendorForm({ ...vendorForm, business_category: e.target.value })}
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
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">Contact Name</label>
                <input
                  type="text"
                  required
                  value={vendorForm.contact_name}
                  onChange={(e) => setVendorForm({ ...vendorForm, contact_name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">Location</label>
                <input
                  type="text"
                  value={vendorForm.location}
                  onChange={(e) => setVendorForm({ ...vendorForm, location: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0F172A] mb-1">Years Experience</label>
                <input
                  type="number"
                  min={0}
                  value={vendorForm.years_experience}
                  onChange={(e) => setVendorForm({ ...vendorForm, years_experience: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Services Offered</label>
              <input
                type="text"
                value={vendorForm.services_offered}
                onChange={(e) => setVendorForm({ ...vendorForm, services_offered: e.target.value })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#0F172A] mb-1">Business Description</label>
              <textarea
                rows={3}
                value={vendorForm.description}
                onChange={(e) => setVendorForm({ ...vendorForm, description: e.target.value })}
                className="w-full px-3 py-2 border border-[#E2E8F0] rounded-md"
              />
            </div>
          </>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Profile Changes'}
          </button>
        </div>
      </form>

      {/* Logout All Active Sessions Confirmation Modal */}
      <Modal
        open={logoutAllConfirmOpen}
        onClose={() => setLogoutAllConfirmOpen(false)}
        title="Logout All Active Sessions"
        subtitle="This immediately revokes every active token across all browsers and devices, including your current session."
      >
        <div className="space-y-4 text-sm">
          <p className="text-xs text-[#64748B] leading-relaxed">
            You will be redirected to the sign-in screen and required to authenticate again. An immutable audit event
            will record this global session termination.
          </p>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setLogoutAllConfirmOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleLogoutAllSessions}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#DC2626] hover:bg-red-700 rounded-md cursor-pointer"
            >
              Confirm Logout All Sessions
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
