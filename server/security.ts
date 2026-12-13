import type { Request } from 'express';
import { extractRequestNetworkMeta } from './audit.ts';
import db from './db.ts';

const WINDOW_MS = 15 * 60 * 1000;
const LOCKOUT_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const MAX_IP_SHARED_ATTEMPTS = 15;

export interface PasswordValidationResult {
  valid: boolean;
  errors: string[];
}

export function validatePasswordStrength(password: string): PasswordValidationResult {
  const errors: string[] = [];
  if (password.length < 8) errors.push('at least 8 characters');
  if (!/[A-Z]/.test(password)) errors.push('one uppercase letter');
  if (!/[a-z]/.test(password)) errors.push('one lowercase letter');
  if (!/[0-9]/.test(password)) errors.push('one number');
  if (!/[^A-Za-z0-9]/.test(password)) errors.push('one special character');
  return {
    valid: errors.length === 0,
    errors,
  };
}

export interface RateLimitCheck {
  allowed: boolean;
  retryAfterSeconds: number;
  remainingAttempts: number;
}

function checkBucket(scope: string, identifierKey: string, maxAttempts: number): RateLimitCheck {
  const row = db.prepare(`
    SELECT id, failed_count, window_start, locked_until
    FROM auth_rate_limits
    WHERE scope = ? AND identifier_key = ?
  `).get(scope, identifierKey) as
    | { id: number; failed_count: number; window_start: string; locked_until: string | null }
    | undefined;

  const now = Date.now();
  if (!row) {
    return { allowed: true, retryAfterSeconds: 0, remainingAttempts: maxAttempts };
  }

  if (row.locked_until) {
    const lockMs = new Date(row.locked_until).getTime();
    if (lockMs > now) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((lockMs - now) / 1000)),
        remainingAttempts: 0,
      };
    }
  }

  const windowStartMs = new Date(row.window_start).getTime();
  if (now - windowStartMs > WINDOW_MS) {
    db.prepare(`
      UPDATE auth_rate_limits
      SET failed_count = 0, window_start = ?, locked_until = NULL, updated_at = datetime('now')
      WHERE id = ?
    `).run(new Date(now).toISOString(), row.id);
    return { allowed: true, retryAfterSeconds: 0, remainingAttempts: maxAttempts };
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remainingAttempts: Math.max(0, maxAttempts - row.failed_count),
  };
}

function incrementBucket(scope: string, identifierKey: string, maxAttempts: number): { locked: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const row = db.prepare(`
    SELECT id, failed_count, window_start, locked_until
    FROM auth_rate_limits
    WHERE scope = ? AND identifier_key = ?
  `).get(scope, identifierKey) as
    | { id: number; failed_count: number; window_start: string; locked_until: string | null }
    | undefined;

  if (!row) {
    const lockedUntil = maxAttempts <= 1 ? new Date(now + LOCKOUT_MS).toISOString() : null;
    db.prepare(`
      INSERT INTO auth_rate_limits (scope, identifier_key, failed_count, window_start, locked_until)
      VALUES (?, ?, 1, ?, ?)
    `).run(scope, identifierKey, nowIso, lockedUntil);
    return { locked: Boolean(lockedUntil), retryAfterSeconds: lockedUntil ? Math.ceil(LOCKOUT_MS / 1000) : 0 };
  }

  const expiredWindow = now - new Date(row.window_start).getTime() > WINDOW_MS;
  const lockExpired = row.locked_until ? new Date(row.locked_until).getTime() <= now : false;
  const baseCount = expiredWindow || lockExpired ? 0 : row.failed_count;
  const nextCount = baseCount + 1;
  const nextWindowStart = expiredWindow || lockExpired ? nowIso : row.window_start;
  const lockedUntil = nextCount >= maxAttempts ? new Date(now + LOCKOUT_MS).toISOString() : null;

  db.prepare(`
    UPDATE auth_rate_limits
    SET failed_count = ?, window_start = ?, locked_until = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(nextCount, nextWindowStart, lockedUntil, row.id);

  return {
    locked: Boolean(lockedUntil),
    retryAfterSeconds: lockedUntil ? Math.ceil(LOCKOUT_MS / 1000) : 0,
  };
}

export function buildRateIdentifiers(req: Request, email?: string): { ipKey: string; pairKey: string | null } {
  const { ipAddress } = extractRequestNetworkMeta(req);
  const cleanEmail = String(email || '').trim().toLowerCase();
  return {
    ipKey: `ip:${ipAddress}`,
    pairKey: cleanEmail ? `ip:${ipAddress}|acct:${cleanEmail}` : null,
  };
}

export function checkAuthRateLimit(scope: string, req: Request, email?: string): RateLimitCheck {
  const { ipKey, pairKey } = buildRateIdentifiers(req, email);
  const ipCheck = checkBucket(scope, ipKey, scope === 'login' || scope === 'verify_email' ? MAX_IP_SHARED_ATTEMPTS : MAX_FAILED_ATTEMPTS);
  if (!ipCheck.allowed) return ipCheck;

  if (pairKey) {
    const pairCheck = checkBucket(scope, pairKey, MAX_FAILED_ATTEMPTS);
    if (!pairCheck.allowed) return pairCheck;
    return pairCheck;
  }

  return ipCheck;
}

export function recordAuthAttemptFailure(scope: string, req: Request, email?: string): { locked: boolean; retryAfterSeconds: number } {
  const { ipKey, pairKey } = buildRateIdentifiers(req, email);
  const ipRes = incrementBucket(
    scope,
    ipKey,
    scope === 'login' || scope === 'verify_email' ? MAX_IP_SHARED_ATTEMPTS : MAX_FAILED_ATTEMPTS
  );
  if (pairKey) {
    const pairRes = incrementBucket(scope, pairKey, MAX_FAILED_ATTEMPTS);
    if (pairRes.locked || ipRes.locked) {
      return {
        locked: true,
        retryAfterSeconds: Math.max(pairRes.retryAfterSeconds, ipRes.retryAfterSeconds),
      };
    }
  }
  return ipRes;
}

export function resetAuthRateLimit(scope: string, req: Request, email?: string): void {
  const { ipKey, pairKey } = buildRateIdentifiers(req, email);
  if (pairKey) {
    db.prepare(`DELETE FROM auth_rate_limits WHERE scope = ? AND identifier_key = ?`).run(scope, pairKey);
  }
  // Also decrement IP pressure cleanly on legitimate verified action
  db.prepare(`
    UPDATE auth_rate_limits
    SET failed_count = CASE WHEN failed_count > 0 THEN failed_count - 1 ELSE 0 END,
        locked_until = NULL,
        updated_at = datetime('now')
    WHERE scope = ? AND identifier_key = ?
  `).run(scope, ipKey);
}
