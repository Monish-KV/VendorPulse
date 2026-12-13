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
  Scale,
  ScanSearch,
  Settings,
  ShieldAlert,
  Star,
  Terminal,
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
import VendorComparisonModule from './components/modules/VendorComparisonModule.tsx';
import VendorIntelligenceModule from './components/modules/VendorIntelligenceModule.tsx';
import VendorsModule from './components/modules/VendorsModule.tsx';
import type { AuthContextData, NotificationRecord, UserRole, WorkspaceTab } from './types.ts';

interface NavItem {
  id: WorkspaceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const COMPANY_NAV: NavItem[] = [
  { id: 'overview', label: 'Control Center', icon: LayoutDashboard },
  { id: 'vendors', label: 'Vendor Directory', icon: Building2 },
  { id: 'intelligence', label: 'Vendor Intelligence', icon: ScanSearch },
  { id: 'compare', label: 'Compare Vendors', icon: Scale },
  { id: 'opportunities', label: 'Opportunities & Bids', icon: Briefcase },
  { id: 'projects', label: 'Projects & Milestones', icon: FolderKanban },
  { id: 'contracts', label: 'Contracts', icon: FileText },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'risk', label: 'Risk Engine & Sim', icon: ShieldAlert },
  { id: 'corrective', label: 'Corrective Actions', icon: ClipboardCheck },
  { id: 'compliance', label: 'Compliance Vault', icon: FileCheck2 },
  { id: 'incidents', label: 'Incidents', icon: AlertTriangle },
  { id: 'reviews', label: 'Two-Way Reviews', icon: Star },
  { id: 'audit_logs', label: 'Audit Ledger', icon: Lock },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Security & Settings', icon: Settings },
];

