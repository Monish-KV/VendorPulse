import type { Request } from 'express';
import db from './db.ts';

export interface AuditEntryInput {
  actorUserId?: number | null;
  actorEmail?: string | null;
  actorRole?: 'company' | 'vendor' | 'anonymous' | 'system';
  organizationCompanyId?: number | null;
  actionType: string;
  entityType: string;
  entityId?: string | number | null;
  description: string;
  ipAddress?: string;
  userAgent?: string;
  sessionRef?: string;
  metadata?: Record<string, unknown>;
}

const SENSITIVE_KEYS = new Set([
  'password',
  'password_hash',
  'newPassword',
  'currentPassword',
  'otp',
  'otp_code',
  'token',
  'token_hash',
  'sessionSecret',
  'SESSION_SECRET',
  'SMTP_PASS',
]);

function sanitizeMetadata(obj: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!obj) return {};
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(k)) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      cleaned[k] = sanitizeMetadata(v as Record<string, unknown>);
    } else {
      cleaned[k] = v;
    }
  }
  return cleaned;
}

export function extractRequestNetworkMeta(req: Request): { ipAddress: string; userAgent: string } {
  const fwd = req.headers['x-forwarded-for'];
  const rawIp =
    (typeof fwd === 'string' ? fwd.split(',')[0].trim() : Array.isArray(fwd) ? fwd[0] : '') ||
    req.ip ||
    req.socket?.remoteAddress ||
    'unknown';
  const ipAddress = rawIp.replace(/^::ffff:/, '').slice(0, 64);
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 200);
  return { ipAddress, userAgent };
}

export function recordAuditLog(input: AuditEntryInput): number {
  const safeMeta = sanitizeMetadata(input.metadata);
  const res = db.prepare(`
    INSERT INTO audit_logs (
      actor_user_id, actor_email, actor_role, organization_company_id,
      action_type, entity_type, entity_id, description,
      ip_address, user_agent, session_ref, metadata_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    input.actorUserId ?? null,
    String(input.actorEmail || '').trim().toLowerCase().slice(0, 160),
    input.actorRole || 'anonymous',
    input.organizationCompanyId ?? null,
    String(input.actionType).slice(0, 80),
    String(input.entityType).slice(0, 80),
    input.entityId !== undefined && input.entityId !== null ? String(input.entityId).slice(0, 80) : '',
    String(input.description).slice(0, 500),
    String(input.ipAddress || '').slice(0, 64),
    String(input.userAgent || '').slice(0, 200),
    String(input.sessionRef || '').slice(0, 24),
    JSON.stringify(safeMeta)
  );
  return Number(res.lastInsertRowid);
}
