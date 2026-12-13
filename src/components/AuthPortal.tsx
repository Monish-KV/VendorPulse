import React, { useEffect, useState } from 'react';
import { ArrowLeft, MailCheck, ShieldCheck } from 'lucide-react';
import { apiRequest, setAuthToken } from '../api.ts';
import type { AuthContextData, EmailConfigStatus, EmailDeliveryResult, UserRole } from '../types.ts';

type AuthMode = 'login' | 'register' | 'verify' | 'forgot' | 'reset';

interface AuthPortalProps {
  initialMode: 'login' | 'register';
  presetRole?: UserRole;
  onBackToLanding: () => void;
  onAuthenticated: (ctx: AuthContextData) => void;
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
  const [notice, setNotice] = useState<string | null>(null);
  const [emailStatus, setEmailStatus] = useState<EmailConfigStatus | null>(null);
  const [deliveryInfo, setDeliveryInfo] = useState<EmailDeliveryResult | null>(null);

  useEffect(() => {
    apiRequest<EmailConfigStatus>('/api/email-status')
      .then(setEmailStatus)
      .catch(() => {});
  }, []);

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
      const eObj = err as Error & { payload?: Record<string, unknown> };
      if (eObj.payload?.requiresVerification) {
        setMode('verify');
        setNotice('Please enter your 6-digit verification code or request a new one.');
      }
      setError(eObj.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setDeliveryInfo(null);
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
      setError(err instanceof Error ? err.message : 'Registration failed.');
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
      setError(err instanceof Error ? err.message : 'Verification failed.');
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
      setError(err instanceof Error ? err.message : 'Failed to resend code.');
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
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, otp, newPassword }),
      });
      setNotice(res.message);
      setPassword('');
      setOtp('');
      setMode('login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed.');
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
      setError(err instanceof Error ? err.message : 'Demo login failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center py-10 px-4">
      <div className="max-w-md w-full mx-auto">
        <button
          type="button"
          onClick={onBackToLanding}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to VendorPulse</span>
        </button>

        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
          <div className="px-6 py-5 bg-slate-900 text-white flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-md bg-teal-600 text-white flex items-center justify-center">
                <ShieldCheck className="w-4 h-4" />
              </span>
              <span className="text-lg font-bold tracking-tight">VendorPulse</span>
            </div>
            <span className="text-xs text-slate-300">
              {mode === 'login' && 'Workspace Sign In'}
              {mode === 'register' && 'Account Registration'}
              {mode === 'verify' && 'Email Verification'}
              {mode === 'forgot' && 'Password Recovery'}
              {mode === 'reset' && 'Set New Password'}
            </span>
          </div>

          <div className="p-6">
            {/* Email Service Honest Status Banner */}
            {emailStatus && !emailStatus.configured && (mode === 'register' || mode === 'verify' || mode === 'forgot' || mode === 'reset') && (
              <div className="mb-4 p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                <p className="font-semibold">SMTP Email Delivery Not Configured</p>
                <p className="mt-1 leading-relaxed text-amber-800">
                  Real email OTP delivery requires SMTP credentials (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`) in `.env` or AI Studio Secrets. Verification codes are not simulated when SMTP is off.
                </p>
              </div>
            )}

            {deliveryInfo && deliveryInfo.delivered && (
              <div className="mb-4 p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 flex items-start gap-2">
                <MailCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>{deliveryInfo.message}</span>
              </div>
            )}

            {error && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                {error}
              </div>
            )}
            {notice && (
              <div className="mb-4 p-3 bg-teal-50 border border-teal-200 rounded-lg text-xs text-teal-900">
                {notice}
              </div>
            )}

            {mode === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-700">Password</label>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setNotice(null);
                        setMode('forgot');
                      }}
                      className="text-xs text-blue-700 hover:underline cursor-pointer"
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
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {loading ? 'Signing in...' : 'Sign In'}
                </button>

                <div className="pt-4 border-t border-slate-200">
                  <p className="text-xs font-semibold text-slate-700 mb-2">
                    Demonstration Accounts (Hackathon Preview)
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => fillAndLoginDemo('demo.company@vendorpulse.local', 'DemoCompany@2026')}
                      className="px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg text-left transition-colors cursor-pointer"
                    >
                      <div className="font-semibold">Demo Company</div>
                      <div className="text-[11px] text-slate-500 truncate">Apex Meridian Corp</div>
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => fillAndLoginDemo('demo.vendor@vendorpulse.local', 'DemoVendor@2026')}
                      className="px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg text-left transition-colors cursor-pointer"
                    >
                      <div className="font-semibold">Demo Vendor</div>
                      <div className="text-[11px] text-slate-500 truncate">Vanguard Cloud</div>
                    </button>
                  </div>
                </div>

                <p className="text-center text-xs text-slate-600 pt-2">
                  Need a verified account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setNotice(null);
                      setMode('register');
                    }}
                    className="font-semibold text-slate-900 hover:underline cursor-pointer"
                  >
                    Create Account
                  </button>
                </p>
              </form>
            )}

            {mode === 'register' && (
              <form onSubmit={handleRegister} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Account Role</label>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setRole('company')}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        role === 'company' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      Company Account
                    </button>
                    <button
                      type="button"
                      onClick={() => setRole('vendor')}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        role === 'vendor' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      Vendor Account
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Jordan Patel"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {role === 'company' ? 'Company Name' : 'Vendor Business Name'}
                    </label>
                    <input
                      type="text"
                      required
                      value={organizationName}
                      onChange={(e) => setOrganizationName(e.target.value)}
                      placeholder={role === 'company' ? 'Northstar Logistics' : 'Atlas Cloud Ops'}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Business Email (OTP Verified)</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {role === 'company' ? 'Industry' : 'Business Category'}
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-slate-900"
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
                    <label className="block text-xs font-medium text-slate-700 mb-1">Location</label>
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="City, State"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1 (555) 010-2000"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Password (8+ chars)</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 8 chars"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {loading ? 'Creating Account...' : 'Create Account & Send Verification Code'}
                </button>

                <p className="text-center text-xs text-slate-600 pt-1">
                  Already registered?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setNotice(null);
                      setMode('login');
                    }}
                    className="font-semibold text-slate-900 hover:underline cursor-pointer"
                  >
                    Sign In
                  </button>
                </p>
              </form>
            )}

            {mode === 'verify' && (
              <form onSubmit={handleVerifyEmail} className="space-y-4">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Enter the 6-digit verification code sent to <strong className="text-slate-900">{email}</strong> to activate your account.
                </p>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Verification Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">6-Digit OTP Code</label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="w-full px-3 py-2 text-base font-mono tracking-widest border border-slate-300 rounded-lg text-center"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-600 rounded-lg transition-colors cursor-pointer"
                >
                  {loading ? 'Verifying...' : 'Verify Email & Enter Workspace'}
                </button>
                <div className="flex items-center justify-between text-xs pt-2">
                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={loading}
                    className="text-blue-700 hover:underline cursor-pointer"
                  >
                    Resend verification code
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                </div>
              </form>
            )}

            {mode === 'forgot' && (
              <form onSubmit={handleForgot} className="space-y-4">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Enter your registered email address and VendorPulse will email a 6-digit password reset code.
                </p>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Registered Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                >
                  {loading ? 'Sending...' : 'Send Reset Code'}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="w-full text-center text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Back to Sign In
                </button>
              </form>
            )}

            {mode === 'reset' && (
              <form onSubmit={handleReset} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">6-Digit Reset Code</label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="w-full px-3 py-2 text-base font-mono tracking-widest border border-slate-300 rounded-lg text-center"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">New Password (8+ chars)</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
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
