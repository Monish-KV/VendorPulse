import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Briefcase,
  Building2,
  ClipboardCheck,
  CreditCard,
  FileCheck2,
  FileText,
  FolderKanban,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import { apiRequest, setAuthToken, setUnauthorizedHandler } from './api.ts';
import AuthPortal from './components/AuthPortal.tsx';
import CompanyDashboard from './components/CompanyDashboard.tsx';
import LandingPage from './components/LandingPage.tsx';
import VendorDashboard from './components/VendorDashboard.tsx';
import AuditLogsModule from './components/modules/AuditLogsModule.tsx';
import ContractsPaymentsModule from './components/modules/ContractsPaymentsModule.tsx';
import CorrectiveActionsModule from './components/modules/CorrectiveActionsModule.tsx';
import { NotificationsModule, ProfileSettingsModule } from './components/modules/NotificationsSettingsModule.tsx';
import OpportunitiesModule from './components/modules/OpportunitiesModule.tsx';
import ProjectsModule from './components/modules/ProjectsModule.tsx';
import ReviewsModule from './components/modules/ReviewsModule.tsx';
import {
  ComplianceModule,
  IncidentsModule,
  RiskAssessmentModule,
} from './components/modules/RiskComplianceIncidentsModule.tsx';
import VendorsModule from './components/modules/VendorsModule.tsx';
import type { AuthContextData, NotificationRecord, UserRole, WorkspaceTab } from './types.ts';

interface NavItem {
  id: WorkspaceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const COMPANY_NAV: NavItem[] = [
  { id: 'overview', label: 'Control Center', icon: LayoutDashboard },
  { id: 'vendors', label: 'Vendors', icon: Building2 },
  { id: 'opportunities', label: 'Opportunities & Bids', icon: Briefcase },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'contracts', label: 'Contracts', icon: FileText },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'risk', label: 'Risk Intelligence', icon: ShieldAlert },
  { id: 'corrective', label: 'Corrective Actions', icon: ClipboardCheck },
  { id: 'compliance', label: 'Vendor Compliance', icon: FileCheck2 },
  { id: 'incidents', label: 'Incidents', icon: AlertTriangle },
  { id: 'reviews', label: 'Two-Way Reviews', icon: Star },
  { id: 'audit_logs', label: 'Security & Audit Logs', icon: Lock },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Security & Settings', icon: Settings },
];

const VENDOR_NAV: NavItem[] = [
  { id: 'overview', label: 'Vendor Control Center', icon: LayoutDashboard },
  { id: 'opportunities', label: 'Work Opportunities', icon: Briefcase },
  { id: 'projects', label: 'Assigned Projects', icon: FolderKanban },
  { id: 'contracts', label: 'Contracts', icon: FileText },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'risk', label: 'Risk Standing & Timeline', icon: ShieldAlert },
  { id: 'corrective', label: 'Corrective Actions', icon: ClipboardCheck },
  { id: 'compliance', label: 'Compliance Vault', icon: FileCheck2 },
  { id: 'reviews', label: 'Two-Way Reviews', icon: Star },
  { id: 'incidents', label: 'Incidents', icon: AlertTriangle },
  { id: 'vendors', label: 'Vendor Directory', icon: Building2 },
  { id: 'audit_logs', label: 'Security & Audit Logs', icon: Lock },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Security & Settings', icon: Settings },
];

