import React, { useEffect, useState } from 'react';
import { BellRing, Check, CheckCheck, KeyRound, LogOut, Mail, Shield, SlidersHorizontal, X } from 'lucide-react';
import { apiRequest, setAuthToken } from '../../api.ts';
import type {
  AuthContextData,
  NotificationPreferences,
  NotificationRecord,
  SessionInfo,
  WorkspaceTab,
} from '../../types.ts';
import {
  EmptyState,
  Modal,
  StatusIndicator,
  TerminalSectionHeader,
  formatUtcTimestamp,
} from '../ui/Primitives.tsx';

const CATEGORY_OPTIONS = [
  { id: 'all', label: 'ALL' },
  { id: 'contract_expiry', label: 'CONTRACTS' },
  { id: 'compliance_expiry', label: 'COMPLIANCE' },
  { id: 'incidents', label: 'INCIDENTS' },
  { id: 'corrective_actions', label: 'REMEDIATION' },
  { id: 'projects', label: 'PROJECTS' },
  { id: 'reviews', label: 'REVIEWS' },
];

const DEFAULT_PREFS: NotificationPreferences = {
  contract_expiry: true,
  compliance_expiry: true,
  incidents: true,
  corrective_actions: true,
  projects: true,
  reviews: true,
  email_digest: true,
};

