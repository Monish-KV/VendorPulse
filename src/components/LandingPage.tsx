import React, { useState } from 'react';
import { ArrowRight, Check, ShieldCheck } from 'lucide-react';

interface LandingPageProps {
  onOpenAuth: (mode: 'login' | 'register', presetRole?: 'company' | 'vendor') => void;
  onQuickDemoLogin: (email: string, password: string) => void;
}

export default function LandingPage({ onOpenAuth, onQuickDemoLogin }: LandingPageProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [collabImgFailed, setCollabImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Three-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 flex items-center gap-2.5"
          >
            <span className="w-7 h-7 rounded-md bg-slate-900 text-teal-400 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </span>
            <span>VendorPulse</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#problem" className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Problem
            </a>
            <a href="#capabilities" className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#workflow" className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#benefits" className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Benefits
            </a>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Get Started
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section id="top" className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-16 lg:py-20 grid lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-medium text-teal-700 mb-3">
              Intelligent Vendor Risk Management Platform
            </p>
            <h1 className="text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 leading-[1.12] text-balance">
              Centralize vendor operations, contracts, and explainable risk in one workspace.
            </h1>
            <p className="mt-5 text-base lg:text-lg text-slate-600 leading-relaxed max-w-xl">
              VendorPulse connects procurement teams and external vendors through verified onboarding,
              structured opportunity bidding, milestone-driven project delivery, contract and payment
              ledgers, two-way performance reviews, and transparent 0–100 risk scoring.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onOpenAuth('register', 'company')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>Register Company or Vendor</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="px-5 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Sign In to Workspace
              </button>
            </div>

            <div className="mt-8 pt-6 border-t border-slate-200 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
              <span>Role-Based Company &amp; Vendor Portals</span>
              <span aria-hidden="true">·</span>
              <span>Real SMTP Email Verification &amp; Alerts</span>
              <span aria-hidden="true">·</span>
              <span>Explainable 0–100 Risk Scoring</span>
            </div>
          </div>

          <div className="lg:col-span-6 flex">
            <div className="w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-900 min-h-[320px]">
              {!heroImgFailed ? (
                <img
                  src="/src/assets/images/hero_vendor_operations_1797160226647.jpg"
                  alt="VendorPulse corporate procurement and vendor risk operations center"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover lg:h-full"
                />
              ) : (
                <div className="w-full h-full min-h-[320px] flex flex-col justify-center p-10 bg-gradient-to-br from-slate-900 via-slate-800 to-teal-950 text-white">
                  <ShieldCheck className="w-10 h-10 text-teal-400 mb-4" />
                  <p className="text-xl font-semibold">VendorPulse Operations Command</p>
                  <p className="text-sm text-slate-300 mt-2">
                    Real-time vendor tracking, contract compliance, and transparent risk assessment.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Full-Width Hackathon Quick-Demo Strip */}
        <div className="bg-slate-900 text-white border-t border-slate-800">
          <div className="max-w-7xl mx-auto px-6 py-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-white">
                Instant Hackathon Demonstration Access
              </p>
              <p className="text-xs text-slate-300 mt-0.5">
                Launch pre-populated demonstration accounts to inspect interconnected projects, contracts, two-way reviews, and risk scores.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onQuickDemoLogin('demo.company@vendorpulse.local', 'DemoCompany@2026')}
                className="px-4 py-2 text-xs font-medium bg-teal-600 hover:bg-teal-500 text-white rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Launch Demo Company
              </button>
              <button
                type="button"
                onClick={() => onQuickDemoLogin('demo.vendor@vendorpulse.local', 'DemoVendor@2026')}
                className="px-4 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white rounded-lg transition-colors whitespace-nowrap cursor-pointer"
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
          <div className="bg-white border border-slate-200 rounded-xl p-8">
            <p className="text-xs font-semibold text-red-700 mb-2">The Operational Problem</p>
            <h2 className="text-2xl font-bold text-slate-900">
              Fragmented spreadsheets hide vendor delays, expired compliance, and payment leakage.
            </h2>
            <p className="mt-3 text-sm text-slate-600 leading-relaxed">
              Organizations still manage supplier bids over scattered email threads, track contract renewals
              manually, and discover expired insurance certificates or repeated milestone delays only after
              critical project disruptions occur. Vendors equally lack clear visibility into payment schedules,
              review expectations, and compliance status.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-8">
            <p className="text-xs font-semibold text-teal-700 mb-2">The VendorPulse Solution</p>
            <h2 className="text-2xl font-bold text-slate-900">
              One connected lifecycle from opportunity bidding to transparent risk scoring.
            </h2>
            <p className="mt-3 text-sm text-slate-600 leading-relaxed">
              Every action in VendorPulse updates the shared source of truth. Approving a vendor proposal
              automatically provisions the project and starter milestones. Contracts compute remaining balances
              from payment records. Completed projects unlock verified two-way reviews, and deterministic risk
              rules recalculate vendor risk scores immediately whenever delays, compliance expiries, or incidents occur.
            </p>
          </div>
        </div>
      </section>

      {/* Capabilities */}
      <section id="capabilities" className="bg-white border-y border-slate-200 py-16">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl mb-10">
            <h2 className="text-3xl font-bold tracking-tight text-slate-900">
              Core Platform Capabilities
            </h2>
            <p className="mt-2 text-base text-slate-600">
              Purpose-built operational modules engineered for transparent company-vendor execution.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              {
                num: '01.',
                title: 'Verified Onboarding & Role Separation',
                desc: 'Email OTP verification activates accounts, separating Company procurement workspaces from Vendor delivery portals via server-side role enforcement.',
              },
              {
                num: '02.',
                title: 'Opportunity Bidding & Auto-Projects',
                desc: 'Companies publish scoped work packages; vendors submit costed proposals without duplicate bidding; approvals automatically launch tracked projects.',
              },
              {
                num: '03.',
                title: 'Contract & Payment Accounting',
                desc: 'Track total contract value, payment tranches, and automatic outstanding balances while highlighting agreements expiring within 7 days.',
              },
              {
                num: '04.',
                title: 'Two-Way Verified Performance Reviews',
                desc: 'Companies rate vendor delivery and vendors rate company collaboration exclusively after project completion, with one-review-per-party integrity.',
              },
              {
                num: '05.',
                title: 'Explainable 0–100 Vendor Risk Engine',
                desc: 'Deterministic scoring combines delayed projects, overdue milestones, compliance expiries, low ratings, and open incidents with full factor explanations.',
              },
              {
                num: '06.',
                title: 'Compliance Vault & SMTP Alerts',
                desc: 'Vendors upload actual compliance documents with expiry monitoring, paired with persistent in-app notifications and real SMTP email alerts.',
              },
            ].map((item) => (
              <div key={item.num} className="border border-slate-200 rounded-xl p-6 bg-slate-50/50">
                <p className="font-mono text-sm font-semibold text-teal-700">{item.num}</p>
                <h3 className="mt-2 text-lg font-semibold text-slate-900">{item.title}</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="workflow" className="max-w-7xl mx-auto px-6 py-16">
        <div className="max-w-2xl mb-10">
          <h2 className="text-3xl font-bold tracking-tight text-slate-900">How VendorPulse Works</h2>
          <p className="mt-2 text-base text-slate-600">
            Four connected stages link procurement decisions directly to live risk telemetry.
          </p>
        </div>

        <div className="grid md:grid-cols-4 gap-6">
          {[
            {
              step: 'Step 1',
              title: 'Register & Verify Email',
              body: 'Create a Company or Vendor account and activate it with a 6-digit email verification OTP.',
            },
            {
              step: 'Step 2',
              title: 'Publish & Approve Bids',
              body: 'Companies post work opportunities. Vendors submit proposals. Approved bids spawn active projects.',
            },
            {
              step: 'Step 3',
              title: 'Execute Milestones & Contracts',
              body: 'Track milestone completion, issue contracts, log payment tranches, and monitor compliance expiry.',
            },
            {
              step: 'Step 4',
              title: 'Review & Assess Risk',
              body: 'Exchange verified two-way reviews on completed work while risk scores adjust automatically.',
            },
          ].map((item) => (
            <div key={item.step} className="bg-white border border-slate-200 rounded-xl p-6">
              <p className="text-xs font-semibold text-blue-700">{item.step}</p>
              <h3 className="mt-2 text-base font-semibold text-slate-900">{item.title}</h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">{item.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Company & Vendor Benefits */}
      <section id="benefits" className="bg-white border-t border-slate-200 py-16">
        <div className="max-w-7xl mx-auto px-6 grid lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-5">
            <div className="h-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100 min-h-[280px]">
              {!collabImgFailed ? (
                <img
                  src="/src/assets/images/vendor_review_collaboration_1797160226460.jpg"
                  alt="Company procurement lead and vendor executive reviewing contracts and risk analytics"
                  referrerPolicy="no-referrer"
                  onError={() => setCollabImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full min-h-[280px] p-8 flex items-center justify-center bg-slate-900 text-white">
                  <p className="text-base font-medium">Shared Company &amp; Vendor Transparency</p>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 grid sm:grid-cols-2 gap-6">
            <div className="border border-slate-200 rounded-xl p-6">
              <h3 className="text-lg font-bold text-slate-900">For Companies</h3>
              <ul className="mt-4 space-y-3 text-sm text-slate-600">
                {[
                  'Discover and filter vetted vendors by category and risk tier',
                  'Catch overdue milestones and expiring contracts 7 days early',
                  'Calculate exact outstanding balances across every contract',
                  'Log operational incidents with automatic risk recalculation',
                  'Access transparent risk explanations and corrective actions',
                ].map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="border border-slate-200 rounded-xl p-6">
              <h3 className="text-lg font-bold text-slate-900">For Vendors</h3>
              <ul className="mt-4 space-y-3 text-sm text-slate-600">
                {[
                  'Browse open corporate work opportunities and submit bids',
                  'Track application approvals, project milestones, and progress',
                  'Monitor contracts, payments received, and remaining balances',
                  'Upload compliance certificates with early expiry reminders',
                  'Submit verified company reviews and build public trust ratings',
                ].map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="bg-slate-900 text-slate-300 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm">
          <div>
            <span className="font-semibold text-white">VendorPulse</span>
            <span className="mx-2 text-slate-500">·</span>
            <span className="text-slate-400">Intelligent Vendor Risk Management Platform</span>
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
            <span>2026 VendorPulse</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
