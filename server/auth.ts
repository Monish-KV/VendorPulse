import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { extractRequestNetworkMeta } from './audit.ts';
import db from './db.ts';

const DEV_EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

export function ensureProductionSecurityConfig(): void {
  if (process.env.NODE_ENV === 'production') {
    const configured = (process.env.SESSION_SECRET || '').trim();
    if (!configured || configured.length < 16) {
      throw new Error(
        'FATAL SECURITY ERROR: SESSION_SECRET must be set (minimum 16 characters) in production environment.'
      );
    }
  }
}

function getSessionSecret(): string {
  const configured = (process.env.SESSION_SECRET || '').trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET is required in production.');
  }
  return DEV_EPHEMERAL_SECRET;
}

export const SESSION_COOKIE_NAME = 'vp_session';
const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

export interface AuthSessionPayload {
  userId: number;
  role: 'company' | 'vendor';
  sid: string;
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
    session_id_hash: string;
    session_ref: string;
  };
}

export function hashSessionId(rawSessionId: string): string {
  return crypto.createHash('sha256').update(rawSessionId).digest('hex');
}

export function signSessionToken(payload: { userId: number; role: 'company' | 'vendor'; sid: string }): string {
  const fullPayload: AuthSessionPayload = {
    userId: payload.userId,
    role: payload.role,
    sid: payload.sid,
    exp: Date.now() + SESSION_DURATION_MS,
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
    if (!parsed.userId || !parsed.role || !parsed.sid || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function createPersistedSession(
  req: Request,
  res: Response,
  user: { id: number; role: 'company' | 'vendor' }
): { token: string; sessionIdHash: string; sessionRef: string } {
  const rawSid = crypto.randomBytes(24).toString('hex');
  const sessionIdHash = hashSessionId(rawSid);
  const sessionRef = sessionIdHash.slice(0, 12);
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS).toISOString();
  const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

  db.prepare(`
    INSERT INTO auth_sessions (session_id_hash, user_id, user_agent, ip_address, expires_at, revoked)
    VALUES (?, ?, ?, ?, ?, 0)
  `).run(sessionIdHash, user.id, userAgent, ipAddress, expiresAt);

  const token = signSessionToken({ userId: user.id, role: user.role, sid: rawSid });
  setSessionCookie(req, res, token);
  return { token, sessionIdHash, sessionRef };
}

export function revokeSessionByHash(sessionIdHash: string, reason: string): void {
  db.prepare(`
    UPDATE auth_sessions
    SET revoked = 1, revoked_reason = ?
    WHERE session_id_hash = ? AND revoked = 0
  `).run(reason, sessionIdHash);
}

export function revokeAllUserSessions(userId: number, reason: string, exceptSessionHash?: string): number {
  if (exceptSessionHash) {
    const res = db.prepare(`
      UPDATE auth_sessions
      SET revoked = 1, revoked_reason = ?
      WHERE user_id = ? AND revoked = 0 AND session_id_hash != ?
    `).run(reason, userId, exceptSessionHash);
    return res.changes;
  }
  const res = db.prepare(`
    UPDATE auth_sessions
    SET revoked = 1, revoked_reason = ?
    WHERE user_id = ? AND revoked = 0
  `).run(reason, userId);
  return res.changes;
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

export function validateActiveSessionFromRequest(req: Request): {
  user: AuthenticatedRequest['authUser'] | null;
  error?: string;
} {
  const { token, viaCookie } = extractRequestToken(req);
  if (!token) {
    return { user: null, error: 'Authentication required.' };
  }

  if (viaCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const hasCustomHeader = req.headers['x-requested-with'] === 'VendorPulse';
    if (!hasCustomHeader && !isOriginAllowed(req)) {
      return { user: null, error: 'Cross-origin request blocked.' };
    }
  }

  const payload = verifySessionToken(token);
  if (!payload) {
    return { user: null, error: 'Invalid or expired session.' };
  }

  const sessionIdHash = hashSessionId(payload.sid);
  const sessionRow = db.prepare(`
    SELECT id, revoked, expires_at
    FROM auth_sessions
    WHERE session_id_hash = ? AND user_id = ?
  `).get(sessionIdHash, payload.userId) as
    | { id: number; revoked: number; expires_at: string }
    | undefined;

  if (!sessionRow || sessionRow.revoked === 1 || new Date(sessionRow.expires_at).getTime() <= Date.now()) {
    return { user: null, error: 'Session has been revoked or expired. Please sign in again.' };
  }

  db.prepare(`UPDATE auth_sessions SET last_seen_at = datetime('now') WHERE id = ?`).run(sessionRow.id);

  const user = db.prepare(`
    SELECT id, email, role, full_name, email_verified, is_demo
    FROM users
    WHERE id = ?
  `).get(payload.userId) as
    | { id: number; email: string; role: 'company' | 'vendor'; full_name: string; email_verified: number; is_demo: number }
    | undefined;

  if (!user) {
    return { user: null, error: 'Account not found.' };
  }

  if (!user.email_verified) {
    return { user: null, error: 'Email verification required before accessing protected features.' };
  }

  const company = user.role === 'company'
    ? (db.prepare('SELECT id FROM companies WHERE user_id = ?').get(user.id) as { id: number } | undefined)
    : undefined;
  const vendor = user.role === 'vendor'
    ? (db.prepare('SELECT id FROM vendors WHERE user_id = ?').get(user.id) as { id: number } | undefined)
    : undefined;

  return {
    user: {
      ...user,
      company_id: company?.id ?? null,
      vendor_id: vendor?.id ?? null,
      session_id_hash: sessionIdHash,
      session_ref: sessionIdHash.slice(0, 12),
    },
  };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const { user, error } = validateActiveSessionFromRequest(req);
  if (!user) {
    res.status(401).json({ error: error || 'Authentication required.' });
    return;
  }
  req.authUser = user;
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
