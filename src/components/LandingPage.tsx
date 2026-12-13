import React, { useState } from 'react';
import { ArrowRight, Check, Lock, ShieldCheck } from 'lucide-react';

interface LandingPageProps {
  onOpenAuth: (mode: 'login' | 'register', presetRole?: 'company' | 'vendor') => void;
  onQuickDemoLogin: (email: string, password: string) => void;
}

export default function LandingPage({ onOpenAuth, onQuickDemoLogin }: LandingPageProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [collabImgFailed, setCollabImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Three-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0 flex items-center gap-2.5"
          >
            <span className="w-7 h-7 rounded bg-[#1D4ED8] text-white flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </span>
            <span>VendorPulse</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#64748B]">
            <a href="#problem" className="hover:text-[#0F172A] hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Governance
            </a>
            <a href="#capabilities" className="hover:text-[#0F172A] hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Control Center
            </a>
            <a href="#workflow" className="hover:text-[#0F172A] hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#benefits" className="hover:text-[#0F172A] hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Portals
            </a>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="hover:text-[#0F172A] hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Control Center
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section id="top" className="bg-white border-b border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-6 py-16 lg:py-20 grid lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#1D4ED8] mb-3">
              VendorPulse — Vendor Intelligence Control Center
            </p>
            <h1 className="text-4xl lg:text-5xl font-bold tracking-tight text-[#0F172A] leading-[1.12] text-balance">
              Enterprise vendor governance, explainable risk intelligence, and tamper-evident audit control.
            </h1>
            <p className="mt-5 text-base lg:text-lg text-[#64748B] leading-relaxed max-w-xl">
              Connect procurement teams and external suppliers in a hardened command workspace covering
              opportunity bidding, milestone execution, contract accounting, risk trajectory timelines,
              what-if scenario simulation, corrective action remediation, and immutable audit logging.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onOpenAuth('register', 'company')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>Register Company or Vendor</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="px-5 py-2.5 text-sm font-semibold text-[#0F172A] bg-[#F8FAFC] hover:bg-slate-100 border border-[#E2E8F0] rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                Sign In to Workspace
              </button>
            </div>

            <div className="mt-8 pt-6 border-t border-[#E2E8F0] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#64748B]">
              <span>Immutable SQLite Audit Ledger</span>
              <span aria-hidden="true">·</span>
              <span>What-If Risk Simulator &amp; Corrective Actions</span>
              <span aria-hidden="true">·</span>
              <span>Server-Tracked Session Revocation</span>
            </div>
          </div>

          <div className="lg:col-span-6 flex">
            <div className="w-full rounded-lg overflow-hidden border border-[#E2E8F0] bg-[#0F172A] min-h-[320px]">
              {!heroImgFailed ? (
                <img
                  src="/src/assets/images/hero_vendor_operations_1797160226647.jpg"
                  alt="VendorPulse corporate procurement and vendor risk operations center"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover lg:h-full"
                />
              ) : (
                <div className="w-full h-full min-h-[320px] flex flex-col justify-center p-10 bg-[#0F172A] text-white">
                  <ShieldCheck className="w-10 h-10 text-[#1D4ED8] mb-4" />
                  <p className="text-xl font-semibold">Vendor Intelligence Control Center</p>
                  <p className="text-sm text-slate-300 mt-2">
                    Real-time vendor tracking, contract compliance, and explainable risk governance.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Full-Width Instant Demonstration Access */}
        <div className="bg-[#0F172A] text-white border-t border-slate-800">
          <div className="max-w-7xl mx-auto px-6 py-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-blue-400" />
                <span>Instant Enterprise Control Center Preview</span>
              </p>
              <p className="text-xs text-slate-300 mt-0.5">
                Launch pre-populated Company or Vendor sessions with historical risk timelines, corrective actions, and immutable audit logs.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onQuickDemoLogin('demo.company@vendorpulse.local', 'DemoCompany@2026')}
                className="px-4 py-2 text-xs font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                Launch Demo Company
              </button>
              <button
                type="button"
                onClick={() => onQuickDemoLogin('demo.vendor@vendorpulse.local', 'DemoVendor@2026')}
                className="px-4 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                Launch Demo Vendor
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Problem & Solution */}
      <section id="problem" className="max-w-7xl mx-auto px-6 py-16">
        <div className="grid lg:grid-cols-2 gap-8">
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-8">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#DC2626] mb-2">Operational Blind Spots</p>
            <h2 className="text-2xl font-bold text-[#0F172A]">
              Fragmented procurement tools conceal deteriorating suppliers and audit gaps.
            </h2>
            <p className="mt-3 text-sm text-[#64748B] leading-relaxed">
              Organizations frequently manage supplier bids over scattered email threads, track contract renewals
              manually, and detect expired insurance certificates or cascading milestone failures too late—without
              tamper-evident audit trails or structured remediation tracking.
            </p>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-lg p-8">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#1D4ED8] mb-2">VendorPulse Architecture</p>
            <h2 className="text-2xl font-bold text-[#0F172A]">
              Deterministic risk scoring backed by evidence, simulation, and immutable logs.
            </h2>
            <p className="mt-3 text-sm text-[#64748B] leading-relaxed">
              Every state transition updates a shared relational ledger. Risk scores recalculate from real
              project delays, overdue milestones, compliance expiries, ratings, and incidents, recording historical
              snapshots and append-only audit entries across every sensitive workflow.
            </p>
          </div>
        </div>
      </section>

      {/* Capabilities */}
      <section id="capabilities" className="bg-white border-y border-[#E2E8F0] py-16">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl mb-10">
            <h2 className="text-3xl font-bold tracking-tight text-[#0F172A]">
              Control Center Capabilities
            </h2>
            <p className="mt-2 text-base text-[#64748B]">
              Production-grade operational modules built for enterprise procurement governance and vendor accountability.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              {
                num: '01.',
                title: 'Hardened Auth & Session Governance',
                desc: 'Email OTP verification, 5-attempt lockout rate limiting, strict password complexity enforcement, and server-tracked revocable sessions.',
              },
              {
                num: '02.',
                title: 'Immutable Security & Audit Ledger',
                desc: 'Append-only audit trail protected by database-level triggers blocking updates or deletions, scoped strictly by organization and vendor.',
              },
              {
                num: '03.',
                title: 'Risk Timeline & What-If Simulator',
                desc: 'Track improving vs. deteriorating supplier trajectories over time and simulate hypothetical delays, incidents, or compliance lapses non-destructively.',
              },
              {
                num: '04.',
                title: 'Corrective Action Remediation',
                desc: 'Assign risk-linked remediation plans with priority tiers, due dates, vendor evidence uploads, and company approval sign-off.',
              },
              {
                num: '05.',
                title: 'Contract & Payment Accounting',
                desc: 'Monitor total contract values, tranche payments, automatic remaining balances, and 7-day contract expiry warnings.',
              },
              {
                num: '06.',
                title: 'Two-Way Reviews & Compliance Vault',
                desc: 'Verified post-completion mutual reviews alongside uploaded vendor certifications, expiry tracking, and real SMTP notifications.',
              },
            ].map((item) => (
              <div key={item.num} className="border border-[#E2E8F0] rounded-lg p-6 bg-[#F8FAFC]">
                <p className="font-mono text-sm font-semibold text-[#1D4ED8]">{item.num}</p>
                <h3 className="mt-2 text-base font-semibold text-[#0F172A]">{item.title}</h3>
                <p className="mt-2 text-sm text-[#64748B] leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="workflow" className="max-w-7xl mx-auto px-6 py-16">
        <div className="max-w-2xl mb-10">
          <h2 className="text-3xl font-bold tracking-tight text-[#0F172A]">End-to-End Governance Loop</h2>
          <p className="mt-2 text-base text-[#64748B]">
            Four integrated operational phases tie delivery performance directly to risk and remediation.
          </p>
        </div>

        <div className="grid md:grid-cols-4 gap-6">
          {[
            {
              step: '01 · ONBOARD',
              title: 'Verify & Authenticate',
              body: 'Register Company or Vendor accounts with strong passwords, 6-digit email OTP verification, and tracked sessions.',
            },
            {
              step: '02 · CONTRACT',
              title: 'Bid, Launch & Govern',
              body: 'Approve vendor proposals to auto-create projects, starter milestones, formal contracts, and payment ledgers.',
            },
            {
              step: '03 · INTELLIGENCE',
              title: 'Monitor & Simulate Risk',
              body: 'Inspect historical score trajectories, identify deteriorating suppliers, and model hypothetical risk scenarios safely.',
            },
            {
              step: '04 · REMEDIATE',
              title: 'Correct & Audit',
              body: 'Assign corrective actions, collect vendor evidence, verify completion, and inspect every event in immutable logs.',
            },
          ].map((item) => (
            <div key={item.step} className="bg-white border border-[#E2E8F0] rounded-lg p-6">
              <p className="font-mono text-xs font-semibold text-[#1D4ED8]">{item.step}</p>
              <h3 className="mt-2 text-base font-semibold text-[#0F172A]">{item.title}</h3>
              <p className="mt-2 text-sm text-[#64748B] leading-relaxed">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Company & Vendor Benefits */}
      <section id="benefits" className="bg-white border-t border-[#E2E8F0] py-16">
        <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-5">
            <div className="h-full rounded-lg overflow-hidden border border-[#E2E8F0] bg-[#0F172A] min-h-[280px]">
              {!collabImgFailed ? (
                <img
                  src="/src/assets/images/vendor_review_collaboration_1797160226460.jpg"
                  alt="Company procurement lead and vendor executive reviewing contracts and risk analytics"
                  referrerPolicy="no-referrer"
                  onError={() => setCollabImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full min-h-[280px] p-8 flex items-center justify-center bg-[#0F172A] text-white">
                  <p className="text-base font-medium">Shared Company &amp; Vendor Transparency</p>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 grid sm:grid-cols-2 gap-6">
            <div className="border border-[#E2E8F0] rounded-lg p-6">
              <h3 className="text-lg font-bold text-[#0F172A]">For Companies</h3>
              <ul className="mt-4 space-y-3 text-sm text-[#64748B]">
                {[
                  'Portfolio risk exposure matrix and trend monitoring',
                  'Interactive What-If Risk Simulator before failures cascade',
                  'Corrective Action assignments with evidence sign-off',
                  '7-day contract expiry warnings and payment tracking',
                  'Organization-scoped immutable security audit ledger',
                ].map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border border-[#E2E8F0] rounded-lg p-6">
              <h3 className="text-lg font-bold text-[#0F172A]">For Vendors</h3>
              <ul className="mt-4 space-y-3 text-sm text-[#64748B]">
                {[
                  'Discover scoped corporate opportunities and track bids',
                  'View real-time risk standing, drivers, and score timeline',
                  'Submit corrective action progress and evidence files',
                  'Upload compliance certificates with expiry alerts',
                  'Audit personal account sessions and security history',
                ].map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="bg-[#0F172A] text-slate-300 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm">
          <div>
            <span className="font-semibold text-white">VendorPulse</span>
            <span className="mx-2 text-slate-500">·</span>
            <span className="text-slate-400">Vendor Intelligence Control Center</span>
          </div>
          <div className="flex items-center gap-6 text-xs text-slate-400">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Create Account
            </button>
            <span className="font-mono">2026 VendorPulse</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
