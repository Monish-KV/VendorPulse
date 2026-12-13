import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import db from './db.ts';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');
function getSessionSecret(): string {
  return (process.env.SESSION_SECRET || '').trim() || EPHEMERAL_SECRET;
}

export const SESSION_COOKIE_NAME = 'vp_session';

export interface AuthSessionPayload {
  userId: number;
  role: 'company' | 'vendor';
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  authUser?: {
    id: number;
    email: string;
    role: 'company' | 'vendor';
    full_name: string;
    email_verified: number;
    is_demo: number;
    company_id: number | null;
    vendor_id: number | null;
  };
}

export function signSessionToken(payload: { userId: number; role: 'company' | 'vendor' }): string {
  const fullPayload: AuthSessionPayload = {
    userId: payload.userId,
    role: payload.role,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): AuthSessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AuthSessionPayload;
    if (!parsed.userId || !parsed.role || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      cookies[key] = decodeURIComponent(val);
    }
  }
  return cookies;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${7 * 24 * 60 * 60}`,
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function isOriginAllowed(req: Request): boolean {
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (!origin) return true;
  if (!host) return false;
  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}

export function extractRequestToken(req: Request): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return { token: authHeader.slice(7).trim(), viaCookie: false };
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return { token: cookies[SESSION_COOKIE_NAME], viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const { token, viaCookie } = extractRequestToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  if (viaCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const hasCustomHeader = req.headers['x-requested-with'] === 'VendorPulse';
    if (!hasCustomHeader && !isOriginAllowed(req)) {
      res.status(403).json({ error: 'Cross-origin request blocked.' });
      return;
    }
  }

  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session.' });
    return;
  }

  const user = db.prepare(`
    SELECT id, email, role, full_name, email_verified, is_demo
    FROM users
    WHERE id = ?
  `).get(payload.userId) as
    | { id: number; email: string; role: 'company' | 'vendor'; full_name: string; email_verified: number; is_demo: number }
    | undefined;

  if (!user) {
    res.status(401).json({ error: 'Account not found.' });
    return;
  }

  if (!user.email_verified) {
    res.status(403).json({ error: 'Email verification required before accessing protected features.' });
    return;
  }

  const company = user.role === 'company'
    ? (db.prepare('SELECT id FROM companies WHERE user_id = ?').get(user.id) as { id: number } | undefined)
    : undefined;
  const vendor = user.role === 'vendor'
    ? (db.prepare('SELECT id FROM vendors WHERE user_id = ?').get(user.id) as { id: number } | undefined)
    : undefined;

  req.authUser = {
    ...user,
    company_id: company?.id ?? null,
    vendor_id: vendor?.id ?? null,
  };
  next();
}

export function requireRole(role: 'company' | 'vendor') {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || req.authUser.role !== role) {
      res.status(403).json({ error: `Access restricted to ${role} accounts.` });
      return;
    }
    next();
  };
}