const VENDOR_NAV: NavItem[] = [
  { id: 'overview', label: 'Control Center', icon: LayoutDashboard },
  { id: 'intelligence', label: 'My Intelligence Profile', icon: ScanSearch },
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
  { id: 'audit_logs', label: 'Audit Ledger', icon: Lock },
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
  const [selectedVendorId, setSelectedVendorId] = useState<number | null>(null);
  const [compareVendorIds, setCompareVendorIds] = useState<number[]>([]);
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

  function openVendorIntelligence(vendorId: number) {
    setSelectedVendorId(vendorId);
    setActiveTab('intelligence');
  }

  function addVendorToCompare(vendorId: number) {
    setCompareVendorIds((prev) => {
      if (prev.includes(vendorId)) return prev;
      return [...prev, vendorId].slice(-5);
    });
    setActiveTab('compare');
  }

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
      <div className="min-h-screen bg-[#050505] flex items-center justify-center">
        <div className="font-mono text-xs text-[#22C55E]">[BOOT] LOADING VENDORPULSE COMMAND CENTER...</div>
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
    <div className="min-h-screen bg-[#050505] text-[#F5F5F5] flex">
      {/* Persistent Collapsible Left Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col bg-[#0D0D0D] text-[#A1A1AA] border-r border-[#262626] shrink-0 transition-all duration-150 ${
          sidebarCollapsed ? 'lg:w-[68px]' : 'lg:w-64'
        }`}
      >
        <div className="px-4 py-3.5 border-b border-[#262626] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-7 h-7 bg-[#22C55E] text-black flex items-center justify-center shrink-0">
              <Terminal className="w-4 h-4" />
            </span>
            {!sidebarCollapsed && (
              <span className="font-mono text-sm font-bold tracking-wider text-[#F5F5F5] truncate">
                VENDORPULSE
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="p-1.5 text-[#A1A1AA] hover:text-[#F5F5F5] hover:bg-[#171717] border border-transparent hover:border-[#262626] cursor-pointer shrink-0"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        {!sidebarCollapsed && (
          <div className="px-4 py-3 border-b border-[#262626] bg-[#050505]">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[#22C55E]">
              {auth.user.role === 'company' ? '> COMPANY // PORTAL' : '> VENDOR // PORTAL'}
              {auth.user.is_demo === 1 ? ' [DEMO]' : ''}
            </p>
            <p className="font-mono text-xs font-semibold text-[#F5F5F5] truncate mt-0.5">{orgName}</p>
          </div>
        )}

        <nav className="flex-1 px-2 py-3 space-y-0.5 overflow-y-auto">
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
                } gap-2.5 py-2 font-mono text-xs border-l-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#171717] text-[#22C55E] border-[#22C55E] font-bold'
                    : 'text-[#A1A1AA] border-transparent hover:bg-[#171717] hover:text-[#F5F5F5]'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!sidebarCollapsed && item.id === 'notifications' && unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 font-mono text-[10px] font-bold bg-[#F59E0B] text-black">
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-2 border-t border-[#262626]">
          <button
            type="button"
            title={sidebarCollapsed ? 'Sign Out' : undefined}
            onClick={handleLogout}
            className={`w-full flex items-center ${
              sidebarCollapsed ? 'justify-center px-2' : 'gap-2.5 px-3'
            } py-2 font-mono text-xs text-[#A1A1AA] hover:bg-[#171717] hover:text-[#EF4444] transition-colors cursor-pointer`}
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            {!sidebarCollapsed && <span>SIGN OUT</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-[#0D0D0D] border-r border-[#262626] text-[#A1A1AA] flex flex-col h-full">
            <div className="px-4 py-3.5 border-b border-[#262626] flex items-center justify-between">
              <span className="font-mono text-sm font-bold text-[#F5F5F5]">VENDORPULSE</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-[#A1A1AA] hover:text-[#F5F5F5]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-2 py-3 space-y-0.5 overflow-y-auto">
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
                    className={`w-full flex items-center gap-2.5 px-3 py-2 font-mono text-xs border-l-2 ${
                      active
                        ? 'bg-[#171717] text-[#22C55E] border-[#22C55E] font-bold'
                        : 'text-[#A1A1AA] border-transparent hover:bg-[#171717]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-2 border-t border-[#262626]">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-2.5 px-3 py-2 font-mono text-xs text-[#A1A1AA] hover:text-[#EF4444]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>SIGN OUT</span>
              </button>
            </div>
          </div>
          <div className="flex-1 bg-black/75" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-[#0D0D0D] border-b border-[#262626] px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-[#A1A1AA] hover:text-[#F5F5F5] border border-[#262626]"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="font-mono text-xs truncate">
              <span className="text-[#22C55E] font-bold uppercase">
                &gt; {auth.user.role === 'company' ? 'COMPANY' : 'VENDOR'} //
              </span>{' '}
              <span className="font-bold text-[#F5F5F5] uppercase">{activeNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`hidden sm:inline-block font-mono text-[11px] px-2 py-1 border cursor-pointer whitespace-nowrap ${
                auth.emailStatus.configured
                  ? 'border-[#22C55E]/50 text-[#22C55E] bg-[#22C55E]/10'
                  : 'border-[#F59E0B]/50 text-[#F59E0B] bg-[#F59E0B]/10'
              }`}
            >
              {auth.emailStatus.configured ? '[SMTP_ONLINE]' : '[SMTP_OFFLINE]'}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              className="relative p-2 text-[#A1A1AA] hover:text-[#F5F5F5] bg-[#050505] border border-[#262626] hover:border-[#22C55E] cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 bg-[#EF4444] text-white font-mono text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="text-right cursor-pointer hidden sm:block pl-2 border-l border-[#262626]"
            >
              <p className="font-mono text-xs font-bold text-[#F5F5F5]">{auth.user.full_name}</p>
              <p className="font-mono text-[10px] text-[#A1A1AA]">{auth.user.email}</p>
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          {activeTab === 'overview' &&
            (auth.user.role === 'company' ? (
              <CompanyDashboard
                onNavigate={setActiveTab}
                onInspectVendor={openVendorIntelligence}
              />
            ) : (
              <VendorDashboard onNavigate={setActiveTab} />
            ))}
          {activeTab === 'vendors' && (
            <VendorsModule
              role={auth.user.role}
              onOpenIntelligence={openVendorIntelligence}
              onAddToCompare={addVendorToCompare}
            />
          )}
          {activeTab === 'intelligence' && (
            <VendorIntelligenceModule
              role={auth.user.role}
              selectedVendorId={selectedVendorId}
              myVendorId={auth.vendorProfile?.id ?? null}
              onSelectVendor={setSelectedVendorId}
              onAddToCompare={auth.user.role === 'company' ? addVendorToCompare : undefined}
            />
          )}
          {activeTab === 'compare' && auth.user.role === 'company' && (
            <VendorComparisonModule
              initialVendorIds={compareVendorIds}
              onOpenIntelligence={openVendorIntelligence}
            />
          )}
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
