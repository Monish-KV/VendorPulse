import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, MailCheck, ShieldCheck, X } from 'lucide-react';
import { apiRequest, setAuthToken } from '../api.ts';
import type { AuthContextData, EmailConfigStatus, EmailDeliveryResult, UserRole } from '../types.ts';

type AuthMode = 'login' | 'register' | 'verify' | 'forgot' | 'reset';

interface AuthPortalProps {
  initialMode: 'login' | 'register';
  presetRole?: UserRole;
  onBackToLanding: () => void;
  onAuthenticated: (ctx: AuthContextData) => void;
}

function getPasswordChecks(pw: string) {
  return [
    { label: 'At least 8 characters', ok: pw.length >= 8 },
    { label: 'One uppercase letter (A–Z)', ok: /[A-Z]/.test(pw) },
    { label: 'One lowercase letter (a–z)', ok: /[a-z]/.test(pw) },
    { label: 'One numeric digit (0–9)', ok: /[0-9]/.test(pw) },
    { label: 'One special character (!@#$...)', ok: /[^A-Za-z0-9]/.test(pw) },
  ];
}

function PasswordStrengthChecklist({ password }: { password: string }) {
  const checks = getPasswordChecks(password);
  return (
    <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md space-y-1.5">
      <p className="text-[11px] font-semibold text-[#0F172A]">Password Security Requirements</p>
      <div className="grid grid-cols-1 gap-1">
        {checks.map((c) => (
          <div key={c.label} className="flex items-center gap-1.5 text-[11px]">
            {c.ok ? (
              <Check className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
            ) : (
              <X className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
            )}
            <span className={c.ok ? 'text-[#16A34A] font-medium' : 'text-[#64748B]'}>{c.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AuthPortal({
  initialMode,
  presetRole = 'company',
  onBackToLanding,
  onAuthenticated,
}: AuthPortalProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [role, setRole] = useState<UserRole>(presetRole);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [category, setCategory] = useState('Cybersecurity & Cloud');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lockoutSeconds, setLockoutSeconds] = useState<number>(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [emailStatus, setEmailStatus] = useState<EmailConfigStatus | null>(null);
  const [deliveryInfo, setDeliveryInfo] = useState<EmailDeliveryResult | null>(null);

  useEffect(() => {
    apiRequest<EmailConfigStatus>('/api/email-status')
      .then(setEmailStatus)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = setInterval(() => {
      setLockoutSeconds((s) => (s > 1 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutSeconds]);

  function handleErrorResponse(err: unknown, fallback: string) {
    const eObj = err as Error & { status?: number; payload?: Record<string, unknown> };
    if (eObj?.payload?.retryAfterSeconds) {
      setLockoutSeconds(Number(eObj.payload.retryAfterSeconds) || 0);
    }
    if (eObj?.payload?.requiresVerification) {
      setMode('verify');
      setNotice('Please enter your 6-digit verification code or request a new one.');
    }
    setError(eObj?.message || fallback);
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const data = await apiRequest<AuthContextData>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (data.token) setAuthToken(data.token);
      onAuthenticated(data);
    } catch (err) {
      handleErrorResponse(err, 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setDeliveryInfo(null);
    const checks = getPasswordChecks(password);
    if (checks.some((c) => !c.ok)) {
      setError('Please satisfy all password complexity requirements before submitting.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{
        message: string;
        email: string;
        emailDelivery: EmailDeliveryResult;
        emailConfig: EmailConfigStatus;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password,
          role,
          fullName,
          organizationName,
          category,
          phone,
          location,
        }),
      });
      setEmail(res.email);
      setDeliveryInfo(res.emailDelivery);
      setEmailStatus(res.emailConfig);
      setNotice(res.message);
      setMode('verify');
    } catch (err) {
      handleErrorResponse(err, 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyEmail(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await apiRequest<AuthContextData & { message: string }>('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ email, otp }),
      });
      if (data.token) setAuthToken(data.token);
      onAuthenticated(data);
    } catch (err) {
      handleErrorResponse(err, 'Verification failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResendOtp() {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        message: string;
        emailDelivery: EmailDeliveryResult;
        emailConfig: EmailConfigStatus;
      }>('/api/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setDeliveryInfo(res.emailDelivery);
      setEmailStatus(res.emailConfig);
      setNotice(res.message);
    } catch (err) {
      handleErrorResponse(err, 'Failed to resend verification code.');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        message: string;
        emailDelivery?: EmailDeliveryResult;
        emailConfig: EmailConfigStatus;
      }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      if (res.emailDelivery) setDeliveryInfo(res.emailDelivery);
      setEmailStatus(res.emailConfig);
      setNotice(res.message);
      setMode('reset');
    } catch (err) {
      handleErrorResponse(err, 'Request failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const checks = getPasswordChecks(newPassword);
    if (checks.some((c) => !c.ok)) {
      setError('New password must satisfy all complexity requirements.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, otp, newPassword }),
      });
      setNotice(res.message);
      setPassword('');
      setNewPassword('');
      setOtp('');
      setMode('login');
    } catch (err) {
      handleErrorResponse(err, 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  }

  async function fillAndLoginDemo(demoEmail: string, demoPassword: string) {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError(null);
    setLoading(true);
    try {
      const data = await apiRequest<AuthContextData>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: demoEmail, password: demoPassword }),
      });
      if (data.token) setAuthToken(data.token);
      onAuthenticated(data);
    } catch (err) {
      handleErrorResponse(err, 'Demo login failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-center py-10 px-4">
      <div className="max-w-md w-full mx-auto">
        <button
          type="button"
          onClick={onBackToLanding}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#64748B] hover:text-[#0F172A] mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to VendorPulse</span>
        </button>

        <div className="bg-white border border-[#E2E8F0] rounded-lg shadow-sm overflow-hidden">
          <div className="px-6 py-4 bg-[#0F172A] text-white flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded bg-[#1D4ED8] text-white flex items-center justify-center">
                <ShieldCheck className="w-4 h-4" />
              </span>
              <span className="text-base font-bold tracking-tight">VendorPulse</span>
            </div>
            <span className="text-xs font-mono text-slate-300">
              {mode === 'login' && 'WORKSPACE SIGN IN'}
              {mode === 'register' && 'REGISTRATION'}
              {mode === 'verify' && 'OTP VERIFICATION'}
              {mode === 'forgot' && 'PASSWORD RECOVERY'}
              {mode === 'reset' && 'RESET PASSWORD'}
            </span>
          </div>

          <div className="p-6">
            {emailStatus && !emailStatus.configured && (mode === 'register' || mode === 'verify' || mode === 'forgot' || mode === 'reset') && (
              <div className="mb-4 p-3.5 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900">
                <p className="font-semibold text-[#D97706]">SMTP Email Delivery Not Configured</p>
                <p className="mt-1 leading-relaxed text-amber-800">
                  Real email OTP delivery requires SMTP credentials (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`) in `.env`. Codes are never simulated when SMTP is off.
                </p>
              </div>
            )}

            {deliveryInfo && deliveryInfo.delivered && (
              <div className="mb-4 p-3.5 bg-green-50 border border-green-200 rounded-md text-xs text-green-900 flex items-start gap-2">
                <MailCheck className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                <span>{deliveryInfo.message}</span>
              </div>
            )}

            {error && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md text-xs text-[#DC2626]">
                <p className="font-medium">{error}</p>
                {lockoutSeconds > 0 && (
                  <p className="mt-1 font-mono tabular-nums text-[11px]">
                    Rate-limit cooldown: {Math.floor(lockoutSeconds / 60)}m {lockoutSeconds % 60}s remaining
                  </p>
                )}
              </div>
            )}
            {notice && (
              <div className="mb-4 p-3 bg-blue-50 border border-blue-200 rounded-md text-xs text-[#1D4ED8]">
                {notice}
              </div>
            )}

            {mode === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-[#0F172A]">Password</label>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setNotice(null);
                        setLockoutSeconds(0);
                        setMode('forgot');
                      }}
                      className="text-xs text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-md transition-colors cursor-pointer"
                >
                  {loading ? 'Signing in...' : 'Sign In to Control Center'}
                </button>

                <div className="pt-4 border-t border-[#E2E8F0]">
                  <p className="text-xs font-semibold text-[#0F172A] mb-2">
                    Instant Demonstration Accounts
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => fillAndLoginDemo('demo.company@vendorpulse.local', 'DemoCompany@2026')}
                      className="px-3 py-2 text-xs font-medium text-[#0F172A] bg-[#F8FAFC] hover:bg-slate-100 border border-[#E2E8F0] rounded-md text-left transition-colors cursor-pointer"
                    >
                      <div className="font-semibold">Demo Company</div>
                      <div className="text-[11px] text-[#64748B] truncate">Apex Meridian Corp</div>
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => fillAndLoginDemo('demo.vendor@vendorpulse.local', 'DemoVendor@2026')}
                      className="px-3 py-2 text-xs font-medium text-[#0F172A] bg-[#F8FAFC] hover:bg-slate-100 border border-[#E2E8F0] rounded-md text-left transition-colors cursor-pointer"
                    >
                      <div className="font-semibold">Demo Vendor</div>
                      <div className="text-[11px] text-[#64748B] truncate">Vanguard Cloud</div>
                    </button>
                  </div>
                </div>

                <p className="text-center text-xs text-[#64748B] pt-2">
                  Need a verified account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setNotice(null);
                      setLockoutSeconds(0);
                      setMode('register');
                    }}
                    className="font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
                  >
                    Create Account
                  </button>
                </p>
              </form>
            )}

            {mode === 'register' && (
              <form onSubmit={handleRegister} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1.5">Account Role</label>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md">
                    <button
                      type="button"
                      onClick={() => setRole('company')}
                      className={`py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                        role === 'company' ? 'bg-[#1D4ED8] text-white' : 'text-[#64748B] hover:text-[#0F172A]'
                      }`}
                    >
                      Company Account
                    </button>
                    <button
                      type="button"
                      onClick={() => setRole('vendor')}
                      className={`py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                        role === 'vendor' ? 'bg-[#1D4ED8] text-white' : 'text-[#64748B] hover:text-[#0F172A]'
                      }`}
                    >
                      Vendor Account
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A] mb-1">Full Name</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Jordan Patel"
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                      {role === 'company' ? 'Company Name' : 'Vendor Business Name'}
                    </label>
                    <input
                      type="text"
                      required
                      value={organizationName}
                      onChange={(e) => setOrganizationName(e.target.value)}
                      placeholder={role === 'company' ? 'Northstar Logistics' : 'Atlas Cloud Ops'}
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">Business Email (OTP Verified)</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                      {role === 'company' ? 'Industry' : 'Business Category'}
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md bg-white focus:outline-none focus:border-[#1D4ED8]"
                    >
                      <option>Cybersecurity &amp; Cloud</option>
                      <option>Logistics &amp; Supply Chain</option>
                      <option>Hardware &amp; IoT</option>
                      <option>Enterprise Software</option>
                      <option>Compliance &amp; Audit</option>
                      <option>Industrial Operations</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A] mb-1">Location</label>
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="City, State"
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A] mb-1">Phone</label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1 (555) 010-2000"
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A] mb-1">Strong Password</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 8 chars"
                      className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                </div>

                <PasswordStrengthChecklist password={password} />

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-md transition-colors cursor-pointer"
                >
                  {loading ? 'Creating Account...' : 'Create Account & Send Verification Code'}
                </button>

                <p className="text-center text-xs text-[#64748B] pt-1">
                  Already registered?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setNotice(null);
                      setLockoutSeconds(0);
                      setMode('login');
                    }}
                    className="font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
                  >
                    Sign In
                  </button>
                </p>
              </form>
            )}

            {mode === 'verify' && (
              <form onSubmit={handleVerifyEmail} className="space-y-4">
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Enter the 6-digit verification code sent to <strong className="text-[#0F172A]">{email}</strong> to activate your account.
                </p>
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">Verification Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">6-Digit OTP Code</label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="w-full px-3 py-2 text-base font-mono tracking-widest border border-[#E2E8F0] rounded-md text-center"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors cursor-pointer"
                >
                  {loading ? 'Verifying...' : 'Verify Email & Enter Workspace'}
                </button>
                <div className="flex items-center justify-between text-xs pt-2">
                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={loading}
                    className="text-[#1D4ED8] hover:underline cursor-pointer"
                  >
                    Resend verification code
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                </div>
              </form>
            )}

            {mode === 'forgot' && (
              <form onSubmit={handleForgot} className="space-y-4">
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Enter your registered email address and VendorPulse will email a 6-digit password reset code.
                </p>
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">Registered Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors cursor-pointer"
                >
                  {loading ? 'Sending...' : 'Send Reset Code'}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="w-full text-center text-xs text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                >
                  Back to Sign In
                </button>
              </form>
            )}

            {mode === 'reset' && (
              <form onSubmit={handleReset} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">6-Digit Reset Code</label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="w-full px-3 py-2 text-base font-mono tracking-widest border border-[#E2E8F0] rounded-md text-center"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0F172A] mb-1">New Password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-md"
                  />
                </div>
                <PasswordStrengthChecklist password={newPassword} />
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md transition-colors cursor-pointer"
                >
                  {loading ? 'Updating Password...' : 'Reset Password'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
