import React from 'react';
import { ArrowRight, Lock, ShieldCheck, Terminal } from 'lucide-react';

interface LandingPageProps {
  onOpenAuth: (mode: 'login' | 'register', presetRole?: 'company' | 'vendor') => void;
  onQuickDemoLogin: (email: string, password: string) => void;
}

export default function LandingPage({ onOpenAuth, onQuickDemoLogin }: LandingPageProps) {
  return (
    <div className="min-h-screen bg-[#050505] text-[#F5F5F5]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#050505] border-b border-[#262626]">
        <div className="max-w-7xl mx-auto px-6 py-3.5 flex items-center justify-between gap-6">
          <a href="#top" className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <span className="w-7 h-7 bg-[#22C55E] text-black flex items-center justify-center">
              <Terminal className="w-4 h-4" />
            </span>
            <span className="font-mono text-sm font-bold tracking-wider uppercase text-[#F5F5F5]">
              VENDORPULSE // SYS
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-6 font-mono text-xs uppercase tracking-wide text-[#A1A1AA]">
            <a href="#architecture" className="hover:text-[#22C55E] transition-colors">
              [01] ARCHITECTURE
            </a>
            <a href="#capabilities" className="hover:text-[#22C55E] transition-colors">
              [02] MODULES
            </a>
            <a href="#workflow" className="hover:text-[#22C55E] transition-colors">
              [03] PIPELINE
            </a>
            <a href="#portals" className="hover:text-[#22C55E] transition-colors">
              [04] PORTALS
            </a>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="hover:text-[#F5F5F5] transition-colors cursor-pointer"
            >
              SIGN_IN
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="hidden sm:inline-flex px-3.5 py-2 font-mono text-xs font-semibold text-[#F5F5F5] bg-[#0D0D0D] hover:bg-[#171717] border border-[#262626] cursor-pointer"
            >
              SIGN IN
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="px-4 py-2 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] transition-colors whitespace-nowrap cursor-pointer"
            >
              OPEN CONTROL CENTER
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section id="top" className="border-b border-[#262626] bg-[#050505]">
        <div className="max-w-7xl mx-auto px-6 py-16 lg:py-20 grid lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="font-mono text-xs font-semibold uppercase tracking-widest text-[#22C55E] mb-3">
              &gt; VENDORPULSE // VENDOR INTELLIGENCE CONTROL CENTER
            </p>
            <h1 className="font-mono text-3xl lg:text-5xl font-bold tracking-tight text-[#F5F5F5] leading-[1.12]">
              Deterministic vendor risk scoring, side-by-side comparison, and audit-grade governance.
            </h1>
            <p className="mt-5 text-base text-[#A1A1AA] leading-relaxed max-w-2xl">
              Unify procurement governance and supplier delivery inside one command interface: track project
              milestones, verify compliance certificates, compare vendors side by side with explicit data
              completeness confidence, run non-destructive What-If simulations, and export signed-off reports.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenAuth('register', 'company')}
                className="inline-flex items-center gap-2 px-5 py-2.5 font-mono text-xs font-bold text-black bg-[#22C55E] hover:bg-[#16A34A] transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>REGISTER COMPANY OR VENDOR</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="px-5 py-2.5 font-mono text-xs font-semibold text-[#F5F5F5] bg-[#0D0D0D] hover:bg-[#171717] border border-[#262626] transition-colors whitespace-nowrap cursor-pointer"
              >
                AUTHENTICATE SESSION
              </button>
            </div>

            <div className="mt-8 pt-5 border-t border-[#262626] flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[11px] text-[#A1A1AA]">
              <span className="text-[#22C55E]">[APPEND_ONLY_AUDIT_LEDGER]</span>
              <span>[DATA_QUALITY_CONFIDENCE]</span>
              <span>[PDF_AND_CSV_EXPORTS]</span>
              <span>[REVOCABLE_SESSIONS]</span>
            </div>
          </div>

          {/* Terminal Command Overview Panel */}
          <div className="lg:col-span-5 bg-[#0D0D0D] border border-[#262626] p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between border-b border-[#262626] pb-3 mb-4">
                <span className="font-mono text-xs font-bold text-[#F5F5F5]">[00] SYSTEM_SPECIFICATION</span>
                <span className="font-mono text-[11px] text-[#22C55E]">[OPERATIONAL]</span>
              </div>

              <div className="space-y-3 font-mono text-xs">
                <div className="p-3 bg-[#050505] border border-[#262626] flex items-center justify-between">
                  <div>
                    <p className="text-[#A1A1AA] text-[11px]">RISK ENGINE</p>
                    <p className="text-[#F5F5F5] font-semibold mt-0.5">0–100 Deterministic Model + Confidence</p>
                  </div>
                  <span className="text-[#22C55E] font-bold">[ACTIVE]</span>
                </div>
                <div className="p-3 bg-[#050505] border border-[#262626] flex items-center justify-between">
                  <div>
                    <p className="text-[#A1A1AA] text-[11px]">DATA QUALITY GUARD</p>
                    <p className="text-[#F5F5F5] font-semibold mt-0.5">Separates Sparse Data from Proven Low Risk</p>
                  </div>
                  <span className="text-[#F59E0B] font-bold">[VERIFIED]</span>
                </div>
                <div className="p-3 bg-[#050505] border border-[#262626] flex items-center justify-between">
                  <div>
                    <p className="text-[#A1A1AA] text-[11px]">REPORT EXPORTS</p>
                    <p className="text-[#F5F5F5] font-semibold mt-0.5">Backend PDFKit Dossiers &amp; Safe CSV</p>
                  </div>
                  <span className="text-[#22C55E] font-bold">[READY]</span>
                </div>
                <div className="p-3 bg-[#050505] border border-[#262626] flex items-center justify-between">
                  <div>
                    <p className="text-[#A1A1AA] text-[11px]">AUDIT TRIGGERS</p>
                    <p className="text-[#F5F5F5] font-semibold mt-0.5">SQLite Triggers Block UPDATE / DELETE</p>
                  </div>
                  <span className="text-[#22C55E] font-bold">[ENFORCED]</span>
                </div>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-[#262626] font-mono text-[11px] text-[#A1A1AA] flex items-center justify-between">
              <span>ROLE_ISOLATION: COMPANY // VENDOR</span>
              <span>PORT: 3000</span>
            </div>
          </div>
        </div>

        {/* Instant Demonstration Access Strip */}
        <div className="bg-[#0D0D0D] border-t border-[#262626]">
          <div className="max-w-7xl mx-auto px-6 py-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <p className="font-mono text-xs font-bold text-[#F5F5F5] flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#22C55E]" />
                <span>&gt; INSTANT_DEMO_ACCESS // PRE-POPULATED SQLITE WORKSPACES</span>
              </p>
              <p className="text-xs text-[#A1A1AA] mt-1">
                Launch authenticated Company or Vendor sessions with multi-vendor comparison profiles, historical risk timelines, compliance verifications, and audit logs.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onQuickDemoLogin('demo.company@vendorpulse.local', 'DemoCompany@2026')}
                className="px-4 py-2 font-mono text-xs font-bold bg-[#22C55E] hover:bg-[#16A34A] text-black transition-colors whitespace-nowrap cursor-pointer"
              >
                LAUNCH DEMO COMPANY
              </button>
              <button
                type="button"
                onClick={() => onQuickDemoLogin('demo.vendor@vendorpulse.local', 'DemoVendor@2026')}
                className="px-4 py-2 font-mono text-xs font-semibold bg-[#050505] hover:bg-[#171717] border border-[#262626] text-[#F5F5F5] transition-colors whitespace-nowrap cursor-pointer"
              >
                LAUNCH DEMO VENDOR
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Architecture Contrast */}
      <section id="architecture" className="max-w-7xl mx-auto px-6 py-14">
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-[#0D0D0D] border border-[#262626] p-7">
            <p className="font-mono text-xs font-semibold text-[#EF4444] mb-2">[PROBLEM // BLIND_SPOTS]</p>
            <h2 className="font-mono text-xl font-bold text-[#F5F5F5]">
              Unstructured vendor tracking hides deteriorating delivery and missing evidence.
            </h2>
            <p className="mt-3 text-sm text-[#A1A1AA] leading-relaxed">
              Disconnected spreadsheets cannot distinguish between a battle-tested, compliant vendor with
              zero risk and a newly onboarded vendor lacking compliance documents or project history.
              Expired certifications and overdue milestones often surface only after contract breaches.
            </p>
          </div>

          <div className="bg-[#0D0D0D] border border-[#262626] p-7">
            <p className="font-mono text-xs font-semibold text-[#22C55E] mb-2">[SOLUTION // COMMAND_CENTER]</p>
            <h2 className="font-mono text-xl font-bold text-[#F5F5F5]">
              Deterministic risk scoring paired with data completeness and company isolation.
            </h2>
            <p className="mt-3 text-sm text-[#A1A1AA] leading-relaxed">
              Every project delay, milestone evidence submission, compliance review, incident root cause, and
              contract renewal updates a shared SQLite ledger—recomputing vendor risk with High/Medium/Low
              assessment confidence and recording append-only audit logs.
            </p>
          </div>
        </div>
      </section>

      {/* Core Capabilities */}
      <section id="capabilities" className="border-y border-[#262626] bg-[#0D0D0D] py-14">
        <div className="max-w-7xl mx-auto px-6">
          <div className="mb-8">
            <p className="font-mono text-xs font-semibold text-[#22C55E]">&gt; CORE_CAPABILITIES</p>
            <h2 className="mt-1 font-mono text-2xl font-bold text-[#F5F5F5]">
              Control Center Modules
            </h2>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              {
                num: '[01]',
                title: 'Unified Vendor Intelligence Profile',
                desc: 'Inspect business details, risk confidence, positive/negative drivers, missing evidence warnings, compliance docs, projects, incidents, contracts, and reviews in one tabbed view.',
              },
              {
                num: '[02]',
                title: 'Multi-Vendor Comparison Workspace',
                desc: 'Compare 2–5 accessible suppliers side by side across risk trajectory, compliance verification, project completion rate, incidents, corrective actions, and contract exposure.',
              },
              {
                num: '[03]',
                title: 'Risk Engine, Timeline & What-If Simulator',
                desc: 'Explainable 0–100 scoring with Data Completeness %, historical score snapshots, and non-destructive simulation of hypothetical delays or incidents.',
              },
              {
                num: '[04]',
                title: 'Exportable Risk Dossiers (PDF & CSV)',
                desc: 'Generate clean backend PDF risk reports and formula-sanitized CSV exports per vendor or audit ledger query, with every export logged.',
              },
              {
                num: '[05]',
                title: 'Compliance Review & Remediation Plans',
                desc: 'Verify or reject uploaded certificates with notes, track milestone completion evidence and delay reasons, and manage corrective action sign-offs.',
              },
              {
                num: '[06]',
                title: 'Hardened Auth & Append-Only Audit Ledger',
                desc: 'OTP email verification via real SMTP, 5-attempt lockout rate limiting, revocable server sessions, and trigger-protected append-only audit logs.',
              },
            ].map((item) => (
              <div key={item.num} className="bg-[#050505] border border-[#262626] p-6">
                <p className="font-mono text-xs font-bold text-[#22C55E]">{item.num}</p>
                <h3 className="mt-2 font-mono text-sm font-bold text-[#F5F5F5]">{item.title}</h3>
                <p className="mt-2 text-xs text-[#A1A1AA] leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Governance Loop */}
      <section id="workflow" className="max-w-7xl mx-auto px-6 py-14">
        <div className="mb-8">
          <p className="font-mono text-xs font-semibold text-[#22C55E]">&gt; EXECUTION_PIPELINE</p>
          <h2 className="mt-1 font-mono text-2xl font-bold text-[#F5F5F5]">Four-Stage Operational Governance</h2>
        </div>

        <div className="grid md:grid-cols-4 gap-5">
          {[
            {
              step: '01 // ONBOARD',
              title: 'Verify & Register',
              body: 'Authenticate companies and vendors via strong password rules, 6-digit email OTP verification, and tracked sessions.',
            },
            {
              step: '02 // CONTRACT',
              title: 'Award, Milestone & Renew',
              body: 'Approve proposals to auto-launch projects and milestones, issue contracts with obligations, and process renewals.',
            },
            {
              step: '03 // INTELLIGENCE',
              title: 'Assess, Compare & Export',
              body: 'Inspect vendor intelligence profiles with Data Completeness %, compare candidates side by side, and export PDF/CSV dossiers.',
            },
            {
              step: '04 // REMEDIATE',
              title: 'Resolve & Audit',
              body: 'Verify compliance documents, record incident root causes, close corrective actions, and inspect append-only logs.',
            },
          ].map((item) => (
            <div key={item.step} className="bg-[#0D0D0D] border border-[#262626] p-5">
              <p className="font-mono text-xs font-bold text-[#22C55E]">{item.step}</p>
              <h3 className="mt-2 font-mono text-sm font-bold text-[#F5F5F5]">{item.title}</h3>
              <p className="mt-2 text-xs text-[#A1A1AA] leading-relaxed">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Role Portals */}
      <section id="portals" className="border-t border-[#262626] bg-[#0D0D0D] py-14">
        <div className="max-w-7xl mx-auto px-6 grid md:grid-cols-2 gap-6">
          <div className="bg-[#050505] border border-[#262626] p-6">
            <p className="font-mono text-xs font-bold text-[#22C55E]">[PORTAL_A] COMPANY CONTROL CENTER</p>
            <ul className="mt-4 space-y-2.5 text-xs text-[#A1A1AA]">
              <li>• Portfolio KPI telemetry: risk exposure, overdue milestones, expiring compliance, open incidents</li>
              <li>• Multi-vendor side-by-side comparison workspace (2–5 scoped vendors)</li>
              <li>• Exportable PDF &amp; CSV vendor risk dossiers with missing-data flags</li>
              <li>• Compliance document verification (Verified / Pending Review / Rejected)</li>
              <li>• Contract renewal workflow &amp; scoped append-only audit CSV exports</li>
            </ul>
          </div>

          <div className="bg-[#050505] border border-[#262626] p-6">
            <p className="font-mono text-xs font-bold text-[#F59E0B]">[PORTAL_B] VENDOR OPERATIONS PORTAL</p>
            <ul className="mt-4 space-y-2.5 text-xs text-[#A1A1AA]">
              <li>• Inspect personal Risk Standing, Data Completeness %, and missing evidence prompts</li>
              <li>• Bid on corporate work opportunities and submit milestone completion evidence</li>
              <li>• Upload compliance certificates and track company review feedback</li>
              <li>• Respond to corrective action plans with remediation evidence</li>
              <li>• Configure category-level alert preferences and manage active sessions</li>
            </ul>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#050505] border-t border-[#262626]">
        <div className="max-w-7xl mx-auto px-6 py-7 flex flex-col sm:flex-row items-center justify-between gap-4 font-mono text-xs text-[#A1A1AA]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#22C55E]" />
            <span className="font-bold text-[#F5F5F5]">VENDORPULSE</span>
            <span>// TERMINAL COMMAND CENTER</span>
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="hover:text-[#22C55E] cursor-pointer"
            >
              SIGN_IN
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="hover:text-[#22C55E] cursor-pointer"
            >
              REGISTER
            </button>
            <span>2026</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