export function NotificationsModule({
  onNavigate,
  onNotificationsChanged,
}: {
  onNavigate: (tab: WorkspaceTab) => void;
  onNotificationsChanged: () => void;
}) {
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [category, setCategory] = useState('all');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_PREFS);
  const [showPrefs, setShowPrefs] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefFeedback, setPrefFeedback] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadNotifications() {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (category !== 'all') qs.set('category', category);
      if (unreadOnly) qs.set('unread_only', 'true');
      const [rows, loadedPrefs] = await Promise.all([
        apiRequest<NotificationRecord[]>(`/api/notifications?${qs.toString()}`),
        apiRequest<NotificationPreferences>('/api/notifications/preferences'),
      ]);
      setItems(rows);
      setPrefs(loadedPrefs);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadNotifications();
  }, [category, unreadOnly]);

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

  async function savePreferences(next: NotificationPreferences) {
    setSavingPrefs(true);
    setPrefFeedback(null);
    try {
      const saved = await apiRequest<NotificationPreferences>('/api/notifications/preferences', {
        method: 'PUT',
        body: JSON.stringify(next),
      });
      setPrefs(saved);
      setPrefFeedback('Notification preferences persisted to your account.');
    } finally {
      setSavingPrefs(false);
    }
  }

  return (
    <div className="space-y-6">
      <TerminalSectionHeader
        prefix="> SYSTEM // NOTIFICATIONS"
        title="[11] ALERTS_&_ROUTING_PREFERENCES"
        subtitle="Persistent operational alerts categorized by governance domain and synchronized with real SMTP delivery telemetry."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowPrefs((s) => !s)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-xs font-semibold border cursor-pointer ${
                showPrefs
                  ? 'bg-[#22C55E]/10 text-[#22C55E] border-[#22C55E]'
                  : 'bg-[#0D0D0D] text-[#F5F5F5] border-[#262626] hover:border-[#22C55E]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>PREFERENCES</span>
            </button>
            <button
              type="button"
              onClick={markAllRead}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>MARK ALL READ</span>
            </button>
          </div>
        }
      />

      {/* Preferences Panel */}
      {showPrefs && (
        <div className="bg-[#0D0D0D] border border-[#22C55E]/60 p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <BellRing className="w-4 h-4 text-[#22C55E]" />
              <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">
                Alert Routing &amp; SMTP Delivery Preferences
              </h3>
            </div>
            <button
              type="button"
              disabled={savingPrefs}
              onClick={() => savePreferences(prefs)}
              className="px-3.5 py-1.5 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 cursor-pointer"
            >
              {savingPrefs ? 'SAVING...' : 'SAVE PREFERENCES'}
            </button>
          </div>

          {prefFeedback && (
            <div className="p-2.5 bg-[#22C55E]/10 border border-[#22C55E]/50 font-mono text-xs text-[#22C55E]">
              [OK] {prefFeedback}
            </div>
          )}

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {(
              [
                ['contract_expiry', 'Contract Expiry & Renewals'],
                ['compliance_expiry', 'Compliance Expiry & Reviews'],
                ['incidents', 'Incident Escalations'],
                ['corrective_actions', 'Corrective Actions'],
                ['projects', 'Project & Milestone Events'],
                ['reviews', 'Two-Way Reviews'],
                ['email_digest', 'Send Real SMTP Email Alerts'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center gap-2.5 p-2.5 bg-[#050505] border border-[#262626] cursor-pointer hover:border-[#22C55E]/50"
              >
                <input
                  type="checkbox"
                  checked={Boolean(prefs[key])}
                  onChange={(e) => setPrefs({ ...prefs, [key]: e.target.checked })}
                  className="accent-[#22C55E]"
                />
                <span className="text-[#F5F5F5]">{label}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center border border-[#262626] bg-[#0D0D0D]">
          {CATEGORY_OPTIONS.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`px-3 py-1.5 font-mono text-[11px] font-bold border-r last:border-r-0 border-[#262626] cursor-pointer ${
                category === cat.id ? 'bg-[#22C55E] text-black' : 'text-[#A1A1AA] hover:text-[#F5F5F5]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#0D0D0D] border border-[#262626] font-mono text-xs text-[#F5F5F5] cursor-pointer">
          <input
            type="checkbox"
            checked={unreadOnly}
            onChange={(e) => setUnreadOnly(e.target.checked)}
            className="accent-[#22C55E]"
          />
          <span>UNREAD ONLY</span>
        </label>
      </div>

      {loading ? (
        <div className="h-44 bg-[#0D0D0D] border border-[#262626] animate-pulse" />
      ) : items.length === 0 ? (
        <EmptyState title="No notifications match filters" description="Event updates appear here automatically." />
      ) : (
        <div className="bg-[#0D0D0D] border border-[#262626] divide-y divide-[#262626]">
          {items.map((n) => (
            <div
              key={n.id}
              className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                n.is_read ? 'bg-[#0D0D0D]' : 'bg-[#22C55E]/5 border-l-2 border-l-[#22C55E]'
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <p className="font-mono text-sm font-bold text-[#F5F5F5]">{n.title}</p>
                  {!n.is_read && <StatusIndicator label="Unread" />}
                  {n.category && (
                    <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 border border-[#262626] bg-[#050505] text-[#A1A1AA]">
                      {n.category}
                    </span>
                  )}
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
                <p className="text-sm text-[#A1A1AA] mt-1">{n.message}</p>
                <p className="text-xs font-mono text-[#71717A] mt-1">{formatUtcTimestamp(n.created_at)}</p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (!n.is_read) markRead(n.id);
                    onNavigate((n.link_tab as WorkspaceTab) || 'overview');
                  }}
                  className="px-3 py-1.5 font-mono text-xs font-semibold text-[#F5F5F5] bg-[#050505] hover:bg-[#171717] border border-[#262626] hover:border-[#22C55E] cursor-pointer"
                >
                  OPEN MODULE
                </button>
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={() => markRead(n.id)}
                    className="px-3 py-1.5 font-mono text-xs font-bold text-[#22C55E] border border-[#22C55E]/50 hover:bg-[#22C55E]/10 cursor-pointer"
                  >
                    MARK READ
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
      <TerminalSectionHeader
        prefix={isCompany ? '> COMPANY // SECURITY_SETTINGS' : '> VENDOR // SECURITY_SETTINGS'}
        title="[12] PROFILE_SECURITY_&_SMTP"
        subtitle="Manage your organization profile, password rotation, revocable server-side sessions, and SMTP email delivery configuration."
      />

      {/* SMTP Configuration Card */}
      <div className="bg-[#0D0D0D] border border-[#262626] p-5 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Mail className="w-4 h-4 text-[#22C55E]" />
            <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">Real SMTP Email Delivery Status</h3>
          </div>
          <StatusIndicator label={auth.emailStatus.configured ? 'Configured' : 'Not Configured'} />
        </div>
        {auth.emailStatus.configured ? (
          <p className="text-xs text-[#A1A1AA]">
            Active SMTP Host: <strong className="font-mono text-[#F5F5F5]">{auth.emailStatus.host}</strong> (Port{' '}
            <span className="font-mono text-[#F5F5F5]">{auth.emailStatus.port}</span>) · Sender:{' '}
            <span className="font-mono text-[#F5F5F5]">{auth.emailStatus.from}</span>
          </p>
        ) : (
          <div className="text-xs text-[#A1A1AA] space-y-2">
            <p>
              SMTP credentials are not currently set. VendorPulse records in-app notifications without simulating email delivery.
            </p>
            <pre className="font-mono bg-[#050505] border border-[#262626] p-3 text-[11px] text-[#F5F5F5] overflow-x-auto">
              {`SMTP_HOST=smtp.gmail.com\nSMTP_PORT=587\nSMTP_SECURE=false\nSMTP_USER=your-email@gmail.com\nSMTP_PASS=your-16-char-app-password\nSMTP_FROM="VendorPulse <your-email@gmail.com>"`}
            </pre>
            <p>{auth.emailStatus.instructions}</p>
          </div>
        )}
      </div>

      {/* ACCOUNT SECURITY SETTINGS */}
      <div className="bg-[#0D0D0D] border border-[#262626] p-5 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#262626]">
          <div className="flex items-center gap-2.5">
            <Shield className="w-4 h-4 text-[#22C55E]" />
            <div>
              <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">
                Account Security &amp; Session Governance
              </h3>
              <p className="font-mono text-[11px] text-[#A1A1AA] mt-0.5">
                SESSION_REF:{' '}
                <span className="font-bold text-[#F5F5F5]">
                  {secData?.currentSessionRef || auth.sessionRef || 'active'}
                </span>{' '}
                · ACTIVE:{' '}
                <span className="font-bold text-[#22C55E]">{secData?.activeCount ?? 1}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setLogoutAllConfirmOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-xs font-bold text-[#EF4444] bg-[#EF4444]/10 hover:bg-[#EF4444]/20 border border-[#EF4444]/50 cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>LOGOUT ALL SESSIONS</span>
          </button>
        </div>

        {secErr && (
          <div className="p-3 bg-[#EF4444]/10 border border-[#EF4444]/50 font-mono text-xs text-[#EF4444]">
            [ERROR] {secErr}
          </div>
        )}
        {secMsg && (
          <div className="p-3 bg-[#22C55E]/10 border border-[#22C55E]/50 font-mono text-xs text-[#22C55E]">
            [OK] {secMsg}
          </div>
        )}

        <div className="grid lg:grid-cols-2 gap-6">
          {/* Change Password Form */}
          <form onSubmit={handleChangePassword} className="space-y-3.5 p-4 bg-[#050505] border border-[#262626]">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#22C55E]" />
              <h4 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">Change Password</h4>
            </div>
            <div>
              <label className="block font-mono text-[10px] uppercase text-[#A1A1AA] mb-1">Current Password</label>
              <input
                type="password"
                required
                value={pwForm.currentPassword}
                onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] border border-[#262626] bg-[#0D0D0D] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-mono text-[10px] uppercase text-[#A1A1AA] mb-1">New Password</label>
              <input
                type="password"
                required
                value={pwForm.newPassword}
                onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] border border-[#262626] bg-[#0D0D0D] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {pwRules.map((r) => (
                <span
                  key={r.label}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono border ${
                    r.ok
                      ? 'bg-[#22C55E]/10 text-[#22C55E] border-[#22C55E]/50'
                      : 'bg-[#0D0D0D] text-[#A1A1AA] border-[#262626]'
                  }`}
                >
                  {r.ok ? <Check className="w-2.5 h-2.5" /> : <X className="w-2.5 h-2.5" />}
                  {r.label}
                </span>
              ))}
            </div>
            <div>
              <label className="block font-mono text-[10px] uppercase text-[#A1A1AA] mb-1">
                Confirm New Password
              </label>
              <input
                type="password"
                required
                value={pwForm.confirmPassword}
                onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] border border-[#262626] bg-[#0D0D0D] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={pwLoading}
              className="w-full py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
            >
              {pwLoading ? 'UPDATING PASSWORD...' : 'UPDATE PASSWORD & REVOKE PRIOR SESSIONS'}
            </button>
          </form>

          {/* Active & Recent Sessions */}
          <div className="space-y-3">
            <h4 className="font-mono text-xs font-bold uppercase text-[#F5F5F5]">Tracked Server Sessions</h4>
            {!secData || secData.sessions.length === 0 ? (
              <p className="font-mono text-xs text-[#A1A1AA]">No active session records found.</p>
            ) : (
              <div className="border border-[#262626] divide-y divide-[#262626] max-h-72 overflow-y-auto bg-[#050505]">
                {secData.sessions.map((s) => (
                  <div key={s.session_ref} className="p-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[#F5F5F5]">{s.session_ref}</span>
                        {s.is_current && (
                          <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-[#22C55E]/10 text-[#22C55E] border border-[#22C55E]/50">
                            [CURRENT]
                          </span>
                        )}
                        {s.revoked === 1 && <StatusIndicator label="Revoked" />}
                      </div>
                      <p className="text-[11px] font-mono text-[#A1A1AA] truncate mt-0.5">
                        IP: {s.ip_address || '—'} · LAST_SEEN {formatUtcTimestamp(s.last_seen_at)}
                      </p>
                      {s.revoked === 1 && s.revoked_reason && (
                        <p className="text-[10px] font-mono text-[#EF4444]">REASON: {s.revoked_reason}</p>
                      )}
                    </div>
                    {!s.revoked && (
                      <button
                        type="button"
                        onClick={() => handleRevokeSession(s.session_ref)}
                        className="px-2.5 py-1 font-mono text-[11px] font-semibold text-[#EF4444] bg-[#EF4444]/10 border border-[#EF4444]/40 hover:bg-[#EF4444]/20 cursor-pointer shrink-0"
                      >
                        REVOKE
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
          <div className="pt-4 border-t border-[#262626]">
            <h4 className="font-mono text-xs font-bold uppercase text-[#A1A1AA] mb-2.5">
              Recent Security &amp; Account Activity
            </h4>
            <div className="border border-[#262626] divide-y divide-[#262626] bg-[#050505]">
              {secData.recentSecurityEvents.slice(0, 5).map((ev) => (
                <div key={ev.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-bold text-[#22C55E] bg-[#22C55E]/10 border border-[#22C55E]/40 px-1.5 py-0.5">
                      {ev.action_type}
                    </span>
                    <span className="text-[#F5F5F5]">{ev.description}</span>
                  </div>
                  <span className="font-mono text-[11px] text-[#A1A1AA]">
                    {ev.ip_address || '—'} · {formatUtcTimestamp(ev.created_at)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="p-3 bg-[#EF4444]/10 border border-[#EF4444]/50 font-mono text-xs text-[#EF4444]">
          [ERROR] {error}
        </div>
      )}
      {message && (
        <div className="p-3 bg-[#22C55E]/10 border border-[#22C55E]/50 font-mono text-xs text-[#22C55E]">
          [OK] {message}
        </div>
      )}

      {/* Organization Profile Form */}
      <form onSubmit={handleSave} className="bg-[#0D0D0D] border border-[#262626] p-5 space-y-4 text-sm">
        <h3 className="font-mono text-xs font-bold uppercase text-[#F5F5F5] pb-2.5 border-b border-[#262626]">
          {isCompany ? 'Organization Profile' : 'Vendor Business Profile'}
        </h3>
        {isCompany ? (
          <>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                  Company Name
                </label>
                <input
                  type="text"
                  required
                  value={companyForm.company_name}
                  onChange={(e) => setCompanyForm({ ...companyForm, company_name: e.target.value })}
                  className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                  Account Owner Name
                </label>
                <input
                  type="text"
                  required
                  value={companyForm.full_name}
                  onChange={(e) => setCompanyForm({ ...companyForm, full_name: e.target.value })}
                  className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                  Industry
                </label>
                <input
                  type="text"
                  value={companyForm.industry}
                  onChange={(e) => setCompanyForm({ ...companyForm, industry: e.target.value })}
                  className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                  Website
                </label>
                <input
                  type="text"
                  value={companyForm.website}
                  onChange={(e) => setCompanyForm({ ...companyForm, website: e.target.value })}
                  className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                />
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                  Phone
                </label>
                <input
                  type="text"
                  value={companyForm.phone}
                  onChange={(e) => setCompanyForm({ ...companyForm, phone: e.target.value })}
                  className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                  Address
                </label>
                <input
                  type="text"
                  value={companyForm.address}
                  onChange={(e) => setCompanyForm({ ...companyForm, address: e.target.value })}
                  className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Company Description
              </label>
              <textarea
                rows={3}
                value={companyForm.description}
                onChange={(e) => setCompanyForm({ ...companyForm, description: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
          </>
        ) : (
          <>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                  Vendor Business Name
                </label>
                <input
                  type="text"
                  required
                  value={vendorForm.vendor_name}
                  onChange={(e) => setVendorForm({ ...vendorForm, vendor_name: e.target.value })}
                  className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                  Business Category
                </label>
                <select
                  value={vendorForm.business_category}
                  onChange={(e) => setVendorForm({ ...vendorForm, business_category: e.target.value })}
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
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                  Contact Name
                </label>
                <input
                  type="text"
                  required
                  value={vendorForm.contact_name}
                  onChange={(e) => setVendorForm({ ...vendorForm, contact_name: e.target.value })}
                  className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                  Location
                </label>
                <input
                  type="text"
                  value={vendorForm.location}
                  onChange={(e) => setVendorForm({ ...vendorForm, location: e.target.value })}
                  className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                  Years Experience
                </label>
                <input
                  type="number"
                  min={0}
                  value={vendorForm.years_experience}
                  onChange={(e) => setVendorForm({ ...vendorForm, years_experience: Number(e.target.value) })}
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
                value={vendorForm.services_offered}
                onChange={(e) => setVendorForm({ ...vendorForm, services_offered: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase text-[#A1A1AA] mb-1">
                Business Description
              </label>
              <textarea
                rows={3}
                value={vendorForm.description}
                onChange={(e) => setVendorForm({ ...vendorForm, description: e.target.value })}
                className="w-full px-3 py-2 text-xs text-[#F5F5F5] bg-[#050505] border border-[#262626] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
          </>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] cursor-pointer"
          >
            {saving ? 'SAVING...' : 'SAVE PROFILE CHANGES'}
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
          <p className="text-xs text-[#A1A1AA] leading-relaxed">
            You will be redirected to the sign-in screen and required to authenticate again. An append-only audit event
            will record this global session termination.
          </p>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setLogoutAllConfirmOpen(false)}
              className="px-4 py-2 font-mono text-xs font-semibold text-[#A1A1AA] bg-[#050505] border border-[#262626] cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="button"
              onClick={handleLogoutAllSessions}
              className="px-4 py-2 font-mono text-xs font-bold text-white bg-[#EF4444] hover:bg-[#DC2626] cursor-pointer"
            >
              CONFIRM LOGOUT ALL SESSIONS
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
