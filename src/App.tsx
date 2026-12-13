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
  LogOut,
  Menu,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import { apiRequest, setAuthToken } from './api.ts';
import AuthPortal from './components/AuthPortal.tsx';
import CompanyDashboard from './components/CompanyDashboard.tsx';
import LandingPage from './components/LandingPage.tsx';
import VendorDashboard from './components/VendorDashboard.tsx';
import ContractsPaymentsModule from './components/modules/ContractsPaymentsModule.tsx';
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
  { id: 'overview', label: 'Dashboard & Analytics', icon: LayoutDashboard },
  { id: 'vendors', label: 'Vendors', icon: Building2 },
  { id: 'opportunities', label: 'Opportunities & Bids', icon: Briefcase },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'contracts', label: 'Contracts', icon: FileText },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'reviews', label: 'Two-Way Reviews', icon: Star },
  { id: 'risk', label: 'Risk Assessment', icon: ShieldAlert },
  { id: 'compliance', label: 'Vendor Compliance', icon: FileCheck2 },
  { id: 'incidents', label: 'Incidents', icon: AlertTriangle },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Profile & Email Setup', icon: Settings },
];

const VENDOR_NAV: NavItem[] = [
  { id: 'overview', label: 'Vendor Dashboard', icon: LayoutDashboard },
  { id: 'opportunities', label: 'Work Opportunities', icon: Briefcase },
  { id: 'projects', label: 'Assigned Projects', icon: FolderKanban },
  { id: 'contracts', label: 'Contracts', icon: FileText },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'compliance', label: 'Compliance Vault', icon: ClipboardCheck },
  { id: 'risk', label: 'My Risk Standing', icon: ShieldAlert },
  { id: 'reviews', label: 'Two-Way Reviews', icon: Star },
  { id: 'incidents', label: 'Incidents', icon: AlertTriangle },
  { id: 'vendors', label: 'Vendor Directory', icon: Building2 },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Profile & Email Setup', icon: Settings },
];

export default function App() {
  const [auth, setAuth] = useState<AuthContextData | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [viewMode, setViewMode] = useState<'landing' | 'auth'>('landing');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [presetRole, setPresetRole] = useState<UserRole>('company');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  async function refreshNotificationsCount() {
    try {
      const rows = await apiRequest<NotificationRecord[]>('/api/notifications');
      setUnreadCount(rows.filter((n) => !n.is_read).length);
    } catch {
      // Ignore when unauthenticated
    }
  }

  useEffect(() => {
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
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600">Loading VendorPulse workspace...</div>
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
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-slate-900 text-slate-200 border-r border-slate-800 shrink-0">
        <div className="px-5 py-5 border-b border-slate-800 flex items-center gap-2.5">
          <span className="w-7 h-7 rounded-md bg-teal-600 text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </span>
          <span className="text-lg font-bold tracking-tight text-white">VendorPulse</span>
        </div>

        <div className="px-4 py-3 border-b border-slate-800/80 text-xs">
          <p className="text-slate-400">
            {auth.user.role === 'company' ? 'Company Workspace' : 'Vendor Portal'}
            {auth.user.is_demo === 1 ? ' · Demo' : ''}
          </p>
          <p className="font-semibold text-white truncate mt-0.5">{orgName}</p>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'notifications' && unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-amber-500 text-slate-950 rounded">
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800">
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-slate-900 text-slate-200 flex flex-col h-full">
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
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg ${
                      active ? 'bg-teal-600 text-white' : 'text-slate-300 hover:bg-slate-800'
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
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 rounded-lg"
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
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 truncate">
              <span>{auth.user.role === 'company' ? 'Company' : 'Vendor'}</span>
              <span className="mx-2">/</span>
              <span className="font-semibold text-slate-900">{activeNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {!auth.emailStatus.configured && (
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="hidden sm:inline-block text-xs text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md hover:bg-amber-100 cursor-pointer whitespace-nowrap"
              >
                SMTP Not Configured
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 bg-red-600 text-white text-[10px] font-mono font-bold rounded-full flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="text-right cursor-pointer hidden sm:block"
            >
              <p className="text-xs font-semibold text-slate-900">{auth.user.full_name}</p>
              <p className="text-[11px] text-slate-500">{auth.user.email}</p>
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
          {activeTab === 'compliance' && <ComplianceModule role={auth.user.role} />}
          {activeTab === 'incidents' && <IncidentsModule role={auth.user.role} />}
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
            />
          )}
        </main>
      </div>
    </div>
  );
}