export default function App() {
  const [auth, setAuth] = useState<AuthContextData | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [viewMode, setViewMode] = useState<'landing' | 'auth'>('landing');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [presetRole, setPresetRole] = useState<UserRole>('company');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  function forceReturnToSignIn() {
    setAuthToken(null);
    setAuth(null);
    setAuthMode('login');
    setViewMode('auth');
    setActiveTab('overview');
  }

  async function refreshNotificationsCount() {
    try {
      const rows = await apiRequest<NotificationRecord[]>('/api/notifications');
      setUnreadCount(rows.filter((n) => !n.is_read).length);
    } catch {
      // Ignore when unauthenticated
    }
  }

  useEffect(() => {
    setUnauthorizedHandler(() => {
      forceReturnToSignIn();
    });
    apiRequest<AuthContextData>('/api/auth/me')
      .then((ctx) => {
        if (ctx.token) setAuthToken(ctx.token);
        setAuth(ctx);
        refreshNotificationsCount();
      })
      .catch(() => {
        setAuth(null);
      })
      .finally(() => setCheckingSession(false));
    return () => setUnauthorizedHandler(null);
  }, []);

  async function handleQuickDemoLogin(email: string, password: string) {
    try {
      const data = await apiRequest<AuthContextData>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (data.token) setAuthToken(data.token);
      setAuth(data);
      setActiveTab('overview');
      refreshNotificationsCount();
    } catch {
      setAuthMode('login');
      setViewMode('auth');
    }
  }

  async function handleLogout() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore error
    }
    setAuthToken(null);
    setAuth(null);
    setViewMode('landing');
    setActiveTab('overview');
  }

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="text-sm font-medium text-[#64748B]">Loading VendorPulse Control Center...</div>
      </div>
    );
  }

  if (!auth) {
    if (viewMode === 'auth') {
      return (
        <AuthPortal
          initialMode={authMode}
          presetRole={presetRole}
          onBackToLanding={() => setViewMode('landing')}
          onAuthenticated={(ctx) => {
            setAuth(ctx);
            setActiveTab('overview');
            refreshNotificationsCount();
          }}
        />
      );
    }

    return (
      <LandingPage
        onOpenAuth={(mode, role) => {
          setAuthMode(mode);
          if (role) setPresetRole(role);
          setViewMode('auth');
        }}
        onQuickDemoLogin={handleQuickDemoLogin}
      />
    );
  }

  const navItems = auth.user.role === 'company' ? COMPANY_NAV : VENDOR_NAV;
  const activeNav = navItems.find((n) => n.id === activeTab) || navItems[0];
  const orgName =
    auth.user.role === 'company'
      ? auth.companyProfile?.company_name || auth.user.full_name
      : auth.vendorProfile?.vendor_name || auth.user.full_name;

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Persistent Collapsible Desktop Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col bg-[#0F172A] text-slate-200 border-r border-slate-800 shrink-0 transition-all duration-200 ${
          sidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-64'
        }`}
      >
        <div className="px-4 py-4 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-7 h-7 rounded bg-[#1D4ED8] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </span>
            {!sidebarCollapsed && (
              <span className="text-base font-bold tracking-tight text-white truncate">VendorPulse</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded cursor-pointer shrink-0"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        {!sidebarCollapsed && (
          <div className="px-4 py-3 border-b border-slate-800/80 text-xs">
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              {auth.user.role === 'company' ? 'Company Control Center' : 'Vendor Portal'}
              {auth.user.is_demo === 1 ? ' · DEMO' : ''}
            </p>
            <p className="font-semibold text-white truncate mt-0.5">{orgName}</p>
          </div>
        )}

        <nav className="flex-1 px-2.5 py-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={sidebarCollapsed ? item.label : undefined}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3'
                } gap-2.5 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1D4ED8] text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!sidebarCollapsed && item.id === 'notifications' && unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-[#D97706] text-white rounded">
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-2.5 border-t border-slate-800">
          <button
            type="button"
            title={sidebarCollapsed ? 'Sign Out' : undefined}
            onClick={handleLogout}
            className={`w-full flex items-center ${
              sidebarCollapsed ? 'justify-center px-2' : 'gap-2.5 px-3'
            } py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white rounded-md transition-colors cursor-pointer`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-[#0F172A] text-slate-200 flex flex-col h-full">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <span className="text-base font-bold text-white">VendorPulse</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-md ${
                      active ? 'bg-[#1D4ED8] text-white' : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-800">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 rounded-md"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
          <div className="flex-1 bg-slate-950/50" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-[#E2E8F0] px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-[#64748B] hover:bg-slate-100 rounded-md"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-[#64748B] truncate">
              <span className="font-mono text-xs uppercase tracking-wide">
                {auth.user.role === 'company' ? 'Company' : 'Vendor'}
              </span>
              <span className="mx-2">/</span>
              <span className="font-semibold text-[#0F172A]">{activeNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {!auth.emailStatus.configured && (
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="hidden sm:inline-block text-xs font-medium text-[#D97706] bg-amber-50 border border-amber-200 px-2.5 py-1 rounded hover:bg-amber-100 cursor-pointer whitespace-nowrap"
              >
                SMTP Not Configured
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              className="relative p-2 text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 rounded-md cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 bg-[#DC2626] text-white text-[10px] font-mono font-bold rounded-full flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="text-right cursor-pointer hidden sm:block"
            >
              <p className="text-xs font-semibold text-[#0F172A]">{auth.user.full_name}</p>
              <p className="text-[11px] font-mono text-[#64748B]">{auth.user.email}</p>
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          {activeTab === 'overview' &&
            (auth.user.role === 'company' ? (
              <CompanyDashboard onNavigate={setActiveTab} />
            ) : (
              <VendorDashboard onNavigate={setActiveTab} />
            ))}
          {activeTab === 'vendors' && <VendorsModule role={auth.user.role} />}
          {activeTab === 'opportunities' && (
            <OpportunitiesModule
              role={auth.user.role}
              onProjectCreated={() => refreshNotificationsCount()}
            />
          )}
          {activeTab === 'projects' && <ProjectsModule role={auth.user.role} />}
          {activeTab === 'contracts' && (
            <ContractsPaymentsModule role={auth.user.role} initialView="contracts" />
          )}
          {activeTab === 'payments' && (
            <ContractsPaymentsModule role={auth.user.role} initialView="payments" />
          )}
          {activeTab === 'reviews' && <ReviewsModule role={auth.user.role} />}
          {activeTab === 'risk' && <RiskAssessmentModule role={auth.user.role} />}
          {activeTab === 'corrective' && <CorrectiveActionsModule role={auth.user.role} />}
          {activeTab === 'compliance' && <ComplianceModule role={auth.user.role} />}
          {activeTab === 'incidents' && <IncidentsModule role={auth.user.role} />}
          {activeTab === 'audit_logs' && <AuditLogsModule role={auth.user.role} />}
          {activeTab === 'notifications' && (
            <NotificationsModule
              onNavigate={setActiveTab}
              onNotificationsChanged={refreshNotificationsCount}
            />
          )}
          {activeTab === 'settings' && (
            <ProfileSettingsModule
              auth={auth}
              onUpdated={(updated) => setAuth((prev) => (prev ? { ...prev, ...updated } : updated))}
              onForceSignedOut={forceReturnToSignIn}
            />
          )}
        </main>
      </div>
    </div>
  );
}
