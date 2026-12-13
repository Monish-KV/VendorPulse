import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express from 'express';
import multer from 'multer';
import { extractRequestNetworkMeta, recordAuditLog } from './audit.ts';
import {
  type AuthenticatedRequest,
  clearSessionCookie,
  createPersistedSession,
  requireAuth,
  requireRole,
  revokeAllUserSessions,
  revokeSessionByHash,
  validateActiveSessionFromRequest,
} from './auth.ts';
import db from './db.ts';
import { getEmailConfigStatus, sendVendorPulseEmail } from './emailService.ts';
import {
  computeVendorDataQuality,
  recalculateVendorRisk,
  simulateVendorRisk,
  syncOverdueCorrectiveActions,
  syncOverdueProjects,
} from './riskEngine.ts';
import {
  buildAuditLogsCsv,
  buildVendorReportCsv,
  buildVendorRiskPdfBuffer,
  type VendorReportPayload,
} from './reports.ts';
import {
  checkAuthRateLimit,
  recordAuthAttemptFailure,
  resetAuthRateLimit,
  validatePasswordStrength,
} from './security.ts';
import { hashPassword, verifyPassword } from './seed.ts';

const uploadsDir = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const allowedMimeTypes = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (allowedMimeTypes.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Allowed: PDF, PNG, JPG, TXT, DOC, DOCX.'));
    }
  },
});

function hashToken(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function generateOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

function addMinutesIso(mins: number): string {
  return new Date(Date.now() + mins * 60000).toISOString();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export interface NotificationPreferences {
  contract_expiry: boolean;
  compliance_expiry: boolean;
  incidents: boolean;
  corrective_actions: boolean;
  projects: boolean;
  reviews: boolean;
  email_digest: boolean;
}

const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  contract_expiry: true,
  compliance_expiry: true,
  incidents: true,
  corrective_actions: true,
  projects: true,
  reviews: true,
  email_digest: true,
};

function parseNotificationPreferences(raw: unknown): NotificationPreferences {
  if (!raw || typeof raw !== 'string') return { ...DEFAULT_NOTIFICATION_PREFS };
  try {
    const parsed = JSON.parse(raw) as Partial<NotificationPreferences>;
    return {
      contract_expiry: parsed.contract_expiry ?? true,
      compliance_expiry: parsed.compliance_expiry ?? true,
      incidents: parsed.incidents ?? true,
      corrective_actions: parsed.corrective_actions ?? true,
      projects: parsed.projects ?? true,
      reviews: parsed.reviews ?? true,
      email_digest: parsed.email_digest ?? true,
    };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

function mapEventToNotificationCategory(eventType: string): string {
  const evt = eventType.toLowerCase();
  if (evt.startsWith('contract')) return 'contract_expiry';
  if (evt.startsWith('compliance')) return 'compliance_expiry';
  if (evt.startsWith('incident')) return 'incidents';
  if (evt.startsWith('corrective')) return 'corrective_actions';
  if (evt.includes('review')) return 'reviews';
  if (evt.startsWith('project') || evt.startsWith('application')) return 'projects';
  return 'system';
}

function isVendorAccessibleToCompany(
  vendor: { created_by_company_id: number | null } | undefined,
  companyId: number | null | undefined
): boolean {
  if (!vendor || !companyId) return false;
  return vendor.created_by_company_id === null || vendor.created_by_company_id === companyId;
}

async function notifyUser(params: {
  userId: number | null | undefined;
  title: string;
  message: string;
  eventType: string;
  linkTab: string;
  emailSubject: string;
  emailHeadline: string;
  emailBody: string;
}): Promise<void> {
  if (!params.userId) return;
  const user = db
    .prepare('SELECT id, email, email_verified, is_demo, notification_preferences_json FROM users WHERE id = ?')
    .get(params.userId) as
    | { id: number; email: string; email_verified: number; is_demo: number; notification_preferences_json?: string }
    | undefined;
  if (!user) return;

  const category = mapEventToNotificationCategory(params.eventType);
  const prefs = parseNotificationPreferences(user.notification_preferences_json);
  if (category !== 'system' && prefs[category as keyof NotificationPreferences] === false) {
    return;
  }

  let emailStatus: 'sent' | 'not_configured' | 'failed' | 'in_app_only' = 'in_app_only';
  if (prefs.email_digest && user.email_verified && !user.email.endsWith('.local')) {
    const res = await sendVendorPulseEmail({
      to: user.email,
      subject: params.emailSubject,
      eventLabel: params.eventType.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      headline: params.emailHeadline,
      bodyText: params.emailBody,
      ctaLabel: 'Open VendorPulse',
    });
    emailStatus = res.status;
  } else {
    const cfg = getEmailConfigStatus();
    emailStatus = cfg.configured ? 'in_app_only' : 'not_configured';
  }

  db.prepare(`
    INSERT INTO notifications (user_id, title, message, event_type, category, link_tab, email_status, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(user.id, params.title, params.message, params.eventType, category, params.linkTab, emailStatus, user.is_demo);
}

export async function runAutomatedExpiryChecks(): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const in7Days = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const in14Days = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

  syncOverdueProjects();
  syncOverdueCorrectiveActions();

  db.prepare(`
    UPDATE contracts
    SET status = 'Expired'
    WHERE end_date < ? AND status IN ('Active', 'Expiring Soon')
  `).run(today);

  const expiringContracts = db.prepare(`
    SELECT c.id, c.contract_code, c.title, c.end_date, c.expiry_notified,
           comp.user_id AS company_user_id, comp.company_name,
           v.user_id AS vendor_user_id, v.vendor_name
    FROM contracts c
    JOIN companies comp ON comp.id = c.company_id
    JOIN vendors v ON v.id = c.vendor_id
    WHERE c.end_date >= ? AND c.end_date <= ? AND c.status IN ('Active', 'Expiring Soon')
  `).all(today, in7Days) as Array<{
    id: number;
    contract_code: string;
    title: string;
    end_date: string;
    expiry_notified: number;
    company_user_id: number;
    company_name: string;
    vendor_user_id: number | null;
    vendor_name: string;
  }>;

  for (const con of expiringContracts) {
    db.prepare(`UPDATE contracts SET status = 'Expiring Soon' WHERE id = ?`).run(con.id);
    if (!con.expiry_notified) {
      db.prepare(`UPDATE contracts SET expiry_notified = 1 WHERE id = ?`).run(con.id);
      await notifyUser({
        userId: con.company_user_id,
        title: `Contract Expiring Soon (${con.contract_code})`,
        message: `${con.title} with ${con.vendor_name} expires on ${con.end_date}.`,
        eventType: 'contract_expiring',
        linkTab: 'contracts',
        emailSubject: `[VendorPulse] Contract Expiring Soon: ${con.contract_code}`,
        emailHeadline: `Contract ${con.contract_code} expires on ${con.end_date}`,
        emailBody: `Your contract "${con.title}" with vendor ${con.vendor_name} is approaching expiration on ${con.end_date}. Please review renewal or settlement steps in VendorPulse.`,
      });
      await notifyUser({
        userId: con.vendor_user_id,
        title: `Contract Expiring Soon (${con.contract_code})`,
        message: `${con.title} with ${con.company_name} expires on ${con.end_date}.`,
        eventType: 'contract_expiring',
        linkTab: 'contracts',
        emailSubject: `[VendorPulse] Contract Expiring Soon: ${con.contract_code}`,
        emailHeadline: `Contract ${con.contract_code} expires on ${con.end_date}`,
        emailBody: `Your contract "${con.title}" with ${con.company_name} expires on ${con.end_date}. Please coordinate final deliverables or renewal.`,
      });
    }
  }

  const expiringDocs = db.prepare(`
    SELECT cd.id, cd.document_name, cd.expiry_date, cd.expiry_notified, v.user_id AS vendor_user_id, v.id AS vendor_id
    FROM compliance_documents cd
    JOIN vendors v ON v.id = cd.vendor_id
    WHERE cd.expiry_date <= ? AND cd.expiry_notified = 0
  `).all(in14Days) as Array<{
    id: number;
    document_name: string;
    expiry_date: string;
    expiry_notified: number;
    vendor_user_id: number | null;
    vendor_id: number;
  }>;

  for (const doc of expiringDocs) {
    db.prepare(`UPDATE compliance_documents SET expiry_notified = 1 WHERE id = ?`).run(doc.id);
    const isExpired = doc.expiry_date < today;
    await notifyUser({
      userId: doc.vendor_user_id,
      title: isExpired ? `Compliance Document Expired` : `Compliance Document Expiring Soon`,
      message: `${doc.document_name} ${isExpired ? 'expired on' : 'expires on'} ${doc.expiry_date}.`,
      eventType: 'compliance_expiring',
      linkTab: 'compliance',
      emailSubject: `[VendorPulse] Compliance Document ${isExpired ? 'Expired' : 'Expiring Soon'}`,
      emailHeadline: `${doc.document_name} requires attention`,
      emailBody: `Your compliance document "${doc.document_name}" ${isExpired ? 'expired on' : 'will expire on'} ${doc.expiry_date}. Upload a renewed document to prevent risk score penalties.`,
    });
    recalculateVendorRisk(doc.vendor_id, {
      triggerEvent: isExpired ? `Compliance Expired: ${doc.document_name}` : `Compliance Expiring Soon: ${doc.document_name}`,
    });
  }
}

function buildUserContext(userId: number) {
  const user = db.prepare(`
    SELECT id, email, role, full_name, email_verified, is_demo, created_at
    FROM users WHERE id = ?
  `).get(userId) as
    | { id: number; email: string; role: 'company' | 'vendor'; full_name: string; email_verified: number; is_demo: number; created_at: string }
    | undefined;
  if (!user) return null;

  const companyProfile =
    user.role === 'company'
      ? db.prepare('SELECT * FROM companies WHERE user_id = ?').get(user.id)
      : null;
  const vendorProfile =
    user.role === 'vendor'
      ? db.prepare(`
          SELECT v.*, vra.risk_score, vra.risk_category, vra.explanation
          FROM vendors v
          LEFT JOIN vendor_risk_assessments vra ON vra.vendor_id = v.id
          WHERE v.user_id = ?
        `).get(user.id)
      : null;

  return {
    user,
    companyProfile,
    vendorProfile,
    emailStatus: getEmailConfigStatus(),
  };
}

function getActorCompanyId(authUser: NonNullable<AuthenticatedRequest['authUser']>): number | null {
  return authUser.company_id ?? null;
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', email: getEmailConfigStatus() });
  });

  router.get('/email-status', (_req, res) => {
    res.json(getEmailConfigStatus());
  });

  // ==================== AUTH ROUTES (WITH RATE LIMITING, PASSWORD POLICY, SESSIONS & AUDIT LOGS) ====================
  router.post('/auth/register', async (req, res) => {
    try {
      const rateCheck = checkAuthRateLimit('register', req);
      if (!rateCheck.allowed) {
        res.status(429).json({
          error: `Too many registration attempts. Please try again in ${Math.ceil(rateCheck.retryAfterSeconds / 60)} minute(s).`,
          retryAfterSeconds: rateCheck.retryAfterSeconds,
        });
        return;
      }

      const {
        email,
        password,
        role,
        fullName,
        organizationName,
        category,
        phone,
        location,
        description,
      } = req.body || {};

      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanName = String(fullName || '').trim();
      const cleanOrg = String(organizationName || '').trim();
      const cleanPassword = String(password || '');

      if (!isValidEmail(cleanEmail)) {
        recordAuthAttemptFailure('register', req, cleanEmail);
        res.status(400).json({ error: 'Please provide a valid email address.' });
        return;
      }
      const pwCheck = validatePasswordStrength(cleanPassword);
      if (!pwCheck.valid) {
        recordAuthAttemptFailure('register', req, cleanEmail);
        res.status(400).json({
          error: `Password must include ${pwCheck.errors.join(', ')}.`,
        });
        return;
      }
      if (role !== 'company' && role !== 'vendor') {
        res.status(400).json({ error: 'Account role must be company or vendor.' });
        return;
      }
      if (!cleanName || !cleanOrg) {
        res.status(400).json({ error: 'Full name and business/company name are required.' });
        return;
      }

      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
      if (existing) {
        recordAuthAttemptFailure('register', req, cleanEmail);
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const passwordHash = hashPassword(cleanPassword);
      const otp = generateOtp();
      const expiresAt = addMinutesIso(30);
      const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

      const tx = db.transaction(() => {
        const uRes = db.prepare(`
          INSERT INTO users (email, password_hash, role, full_name, email_verified, is_demo)
          VALUES (?, ?, ?, ?, 0, 0)
        `).run(cleanEmail, passwordHash, role, cleanName);
        const userId = Number(uRes.lastInsertRowid);

        let companyId: number | null = null;
        let vendorId: number | null = null;

        if (role === 'company') {
          const cRes = db.prepare(`
            INSERT INTO companies (user_id, company_name, industry, phone, address, description, contact_email, is_demo)
            VALUES (?, ?, ?, ?, ?, ?, ?, 0)
          `).run(
            userId,
            cleanOrg,
            String(category || 'Enterprise Operations').trim(),
            String(phone || '').trim(),
            String(location || '').trim(),
            String(description || '').trim(),
            cleanEmail
          );
          companyId = Number(cRes.lastInsertRowid);
        } else {
          const vRes = db.prepare(`
            INSERT INTO vendors (user_id, vendor_name, business_category, services_offered, contact_name, contact_email, phone, location, years_experience, description, is_demo)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
          `).run(
            userId,
            cleanOrg,
            String(category || 'Cybersecurity & Cloud').trim(),
            String(category || 'Consulting & Delivery').trim(),
            cleanName,
            cleanEmail,
            String(phone || '').trim(),
            String(location || '').trim(),
            1,
            String(description || '').trim()
          );
          vendorId = Number(vRes.lastInsertRowid);
          recalculateVendorRisk(vendorId, { triggerEvent: 'New Vendor Account Registered' });
        }

        db.prepare(`
          INSERT INTO auth_tokens (user_id, token_type, otp_code, token_hash, expires_at)
          VALUES (?, 'verify_email', ?, ?, ?)
        `).run(userId, otp, hashToken(otp), expiresAt);

        recordAuditLog({
          actorUserId: userId,
          actorEmail: cleanEmail,
          actorRole: role,
          organizationCompanyId: companyId,
          actionType: 'USER_REGISTERED',
          entityType: 'user',
          entityId: userId,
          description: `New ${role} account registered for ${cleanOrg} (pending email OTP verification).`,
          ipAddress,
          userAgent,
          metadata: { organizationName: cleanOrg, vendorId, companyId },
        });

        return userId;
      });

      tx();
      resetAuthRateLimit('register', req, cleanEmail);

      const emailRes = await sendVendorPulseEmail({
        to: cleanEmail,
        subject: 'Verify your VendorPulse email address',
        eventLabel: 'Account Verification',
        headline: `Welcome to VendorPulse, ${cleanName}`,
        bodyText: `Enter the 6-digit verification code below to activate your ${role} account. This code expires in 30 minutes.`,
        highlightBox: otp,
      });

      res.status(201).json({
        message: emailRes.delivered
          ? `Account created. Verification code sent to ${cleanEmail}.`
          : 'Account created, awaiting email verification. SMTP email delivery is not configured yet.',
        email: cleanEmail,
        requiresVerification: true,
        emailDelivery: emailRes,
        emailConfig: getEmailConfigStatus(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
    }
  });

  router.post('/auth/verify-email', (req, res) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    const cleanOtp = String(req.body?.otp || '').trim();
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    const rateCheck = checkAuthRateLimit('verify_email', req, cleanEmail);
    if (!rateCheck.allowed) {
      res.status(429).json({
        error: `Too many failed verification attempts. Account verification temporarily locked for ${Math.ceil(rateCheck.retryAfterSeconds / 60)} minute(s).`,
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      });
      return;
    }

    if (!cleanEmail || !cleanOtp) {
      res.status(400).json({ error: 'Email and 6-digit verification code are required.' });
      return;
    }

    const user = db.prepare('SELECT id, role, email_verified FROM users WHERE email = ?').get(cleanEmail) as
      | { id: number; role: 'company' | 'vendor'; email_verified: number }
      | undefined;

    if (!user) {
      recordAuthAttemptFailure('verify_email', req, cleanEmail);
      recordAuditLog({
        actorEmail: cleanEmail,
        actorRole: 'anonymous',
        actionType: 'OTP_VERIFICATION_FAILED',
        entityType: 'auth',
        description: `Failed email verification attempt for unrecognized email ${cleanEmail}.`,
        ipAddress,
        userAgent,
      });
      res.status(400).json({ error: 'Invalid or expired verification code.' });
      return;
    }

    const tokenRow = db.prepare(`
      SELECT id, token_hash, expires_at
      FROM auth_tokens
      WHERE user_id = ? AND token_type = 'verify_email' AND used = 0
      ORDER BY id DESC LIMIT 1
    `).get(user.id) as { id: number; token_hash: string; expires_at: string } | undefined;

    if (!tokenRow || new Date(tokenRow.expires_at).getTime() < Date.now() || hashToken(cleanOtp) !== tokenRow.token_hash) {
      const failRes = recordAuthAttemptFailure('verify_email', req, cleanEmail);
      const comp = user.role === 'company' ? (db.prepare('SELECT id FROM companies WHERE user_id = ?').get(user.id) as { id: number } | undefined) : undefined;
      recordAuditLog({
        actorUserId: user.id,
        actorEmail: cleanEmail,
        actorRole: user.role,
        organizationCompanyId: comp?.id ?? null,
        actionType: 'OTP_VERIFICATION_FAILED',
        entityType: 'auth',
        entityId: user.id,
        description: `Failed email OTP verification attempt (${failRes.locked ? '15-minute lockout triggered' : 'invalid or expired code'}).`,
        ipAddress,
        userAgent,
      });
      if (failRes.locked) {
        res.status(429).json({
          error: 'Too many failed verification attempts. Locked for 15 minutes.',
          retryAfterSeconds: failRes.retryAfterSeconds,
        });
        return;
      }
      res.status(400).json({ error: 'Invalid or expired verification code.' });
      return;
    }

    const comp = user.role === 'company' ? (db.prepare('SELECT id FROM companies WHERE user_id = ?').get(user.id) as { id: number } | undefined) : undefined;
    let sessionToken = '';

    db.transaction(() => {
      db.prepare(`UPDATE auth_tokens SET used = 1 WHERE id = ?`).run(tokenRow.id);
      db.prepare(`UPDATE users SET email_verified = 1 WHERE id = ?`).run(user.id);
      const sess = createPersistedSession(req, res, { id: user.id, role: user.role });
      sessionToken = sess.token;

      recordAuditLog({
        actorUserId: user.id,
        actorEmail: cleanEmail,
        actorRole: user.role,
        organizationCompanyId: comp?.id ?? null,
        actionType: 'EMAIL_VERIFIED',
        entityType: 'user',
        entityId: user.id,
        description: `Account email verified via OTP and initial session created.`,
        ipAddress,
        userAgent,
        sessionRef: sess.sessionRef,
      });
    })();

    resetAuthRateLimit('verify_email', req, cleanEmail);

    res.json({
      message: 'Email verified successfully.',
      token: sessionToken,
      ...buildUserContext(user.id),
    });
  });

  router.post('/auth/resend-verification', async (req, res) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    const rateCheck = checkAuthRateLimit('resend_verification', req, cleanEmail);
    if (!rateCheck.allowed) {
      res.status(429).json({
        error: `Too many resend attempts. Please wait ${Math.ceil(rateCheck.retryAfterSeconds / 60)} minute(s).`,
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      });
      return;
    }
    recordAuthAttemptFailure('resend_verification', req, cleanEmail);

    const user = db.prepare('SELECT id, full_name, role, email_verified FROM users WHERE email = ?').get(cleanEmail) as
      | { id: number; full_name: string; role: string; email_verified: number }
      | undefined;

    if (!user) {
      res.status(404).json({ error: 'No account found with that email.' });
      return;
    }
    if (user.email_verified) {
      res.status(400).json({ error: 'This email is already verified. You can log in now.' });
      return;
    }

    const otp = generateOtp();
    db.prepare(`UPDATE auth_tokens SET used = 1 WHERE user_id = ? AND token_type = 'verify_email' AND used = 0`).run(user.id);
    db.prepare(`
      INSERT INTO auth_tokens (user_id, token_type, otp_code, token_hash, expires_at)
      VALUES (?, 'verify_email', ?, ?, ?)
    `).run(user.id, otp, hashToken(otp), addMinutesIso(30));

    const emailRes = await sendVendorPulseEmail({
      to: cleanEmail,
      subject: 'Your new VendorPulse verification code',
      eventLabel: 'Account Verification',
      headline: `Verification code for ${user.full_name}`,
      bodyText: 'Use this new 6-digit verification code to activate your VendorPulse account. It expires in 30 minutes.',
      highlightBox: otp,
    });

    res.json({
      message: emailRes.delivered ? `A new verification code was sent to ${cleanEmail}.` : emailRes.message,
      emailDelivery: emailRes,
      emailConfig: getEmailConfigStatus(),
    });
  });

  router.post('/auth/login', async (req, res) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    const cleanPassword = String(req.body?.password || '');
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    const rateCheck = checkAuthRateLimit('login', req, cleanEmail);
    if (!rateCheck.allowed) {
      recordAuditLog({
        actorEmail: cleanEmail,
        actorRole: 'anonymous',
        actionType: 'LOGIN_RATE_LIMITED',
        entityType: 'auth',
        description: `Blocked login attempt during 15-minute rate-limit lockout for ${cleanEmail || 'unknown email'}.`,
        ipAddress,
        userAgent,
      });
      res.status(429).json({
        error: `Too many failed login attempts. Try again in ${Math.ceil(rateCheck.retryAfterSeconds / 60)} minute(s).`,
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      });
      return;
    }

    if (!cleanEmail || !cleanPassword) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const user = db.prepare('SELECT id, email, password_hash, role, email_verified FROM users WHERE email = ?').get(cleanEmail) as
      | { id: number; email: string; password_hash: string; role: 'company' | 'vendor'; email_verified: number }
      | undefined;

    if (!user || !verifyPassword(cleanPassword, user.password_hash)) {
      const failRes = recordAuthAttemptFailure('login', req, cleanEmail);
      const comp =
        user?.role === 'company'
          ? (db.prepare('SELECT id FROM companies WHERE user_id = ?').get(user.id) as { id: number } | undefined)
          : undefined;
      recordAuditLog({
        actorUserId: user?.id ?? null,
        actorEmail: cleanEmail,
        actorRole: user?.role ?? 'anonymous',
        organizationCompanyId: comp?.id ?? null,
        actionType: 'LOGIN_FAILED',
        entityType: 'auth',
        entityId: user?.id ?? '',
        description: `Failed login attempt for ${cleanEmail}${failRes.locked ? ' (15-minute lockout applied)' : ''}.`,
        ipAddress,
        userAgent,
      });
      if (failRes.locked) {
        res.status(429).json({
          error: 'Maximum failed login attempts reached. Account sign-in from this client is locked for 15 minutes.',
          retryAfterSeconds: failRes.retryAfterSeconds,
        });
        return;
      }
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (!user.email_verified) {
      res.status(403).json({
        error: 'Your email address is not verified yet. Please verify your email before logging in.',
        requiresVerification: true,
        email: user.email,
        emailConfig: getEmailConfigStatus(),
      });
      return;
    }

    resetAuthRateLimit('login', req, cleanEmail);
    await runAutomatedExpiryChecks();

    const comp =
      user.role === 'company'
        ? (db.prepare('SELECT id FROM companies WHERE user_id = ?').get(user.id) as { id: number } | undefined)
        : undefined;

    let sessionToken = '';
    db.transaction(() => {
      const sess = createPersistedSession(req, res, { id: user.id, role: user.role });
      sessionToken = sess.token;
      recordAuditLog({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        organizationCompanyId: comp?.id ?? null,
        actionType: 'LOGIN_SUCCESS',
        entityType: 'session',
        entityId: sess.sessionRef,
        description: `User signed in successfully.`,
        ipAddress,
        userAgent,
        sessionRef: sess.sessionRef,
      });
    })();

    res.json({
      token: sessionToken,
      ...buildUserContext(user.id),
    });
  });

  router.post('/auth/forgot-password', async (req, res) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    const rateCheck = checkAuthRateLimit('forgot_password', req, cleanEmail);
    if (!rateCheck.allowed) {
      res.status(429).json({
        error: `Too many password reset requests. Please wait ${Math.ceil(rateCheck.retryAfterSeconds / 60)} minute(s).`,
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      });
      return;
    }

    if (!isValidEmail(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    recordAuthAttemptFailure('forgot_password', req, cleanEmail);

    const user = db.prepare('SELECT id, full_name, role FROM users WHERE email = ?').get(cleanEmail) as
      | { id: number; full_name: string; role: 'company' | 'vendor' }
      | undefined;

    if (!user) {
      res.json({
        message: 'If an account matches that email, a password reset code has been processed.',
        emailConfig: getEmailConfigStatus(),
      });
      return;
    }

    const otp = generateOtp();
    db.prepare(`UPDATE auth_tokens SET used = 1 WHERE user_id = ? AND token_type = 'reset_password' AND used = 0`).run(user.id);
    db.prepare(`
      INSERT INTO auth_tokens (user_id, token_type, otp_code, token_hash, expires_at)
      VALUES (?, 'reset_password', ?, ?, ?)
    `).run(user.id, otp, hashToken(otp), addMinutesIso(15));

    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);
    const comp = user.role === 'company' ? (db.prepare('SELECT id FROM companies WHERE user_id = ?').get(user.id) as { id: number } | undefined) : undefined;
    recordAuditLog({
      actorUserId: user.id,
      actorEmail: cleanEmail,
      actorRole: user.role,
      organizationCompanyId: comp?.id ?? null,
      actionType: 'PASSWORD_RESET_REQUESTED',
      entityType: 'user',
      entityId: user.id,
      description: `Password reset OTP requested for ${cleanEmail}.`,
      ipAddress,
      userAgent,
    });

    const emailRes = await sendVendorPulseEmail({
      to: cleanEmail,
      subject: 'VendorPulse Password Reset Code',
      eventLabel: 'Password Reset',
      headline: `Reset your VendorPulse password`,
      bodyText: `Hello ${user.full_name}, use the 6-digit code below to set a new password. This code expires in 15 minutes.`,
      highlightBox: otp,
    });

    res.json({
      message: emailRes.delivered
        ? `Password reset code sent to ${cleanEmail}.`
        : emailRes.message,
      emailDelivery: emailRes,
      emailConfig: getEmailConfigStatus(),
    });
  });

  router.post('/auth/reset-password', (req, res) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    const cleanOtp = String(req.body?.otp || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    const rateCheck = checkAuthRateLimit('reset_password', req, cleanEmail);
    if (!rateCheck.allowed) {
      res.status(429).json({
        error: `Too many failed password reset attempts. Please wait ${Math.ceil(rateCheck.retryAfterSeconds / 60)} minute(s).`,
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      });
      return;
    }

    if (!cleanEmail || !cleanOtp) {
      res.status(400).json({ error: 'Email and 6-digit reset code are required.' });
      return;
    }

    const pwCheck = validatePasswordStrength(newPassword);
    if (!pwCheck.valid) {
      res.status(400).json({
        error: `New password must include ${pwCheck.errors.join(', ')}.`,
      });
      return;
    }

    const user = db.prepare('SELECT id, role FROM users WHERE email = ?').get(cleanEmail) as
      | { id: number; role: 'company' | 'vendor' }
      | undefined;
    if (!user) {
      recordAuthAttemptFailure('reset_password', req, cleanEmail);
      res.status(400).json({ error: 'Invalid or expired reset code.' });
      return;
    }

    const tokenRow = db.prepare(`
      SELECT id, token_hash, expires_at
      FROM auth_tokens
      WHERE user_id = ? AND token_type = 'reset_password' AND used = 0
      ORDER BY id DESC LIMIT 1
    `).get(user.id) as { id: number; token_hash: string; expires_at: string } | undefined;

    if (!tokenRow || new Date(tokenRow.expires_at).getTime() < Date.now() || hashToken(cleanOtp) !== tokenRow.token_hash) {
      const failRes = recordAuthAttemptFailure('reset_password', req, cleanEmail);
      res.status(failRes.locked ? 429 : 400).json({
        error: failRes.locked
          ? 'Too many failed reset attempts. Locked for 15 minutes.'
          : 'Reset code is invalid or has expired.',
        retryAfterSeconds: failRes.retryAfterSeconds || undefined,
      });
      return;
    }

    const comp = user.role === 'company' ? (db.prepare('SELECT id FROM companies WHERE user_id = ?').get(user.id) as { id: number } | undefined) : undefined;

    db.transaction(() => {
      db.prepare(`UPDATE auth_tokens SET used = 1 WHERE id = ?`).run(tokenRow.id);
      db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(hashPassword(newPassword), user.id);
      const revokedCount = revokeAllUserSessions(user.id, 'password_reset');

      recordAuditLog({
        actorUserId: user.id,
        actorEmail: cleanEmail,
        actorRole: user.role,
        organizationCompanyId: comp?.id ?? null,
        actionType: 'PASSWORD_RESET_COMPLETED',
        entityType: 'user',
        entityId: user.id,
        description: `Password reset via OTP and ${revokedCount} active session(s) revoked.`,
        ipAddress,
        userAgent,
      });
    })();

    resetAuthRateLimit('reset_password', req, cleanEmail);
    res.json({ message: 'Password updated successfully. All active sessions have been signed out.' });
  });

  router.post('/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
    const { currentPassword, newPassword } = req.body || {};
    const authUser = req.authUser!;
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    if (!currentPassword || !newPassword) {
      res.status(400).json({ error: 'Current password and new password are required.' });
      return;
    }

    const pwCheck = validatePasswordStrength(String(newPassword));
    if (!pwCheck.valid) {
      res.status(400).json({
        error: `New password must include ${pwCheck.errors.join(', ')}.`,
      });
      return;
    }

    const userRow = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(authUser.id) as { password_hash: string };
    if (!verifyPassword(String(currentPassword), userRow.password_hash)) {
      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: getActorCompanyId(authUser),
        actionType: 'PASSWORD_CHANGE_FAILED',
        entityType: 'user',
        entityId: authUser.id,
        description: `Password change rejected due to incorrect current password.`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
      });
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    let freshToken = '';
    db.transaction(() => {
      db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(hashPassword(String(newPassword)), authUser.id);
      const revokedCount = revokeAllUserSessions(authUser.id, 'password_changed');
      const freshSess = createPersistedSession(req, res, { id: authUser.id, role: authUser.role });
      freshToken = freshSess.token;

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: getActorCompanyId(authUser),
        actionType: 'PASSWORD_CHANGED',
        entityType: 'user',
        entityId: authUser.id,
        description: `Password changed; ${revokedCount} prior session(s) invalidated and fresh session issued.`,
        ipAddress,
        userAgent,
        sessionRef: freshSess.sessionRef,
      });
    })();

    res.json({
      message: 'Password changed successfully. All other active sessions have been revoked.',
      token: freshToken,
    });
  });

  router.post('/auth/logout', (req, res) => {
    const { user } = validateActiveSessionFromRequest(req);
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);
    if (user) {
      db.transaction(() => {
        revokeSessionByHash(user.session_id_hash, 'logout');
        recordAuditLog({
          actorUserId: user.id,
          actorEmail: user.email,
          actorRole: user.role,
          organizationCompanyId: user.company_id,
          actionType: 'LOGOUT',
          entityType: 'session',
          entityId: user.session_ref,
          description: `User logged out of current session.`,
          ipAddress,
          userAgent,
          sessionRef: user.session_ref,
        });
      })();
    }
    clearSessionCookie(req, res);
    res.json({ message: 'Logged out.' });
  });

  router.post('/auth/logout-all', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);
    let revokedCount = 0;

    db.transaction(() => {
      revokedCount = revokeAllUserSessions(authUser.id, 'logout_all_sessions');
      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: getActorCompanyId(authUser),
        actionType: 'LOGOUT_ALL_SESSIONS',
        entityType: 'session',
        entityId: authUser.id,
        description: `User terminated all active sessions (${revokedCount} session(s) revoked).`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
      });
    })();

    clearSessionCookie(req, res);
    res.json({ message: `Signed out of all ${revokedCount} active session(s).`, revokedCount });
  });

  router.get('/auth/sessions', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const sessions = db.prepare(`
      SELECT substr(session_id_hash, 1, 12) AS session_ref,
             session_id_hash,
             ip_address,
             user_agent,
             created_at,
             last_seen_at,
             expires_at,
             revoked,
             revoked_reason
      FROM auth_sessions
      WHERE user_id = ?
      ORDER BY id DESC
      LIMIT 15
    `).all(authUser.id) as Array<Record<string, unknown>>;

    const formatted = sessions.map((s) => ({
      session_ref: s.session_ref,
      ip_address: s.ip_address,
      user_agent: s.user_agent,
      created_at: s.created_at,
      last_seen_at: s.last_seen_at,
      expires_at: s.expires_at,
      revoked: s.revoked,
      revoked_reason: s.revoked_reason,
      is_current: s.session_id_hash === authUser.session_id_hash,
    }));

    const recentSecurityEvents = db.prepare(`
      SELECT id, action_type, entity_type, description, ip_address, session_ref, created_at
      FROM audit_logs
      WHERE actor_user_id = ?
      ORDER BY id DESC
      LIMIT 10
    `).all(authUser.id);

    res.json({
      currentSessionRef: authUser.session_ref,
      activeCount: formatted.filter((s) => !s.revoked && new Date(String(s.expires_at)).getTime() > Date.now()).length,
      sessions: formatted,
      recentSecurityEvents,
    });
  });

  router.post('/auth/sessions/:sessionRef/revoke', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const targetPrefix = String(req.params.sessionRef || '').trim();
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    const row = db.prepare(`
      SELECT id, session_id_hash
      FROM auth_sessions
      WHERE user_id = ? AND substr(session_id_hash, 1, 12) = ? AND revoked = 0
    `).get(authUser.id, targetPrefix) as { id: number; session_id_hash: string } | undefined;

    if (!row) {
      res.status(404).json({ error: 'Active session not found.' });
      return;
    }

    db.transaction(() => {
      revokeSessionByHash(row.session_id_hash, 'manual_revocation');
      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: getActorCompanyId(authUser),
        actionType: 'SESSION_REVOKED',
        entityType: 'session',
        entityId: targetPrefix,
        description: `Manually revoked session ${targetPrefix}.`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
      });
    })();

    const revokedCurrent = row.session_id_hash === authUser.session_id_hash;
    if (revokedCurrent) clearSessionCookie(req, res);
    res.json({ message: 'Session revoked.', revokedCurrent });
  });

  router.get('/auth/me', (req, res) => {
    const { user, error } = validateActiveSessionFromRequest(req);
    if (!user) {
      res.status(401).json({ error: error || 'Not authenticated.' });
      return;
    }
    const ctx = buildUserContext(user.id);
    if (!ctx) {
      res.status(401).json({ error: 'Account unavailable.' });
      return;
    }
    res.json({ ...ctx, sessionRef: user.session_ref });
  });

  // ==================== PROFILE UPDATES ====================
  router.put('/profile/company', requireAuth, requireRole('company'), (req: AuthenticatedRequest, res) => {
    const { company_name, industry, website, phone, address, description, full_name } = req.body || {};
    if (!String(company_name || '').trim()) {
      res.status(400).json({ error: 'Company name is required.' });
      return;
    }
    const authUser = req.authUser!;
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    db.transaction(() => {
      db.prepare(`
        UPDATE companies
        SET company_name = ?, industry = ?, website = ?, phone = ?, address = ?, description = ?
        WHERE id = ?
      `).run(
        String(company_name).trim(),
        String(industry || 'Enterprise Operations').trim(),
        String(website || '').trim(),
        String(phone || '').trim(),
        String(address || '').trim(),
        String(description || '').trim(),
        authUser.company_id
      );
      if (String(full_name || '').trim()) {
        db.prepare(`UPDATE users SET full_name = ? WHERE id = ?`).run(String(full_name).trim(), authUser.id);
      }
      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: authUser.company_id,
        actionType: 'COMPANY_PROFILE_UPDATED',
        entityType: 'company',
        entityId: authUser.company_id,
        description: `Updated company profile for ${String(company_name).trim()}.`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
      });
    })();

    res.json(buildUserContext(authUser.id));
  });

  router.put('/profile/vendor', requireAuth, requireRole('vendor'), (req: AuthenticatedRequest, res) => {
    const {
      vendor_name,
      business_category,
      services_offered,
      contact_name,
      phone,
      location,
      years_experience,
      description,
    } = req.body || {};
    if (!String(vendor_name || '').trim()) {
      res.status(400).json({ error: 'Vendor name is required.' });
      return;
    }
    const authUser = req.authUser!;
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    db.transaction(() => {
      db.prepare(`
        UPDATE vendors
        SET vendor_name = ?, business_category = ?, services_offered = ?, contact_name = ?,
            phone = ?, location = ?, years_experience = ?, description = ?
        WHERE id = ?
      `).run(
        String(vendor_name).trim(),
        String(business_category || 'Consulting').trim(),
        String(services_offered || '').trim(),
        String(contact_name || authUser.full_name).trim(),
        String(phone || '').trim(),
        String(location || '').trim(),
        Math.max(0, Number(years_experience || 1)),
        String(description || '').trim(),
        authUser.vendor_id
      );
      if (String(contact_name || '').trim()) {
        db.prepare(`UPDATE users SET full_name = ? WHERE id = ?`).run(String(contact_name).trim(), authUser.id);
      }
      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        actionType: 'VENDOR_PROFILE_UPDATED',
        entityType: 'vendor',
        entityId: authUser.vendor_id,
        description: `Vendor updated own profile (${String(vendor_name).trim()}).`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { vendorId: authUser.vendor_id },
      });
    })();

    res.json(buildUserContext(authUser.id));
  });

  // ==================== DASHBOARDS ====================
  router.get('/dashboard/company', requireAuth, requireRole('company'), async (req: AuthenticatedRequest, res) => {
    await runAutomatedExpiryChecks();
    const companyId = req.authUser!.company_id!;
    const today = new Date().toISOString().slice(0, 10);
    const in14Days = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

    const vendorRiskSummary = db.prepare(`
      SELECT
        COUNT(*) AS total_vendors,
        SUM(CASE WHEN COALESCE(vra.risk_category, 'Low Risk') = 'High Risk' THEN 1 ELSE 0 END) AS high_risk_vendors,
        COALESCE(AVG(COALESCE(vra.risk_score, 0)), 0) AS avg_risk_score
      FROM vendors v
      LEFT JOIN vendor_risk_assessments vra ON vra.vendor_id = v.id
      WHERE v.created_by_company_id IS NULL OR v.created_by_company_id = ?
    `).get(companyId) as { total_vendors: number; high_risk_vendors: number | null; avg_risk_score: number };

    const totalVendors = vendorRiskSummary?.total_vendors || 0;

    const projectStats = db.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status IN ('Not Started', 'In Progress', 'Delayed') THEN 1 ELSE 0 END) AS active,
        SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN status = 'Delayed' THEN 1 ELSE 0 END) AS delayed,
        SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END) AS in_progress,
        SUM(CASE WHEN status = 'Not Started' THEN 1 ELSE 0 END) AS not_started
      FROM projects WHERE company_id = ?
    `).get(companyId) as Record<string, number>;

    const overdueMilestonesCount = (db.prepare(`
      SELECT COUNT(*) AS c
      FROM project_milestones pm
      JOIN projects p ON p.id = pm.project_id
      WHERE p.company_id = ?
        AND pm.is_completed = 0
        AND pm.due_date < ?
        AND p.status != 'Completed'
    `).get(companyId, today) as { c: number }).c;

    const expiringComplianceCount = (db.prepare(`
      SELECT COUNT(*) AS c
      FROM compliance_documents cd
      JOIN vendors v ON v.id = cd.vendor_id
      WHERE (v.created_by_company_id IS NULL OR v.created_by_company_id = ?)
        AND cd.expiry_date <= ?
    `).get(companyId, in14Days) as { c: number }).c;

    const pendingApps = (db.prepare(`
      SELECT COUNT(*) AS c
      FROM work_applications wa
      JOIN work_opportunities wo ON wo.id = wa.opportunity_id
      WHERE wo.company_id = ? AND wa.status = 'Pending'
    `).get(companyId) as { c: number }).c;

    const contractSummary = db.prepare(`
      SELECT
        COUNT(*) AS total_contracts,
        SUM(CASE WHEN status IN ('Active', 'Expiring Soon') THEN 1 ELSE 0 END) AS active_contracts,
        SUM(CASE WHEN status = 'Expiring Soon' THEN 1 ELSE 0 END) AS expiring_soon,
        COALESCE(SUM(total_amount), 0) AS total_contract_value
      FROM contracts WHERE company_id = ?
    `).get(companyId) as { total_contracts: number; active_contracts: number | null; expiring_soon: number; total_contract_value: number };

    const totalPaid = (db.prepare(`
      SELECT COALESCE(SUM(amount), 0) AS total
      FROM payments WHERE company_id = ?
    `).get(companyId) as { total: number }).total;

    const outstandingPayments = Math.max(0, (contractSummary.total_contract_value || 0) - totalPaid);

    const riskDistribution = db.prepare(`
      SELECT COALESCE(vra.risk_category, 'Low Risk') AS category, COUNT(*) AS count
      FROM vendors v
      LEFT JOIN vendor_risk_assessments vra ON vra.vendor_id = v.id
      WHERE v.created_by_company_id IS NULL OR v.created_by_company_id = ?
      GROUP BY COALESCE(vra.risk_category, 'Low Risk')
    `).all(companyId) as Array<{ category: string; count: number }>;

    const avgVendorRating = db.prepare(`
      SELECT AVG(rating) AS avg_rating, COUNT(*) AS review_count
      FROM reviews WHERE company_id = ? AND reviewer_role = 'company'
    `).get(companyId) as { avg_rating: number | null; review_count: number };

    const ratingDistribution = db.prepare(`
      SELECT rating, COUNT(*) AS count
      FROM reviews WHERE company_id = ? AND reviewer_role = 'company'
      GROUP BY rating ORDER BY rating DESC
    `).all(companyId) as Array<{ rating: number; count: number }>;

    const paymentMonthly = db.prepare(`
      SELECT substr(payment_date, 1, 7) AS month, SUM(amount) AS paid
      FROM payments WHERE company_id = ?
      GROUP BY substr(payment_date, 1, 7)
      ORDER BY month ASC
    `).all(companyId) as Array<{ month: string; paid: number }>;

    const highRiskVendorsRaw = db.prepare(`
      SELECT v.id, v.vendor_name, v.business_category, vra.risk_score, vra.risk_category, vra.explanation, vra.factors_json, vra.updated_at
      FROM vendors v
      JOIN vendor_risk_assessments vra ON vra.vendor_id = v.id
      WHERE (v.created_by_company_id IS NULL OR v.created_by_company_id = ?)
        AND vra.risk_category IN ('High Risk', 'Medium Risk')
      ORDER BY vra.risk_score DESC LIMIT 5
    `).all(companyId) as Array<Record<string, unknown>>;

    const highRiskVendors = highRiskVendorsRaw.map((v) => {
      const dq = computeVendorDataQuality(Number(v.id), JSON.parse(String(v.factors_json || '[]')), {
        companyId,
        lastCalculatedAt: v.updated_at ? String(v.updated_at) : null,
      });
      return {
        id: v.id,
        vendor_name: v.vendor_name,
        business_category: v.business_category,
        risk_score: v.risk_score,
        risk_category: v.risk_category,
        explanation: v.explanation,
        dataCompletenessPercent: dq.dataCompletenessPercent,
        assessmentConfidence: dq.assessmentConfidence,
      };
    });

    const topVendors = db.prepare(`
      SELECT v.id, v.vendor_name, v.business_category,
             COALESCE(AVG(r.rating), 0) AS avg_rating,
             COUNT(DISTINCT r.id) AS review_count,
             vra.risk_score, vra.risk_category
      FROM vendors v
      LEFT JOIN reviews r ON r.vendor_id = v.id AND r.reviewer_role = 'company' AND r.company_id = ?
      LEFT JOIN vendor_risk_assessments vra ON vra.vendor_id = v.id
      WHERE v.created_by_company_id IS NULL OR v.created_by_company_id = ?
      GROUP BY v.id
      ORDER BY avg_rating DESC, vra.risk_score ASC LIMIT 5
    `).all(companyId, companyId);

    const recentActivities = db.prepare(`
      SELECT ph.id, ph.event_summary, ph.actor_name, ph.created_at, p.title AS project_title
      FROM project_history ph
      JOIN projects p ON p.id = ph.project_id
      WHERE p.company_id = ?
      ORDER BY ph.id DESC LIMIT 8
    `).all(companyId);

    const recentReviews = db.prepare(`
      SELECT r.*, v.vendor_name, p.title AS project_title
      FROM reviews r
      JOIN vendors v ON v.id = r.vendor_id
      JOIN projects p ON p.id = r.project_id
      WHERE r.company_id = ?
      ORDER BY r.id DESC LIMIT 5
    `).all(companyId);

    const recentIncidents = db.prepare(`
      SELECT i.id, i.title, i.severity, i.status, i.incident_date, v.vendor_name
      FROM incidents i
      JOIN vendors v ON v.id = i.vendor_id
      WHERE i.company_id = ?
      ORDER BY i.id DESC LIMIT 5
    `).all(companyId);

    const correctiveActionSummary = db.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status IN ('Pending', 'In Progress') THEN 1 ELSE 0 END) AS active,
        SUM(CASE WHEN status = 'Submitted for Review' THEN 1 ELSE 0 END) AS submitted_for_review,
        SUM(CASE WHEN status = 'Overdue' THEN 1 ELSE 0 END) AS overdue,
        SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed
      FROM corrective_actions WHERE company_id = ?
    `).get(companyId) as Record<string, number>;

    const riskTrendSeries = db.prepare(`
      SELECT substr(h.recorded_at, 1, 10) AS date,
             ROUND(AVG(h.risk_score), 1) AS avg_score,
             COUNT(*) AS events
      FROM vendor_risk_history h
      JOIN vendors v ON v.id = h.vendor_id
      WHERE v.created_by_company_id IS NULL OR v.created_by_company_id = ?
      GROUP BY substr(h.recorded_at, 1, 10)
      ORDER BY date ASC
      LIMIT 14
    `).all(companyId);

    const openIncidentsCount = (db.prepare(`SELECT COUNT(*) AS c FROM incidents WHERE company_id = ? AND status != 'Resolved'`).get(companyId) as { c: number }).c;

    res.json({
      metrics: {
        totalVendors,
        highRiskVendorsCount: vendorRiskSummary?.high_risk_vendors || 0,
        avgVendorRiskScore: Number((vendorRiskSummary?.avg_risk_score || 0).toFixed(1)),
        activeContractsCount: contractSummary?.active_contracts || 0,
        activeProjects: projectStats?.active || 0,
        completedProjects: projectStats?.completed || 0,
        delayedProjects: projectStats?.delayed || 0,
        overdueProjectsCount: projectStats?.delayed || 0,
        overdueMilestonesCount,
        expiringComplianceCount,
        pendingApplications: pendingApps,
        expiringContracts: contractSummary?.expiring_soon || 0,
        totalContractValue: contractSummary?.total_contract_value || 0,
        totalPaid,
        outstandingPayments,
        avgVendorRating: avgVendorRating?.avg_rating ? Number(avgVendorRating.avg_rating.toFixed(2)) : 0,
        totalVendorReviews: avgVendorRating?.review_count || 0,
        openIncidents: openIncidentsCount,
        openIncidentsCount,
        activeCorrectiveActions: (correctiveActionSummary?.active || 0) + (correctiveActionSummary?.submitted_for_review || 0) + (correctiveActionSummary?.overdue || 0),
        overdueCorrectiveActions: correctiveActionSummary?.overdue || 0,
      },
      projectStatusChart: [
        { name: 'In Progress', value: projectStats?.in_progress || 0 },
        { name: 'Completed', value: projectStats?.completed || 0 },
        { name: 'Delayed', value: projectStats?.delayed || 0 },
        { name: 'Not Started', value: projectStats?.not_started || 0 },
      ],
      riskDistribution,
      ratingDistribution,
      paymentAnalytics: {
        paid: totalPaid,
        outstanding: outstandingPayments,
        monthly: paymentMonthly,
      },
      highRiskVendors,
      topVendors,
      recentActivities,
      recentReviews,
      recentIncidents,
      correctiveActionSummary,
      riskTrendSeries,
    });
  });

  router.get('/dashboard/vendor', requireAuth, requireRole('vendor'), async (req: AuthenticatedRequest, res) => {
    await runAutomatedExpiryChecks();
    const vendorId = req.authUser!.vendor_id!;
    const userId = req.authUser!.id;
    const today = new Date().toISOString().slice(0, 10);
    const in14Days = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

    const openOpportunities = (db.prepare(`SELECT COUNT(*) AS c FROM work_opportunities WHERE status = 'Open'`).get() as { c: number }).c;

    const appStats = db.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN status = 'Approved' THEN 1 ELSE 0 END) AS approved,
        SUM(CASE WHEN status = 'Rejected' THEN 1 ELSE 0 END) AS rejected
      FROM work_applications WHERE vendor_id = ?
    `).get(vendorId) as Record<string, number>;

    const projectStats = db.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status IN ('Not Started', 'In Progress', 'Delayed') THEN 1 ELSE 0 END) AS active,
        SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN status = 'Delayed' THEN 1 ELSE 0 END) AS delayed
      FROM projects WHERE vendor_id = ?
    `).get(vendorId) as Record<string, number>;

    const contractSummary = db.prepare(`
      SELECT
        COUNT(*) AS total_contracts,
        SUM(CASE WHEN status IN ('Active', 'Expiring Soon') THEN 1 ELSE 0 END) AS current_contracts,
        SUM(CASE WHEN status = 'Expiring Soon' THEN 1 ELSE 0 END) AS expiring_soon,
        COALESCE(SUM(total_amount), 0) AS total_contract_value
      FROM contracts WHERE vendor_id = ?
    `).get(vendorId) as Record<string, number>;

    const paymentsReceived = (db.prepare(`
      SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE vendor_id = ?
    `).get(vendorId) as { total: number }).total;

    const outstandingPayments = Math.max(0, (contractSummary?.total_contract_value || 0) - paymentsReceived);

    const ratingSummary = db.prepare(`
      SELECT AVG(rating) AS avg_rating, COUNT(*) AS count
      FROM reviews WHERE vendor_id = ? AND reviewer_role = 'company'
    `).get(vendorId) as { avg_rating: number | null; count: number };

    const complianceSummary = db.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN expiry_date < ? THEN 1 ELSE 0 END) AS expired,
        SUM(CASE WHEN expiry_date >= ? AND expiry_date <= ? THEN 1 ELSE 0 END) AS expiring_soon,
        SUM(CASE WHEN expiry_date > ? THEN 1 ELSE 0 END) AS valid
      FROM compliance_documents WHERE vendor_id = ?
    `).get(today, today, in14Days, in14Days, vendorId) as Record<string, number>;

    const risk = recalculateVendorRisk(vendorId);

    const correctiveSummary = db.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END) AS in_progress,
        SUM(CASE WHEN status = 'Submitted for Review' THEN 1 ELSE 0 END) AS submitted,
        SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN status = 'Overdue' THEN 1 ELSE 0 END) AS overdue
      FROM corrective_actions WHERE vendor_id = ?
    `).get(vendorId) as Record<string, number>;

    const upcomingExpirations = db.prepare(`
      SELECT c.*, comp.company_name
      FROM contracts c
      JOIN companies comp ON comp.id = c.company_id
      WHERE c.vendor_id = ? AND c.status IN ('Active', 'Expiring Soon')
      ORDER BY c.end_date ASC LIMIT 5
    `).all(vendorId);

    const recentNotifications = db.prepare(`
      SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 6
    `).all(userId);

    const recentReviews = db.prepare(`
      SELECT r.*, comp.company_name, p.title AS project_title
      FROM reviews r
      JOIN companies comp ON comp.id = r.company_id
      JOIN projects p ON p.id = r.project_id
      WHERE r.vendor_id = ? AND r.reviewer_role = 'company'
      ORDER BY r.id DESC LIMIT 5
    `).all(vendorId);

    const riskTimeline = db.prepare(`
      SELECT risk_score, risk_category, score_delta, trigger_event, recorded_at, is_demo
      FROM vendor_risk_history
      WHERE vendor_id = ?
      ORDER BY id ASC LIMIT 12
    `).all(vendorId);

    res.json({
      metrics: {
        openOpportunities,
        submittedApplications: appStats?.total || 0,
        pendingApplications: appStats?.pending || 0,
        approvedApplications: appStats?.approved || 0,
        rejectedApplications: appStats?.rejected || 0,
        totalProjects: projectStats?.total || 0,
        activeProjects: projectStats?.active || 0,
        completedProjects: projectStats?.completed || 0,
        delayedProjects: projectStats?.delayed || 0,
        currentContracts: contractSummary?.current_contracts || 0,
        expiringContracts: contractSummary?.expiring_soon || 0,
        totalContractValue: contractSummary?.total_contract_value || 0,
        paymentsReceived,
        outstandingPayments,
        avgRating: ratingSummary?.avg_rating ? Number(ratingSummary.avg_rating.toFixed(2)) : 0,
        reviewCount: ratingSummary?.count || 0,
      },
      risk,
      complianceSummary,
      correctiveSummary,
      upcomingExpirations,
      recentNotifications,
      recentReviews,
      riskTimeline,
      applicationBreakdown: [
        { name: 'Approved', value: appStats?.approved || 0 },
        { name: 'Pending', value: appStats?.pending || 0 },
        { name: 'Rejected', value: appStats?.rejected || 0 },
      ],
    });
  });

  // ==================== VENDOR DIRECTORY, INTELLIGENCE, COMPARISON & REPORTS ====================
  function buildVendorIntelligenceData(vendorId: number, authUser: NonNullable<AuthenticatedRequest['authUser']>) {
    const today = new Date().toISOString().slice(0, 10);
    const in14Days = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

    const vendor = db.prepare(`
      SELECT v.*,
        COALESCE(vra.risk_score, 0) AS risk_score,
        COALESCE(vra.risk_category, 'Low Risk') AS risk_category,
        vra.explanation AS risk_explanation,
        vra.factors_json,
        vra.recommendations_json,
        vra.updated_at AS risk_updated_at
      FROM vendors v
      LEFT JOIN vendor_risk_assessments vra ON vra.vendor_id = v.id
      WHERE v.id = ?
    `).get(vendorId) as Record<string, unknown> | undefined;

    if (!vendor) return null;

    if (authUser.role === 'company') {
      if (!isVendorAccessibleToCompany({ created_by_company_id: vendor.created_by_company_id as number | null }, authUser.company_id)) {
        return { forbidden: true as const };
      }
    } else if (authUser.vendor_id !== vendorId) {
      return { forbidden: true as const };
    }

    const companyScopeId = authUser.role === 'company' ? authUser.company_id! : null;
    const factors = JSON.parse(String(vendor.factors_json || '[]'));
    const recommendations = JSON.parse(String(vendor.recommendations_json || '[]'));
    const dataQuality = computeVendorDataQuality(vendorId, factors, {
      companyId: companyScopeId,
      lastCalculatedAt: vendor.risk_updated_at ? String(vendor.risk_updated_at) : null,
    });

    const scopeWhere = companyScopeId ? 'AND company_id = ?' : '';
    const scopeParams = companyScopeId ? [vendorId, companyScopeId] : [vendorId];

    const reviews = db.prepare(`
      SELECT r.*, comp.company_name, p.title AS project_title, u.full_name AS reviewer_name
      FROM reviews r
      JOIN companies comp ON comp.id = r.company_id
      JOIN projects p ON p.id = r.project_id
      JOIN users u ON u.id = r.reviewer_user_id
      WHERE r.vendor_id = ? ${companyScopeId ? 'AND r.company_id = ?' : ''}
      ORDER BY r.id DESC
    `).all(...scopeParams);

    const complianceRaw = db.prepare(`
      SELECT id, vendor_id, document_name, category, upload_date, expiry_date, original_filename, notes,
             review_status, reviewed_by_company_id, review_notes, reviewed_at
      FROM compliance_documents WHERE vendor_id = ? ORDER BY expiry_date ASC
    `).all(vendorId) as Array<Record<string, unknown>>;

    const compliance = complianceRaw.map((doc) => {
      const exp = String(doc.expiry_date);
      const status = exp < today ? 'Expired' : exp <= in14Days ? 'Expiring Soon' : 'Valid';
      return { ...doc, status };
    });

    const projectsRaw = db.prepare(`
      SELECT p.*, comp.company_name
      FROM projects p
      JOIN companies comp ON comp.id = p.company_id
      WHERE p.vendor_id = ? ${companyScopeId ? 'AND p.company_id = ?' : ''}
      ORDER BY p.id DESC
    `).all(...scopeParams) as Array<Record<string, unknown>>;

    const projects = projectsRaw.map((p) => ({
      ...p,
      milestones: db.prepare('SELECT * FROM project_milestones WHERE project_id = ? ORDER BY due_date ASC, id ASC').all(p.id),
      history: db.prepare('SELECT * FROM project_history WHERE project_id = ? ORDER BY id DESC LIMIT 10').all(p.id),
    }));

    const incidents = db.prepare(`
      SELECT i.*, comp.company_name, p.title AS project_title
      FROM incidents i
      JOIN companies comp ON comp.id = i.company_id
      LEFT JOIN projects p ON p.id = i.project_id
      WHERE i.vendor_id = ? ${companyScopeId ? 'AND i.company_id = ?' : ''}
      ORDER BY i.id DESC
    `).all(...scopeParams);

    const contractsRaw = db.prepare(`
      SELECT c.*, comp.company_name, p.title AS project_title,
        COALESCE((SELECT SUM(pay.amount) FROM payments pay WHERE pay.contract_id = c.id), 0) AS total_paid
      FROM contracts c
      JOIN companies comp ON comp.id = c.company_id
      JOIN projects p ON p.id = c.project_id
      WHERE c.vendor_id = ? ${companyScopeId ? 'AND c.company_id = ?' : ''}
      ORDER BY c.id DESC
    `).all(...scopeParams) as Array<Record<string, unknown>>;

    const todayMs = Date.now();
    const contracts = contractsRaw.map((c) => {
      const totalAmount = Number(c.total_amount);
      const totalPaid = Number(c.total_paid);
      const outstanding = Math.max(0, totalAmount - totalPaid);
      const daysRemaining = Math.ceil((new Date(String(c.end_date)).getTime() - todayMs) / 86400000);
      const paymentStatus =
        totalPaid >= totalAmount && totalAmount > 0
          ? 'Fully Paid'
          : totalPaid > 0
          ? 'Partially Paid'
          : daysRemaining < 0
          ? 'Overdue'
          : 'Pending';
      return {
        ...c,
        total_paid: totalPaid,
        outstanding_amount: outstanding,
        days_remaining: daysRemaining,
        is_expiring_within_7_days: daysRemaining >= 0 && daysRemaining <= 7,
        payment_status: paymentStatus,
      };
    });

    const payments = db.prepare(`
      SELECT pay.*, c.contract_code, c.title AS contract_title, c.total_amount AS contract_total, comp.company_name
      FROM payments pay
      JOIN contracts c ON c.id = pay.contract_id
      JOIN companies comp ON comp.id = pay.company_id
      WHERE pay.vendor_id = ? ${companyScopeId ? 'AND pay.company_id = ?' : ''}
      ORDER BY pay.payment_date DESC, pay.id DESC
    `).all(...scopeParams);

    const correctiveRaw = db.prepare(`
      SELECT ca.*, comp.company_name
      FROM corrective_actions ca
      JOIN companies comp ON comp.id = ca.company_id
      WHERE ca.vendor_id = ? ${companyScopeId ? 'AND ca.company_id = ?' : ''}
      ORDER BY ca.id DESC
    `).all(...scopeParams) as Array<Record<string, unknown>>;

    const correctiveActions = correctiveRaw.map((ca) => ({
      ...ca,
      updates: db.prepare('SELECT * FROM corrective_action_updates WHERE action_id = ? ORDER BY id DESC').all(ca.id),
    }));

    const riskHistory = db.prepare(`
      SELECT id, risk_score, risk_category, previous_score, score_delta, trigger_event, factors_json, explanation, recorded_at, is_demo
      FROM vendor_risk_history WHERE vendor_id = ? ORDER BY recorded_at DESC, id DESC LIMIT 20
    `).all(vendorId).map((h: any) => ({
      ...h,
      factors: JSON.parse(String(h.factors_json || '[]')),
    }));

    const companyRatingStats = db.prepare(`
      SELECT AVG(rating) AS avg_rating, COUNT(*) AS review_count
      FROM reviews
      WHERE vendor_id = ? AND reviewer_role = 'company' ${scopeWhere}
    `).get(...scopeParams) as { avg_rating: number | null; review_count: number };

    return {
      vendor: {
        ...vendor,
        factors,
        recommendations,
        completed_projects: dataQuality.completedProjectsCount,
        active_projects: projectsRaw.filter((p) => p.status !== 'Completed').length,
        avg_rating: companyRatingStats?.avg_rating ? Number(companyRatingStats.avg_rating.toFixed(2)) : 0,
        review_count: companyRatingStats?.review_count || 0,
      },
      dataQuality,
      riskHistory,
      compliance,
      projects,
      incidents,
      contracts,
      payments,
      reviews,
      correctiveActions,
    };
  }

  router.get('/vendors', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const search = String(req.query.search || '').trim().toLowerCase();
    const category = String(req.query.category || '').trim();
    const riskLevel = String(req.query.risk || '').trim();
    const sort = String(req.query.sort || 'name').trim();

    const isCompany = authUser.role === 'company';
    const scopeId = isCompany ? authUser.company_id! : authUser.vendor_id!;

    let rows = db.prepare(`
      SELECT v.*,
        COALESCE(vra.risk_score, 0) AS risk_score,
        COALESCE(vra.risk_category, 'Low Risk') AS risk_category,
        vra.explanation AS risk_explanation,
        vra.factors_json,
        vra.recommendations_json,
        vra.updated_at AS risk_updated_at,
        (SELECT COUNT(*) FROM projects p WHERE p.vendor_id = v.id AND p.status = 'Completed' ${isCompany ? 'AND p.company_id = ?' : ''}) AS completed_projects,
        (SELECT COUNT(*) FROM projects p WHERE p.vendor_id = v.id AND p.status IN ('Not Started', 'In Progress', 'Delayed') ${isCompany ? 'AND p.company_id = ?' : ''}) AS active_projects,
        (SELECT COALESCE(AVG(r.rating), 0) FROM reviews r WHERE r.vendor_id = v.id AND r.reviewer_role = 'company' ${isCompany ? 'AND r.company_id = ?' : ''}) AS avg_rating,
        (SELECT COUNT(*) FROM reviews r WHERE r.vendor_id = v.id AND r.reviewer_role = 'company' ${isCompany ? 'AND r.company_id = ?' : ''}) AS review_count
      FROM vendors v
      LEFT JOIN vendor_risk_assessments vra ON vra.vendor_id = v.id
      WHERE ${isCompany ? '(v.created_by_company_id IS NULL OR v.created_by_company_id = ?)' : '(v.created_by_company_id IS NULL OR v.id = ?)'}
    `).all(
      ...(isCompany ? [scopeId, scopeId, scopeId, scopeId, scopeId] : [scopeId])
    ) as Array<Record<string, unknown>>;

    rows = rows.map((r) => {
      const dq = computeVendorDataQuality(Number(r.id), JSON.parse(String(r.factors_json || '[]')), {
        companyId: isCompany ? authUser.company_id : null,
        lastCalculatedAt: r.risk_updated_at ? String(r.risk_updated_at) : null,
      });
      return {
        ...r,
        data_completeness_percent: dq.dataCompletenessPercent,
        assessment_confidence: dq.assessmentConfidence,
        missing_info_count: dq.missingOrOutdatedInfo.length,
      };
    });

    if (search) {
      rows = rows.filter((r) =>
        `${r.vendor_name} ${r.business_category} ${r.services_offered} ${r.location}`.toLowerCase().includes(search)
      );
    }
    if (category && category !== 'All') {
      rows = rows.filter((r) => r.business_category === category);
    }
    if (riskLevel && riskLevel !== 'All') {
      rows = rows.filter((r) => r.risk_category === riskLevel);
    }

    rows.sort((a, b) => {
      if (sort === 'risk_desc') return Number(b.risk_score) - Number(a.risk_score);
      if (sort === 'risk_asc') return Number(a.risk_score) - Number(b.risk_score);
      if (sort === 'rating_desc') return Number(b.avg_rating) - Number(a.avg_rating);
      if (sort === 'projects_desc') return Number(b.completed_projects) - Number(a.completed_projects);
      return String(a.vendor_name).localeCompare(String(b.vendor_name));
    });

    res.json(rows);
  });

  router.get('/vendors/compare', requireAuth, requireRole('company'), (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const companyId = authUser.company_id!;
    const rawIds = String(req.query.ids || '').trim();
    const ids = Array.from(
      new Set(
        rawIds
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isInteger(n) && n > 0)
      )
    ).slice(0, 5);

    if (ids.length === 0) {
      res.status(400).json({ error: 'Select one or more vendor IDs to compare (?ids=1,2).' });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const in14Days = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    const items: Array<Record<string, unknown>> = [];

    for (const vendorId of ids) {
      const intel = buildVendorIntelligenceData(vendorId, authUser);
      if (!intel) {
        res.status(404).json({ error: `Vendor #${vendorId} not found.` });
        return;
      }
      if ('forbidden' in intel) {
        res.status(403).json({ error: `Vendor #${vendorId} is outside your company's authorized scope.` });
        return;
      }

      const v = intel.vendor as Record<string, unknown>;
      const projects = intel.projects as Array<Record<string, any>>;
      const totalProj = projects.length;
      const completedProj = projects.filter((p) => p.status === 'Completed').length;
      const delayedProj = projects.filter((p) => p.status === 'Delayed').length;
      const overdueMilestones = projects.reduce((sum, p) => {
        if (p.status === 'Completed') return sum;
        const ms = (p.milestones || []) as Array<{ is_completed: number; due_date: string }>;
        return sum + ms.filter((m) => !m.is_completed && m.due_date < today).length;
      }, 0);

      const complianceDocs = intel.compliance as unknown as Array<{ expiry_date: string; review_status: string }>;
      const expiredDocs = complianceDocs.filter((d) => d.expiry_date < today).length;
      const expiringSoonDocs = complianceDocs.filter((d) => d.expiry_date >= today && d.expiry_date <= in14Days).length;
      const validDocs = complianceDocs.filter((d) => d.expiry_date >= today).length;
      const verifiedDocs = complianceDocs.filter((d) => d.expiry_date >= today && d.review_status === 'Verified').length;

      const incidents = intel.incidents as Array<{ status: string; severity: string }>;
      const openIncidents = incidents.filter((i) => i.status !== 'Resolved').length;
      const criticalOrHighOpen = incidents.filter(
        (i) => i.status !== 'Resolved' && (i.severity === 'Critical' || i.severity === 'High')
      ).length;

      const corrective = intel.correctiveActions as unknown as Array<{ status: string }>;
      const activeCA = corrective.filter((c) => c.status !== 'Completed').length;
      const overdueCA = corrective.filter((c) => c.status === 'Overdue').length;
      const completedCA = corrective.filter((c) => c.status === 'Completed').length;

      const contracts = intel.contracts as unknown as Array<{
        status: string;
        total_amount: number;
        total_paid: number;
        end_date: string;
      }>;
      const activeContracts = contracts.filter((c) => c.status === 'Active' || c.status === 'Expiring Soon').length;
      const expiringContracts = contracts.filter((c) => c.status === 'Expiring Soon').length;
      const totalContractValue = contracts.reduce((sum, c) => sum + Number(c.total_amount || 0), 0);
      const totalPaid = contracts.reduce((sum, c) => sum + Number(c.total_paid || 0), 0);

      const history = intel.riskHistory as Array<{ risk_score: number; recorded_at: string }>;
      const currentScore = Number(v.risk_score ?? 0);
      const initialScore = history.length > 0 ? Number(history[history.length - 1].risk_score) : currentScore;
      const netChange = currentScore - initialScore;
      const trajectory = netChange > 0 ? 'Deteriorating' : netChange < 0 ? 'Improving' : 'Stable';

      const complianceStatus =
        complianceDocs.length === 0
          ? 'Missing'
          : expiredDocs > 0
          ? 'Non-Compliant (Expired)'
          : expiringSoonDocs > 0
          ? 'Expiring Soon'
          : verifiedDocs > 0
          ? 'Verified'
          : 'Pending Review';

      items.push({
        vendorId: Number(v.id),
        vendorName: String(v.vendor_name),
        businessCategory: String(v.business_category),
        location: String(v.location || ''),
        yearsExperience: Number(v.years_experience || 0),
        riskScore: currentScore,
        riskCategory: String(v.risk_category),
        riskExplanation: String(v.risk_explanation || ''),
        factors: v.factors || [],
        lastCalculatedAt: v.risk_updated_at || null,
        riskTrend: {
          initialScore,
          currentScore,
          netChange,
          trajectory,
          points: history.slice(0, 8).reverse().map((h) => ({ recorded_at: h.recorded_at, risk_score: h.risk_score })),
        },
        dataQuality: intel.dataQuality,
        complianceMetrics: {
          total: complianceDocs.length,
          valid: validDocs,
          verified: verifiedDocs,
          expiringSoon: expiringSoonDocs,
          expired: expiredDocs,
          statusLabel: complianceStatus,
        },
        projectMetrics: {
          total: totalProj,
          completed: completedProj,
          delayed: delayedProj,
          completionRatePercent: totalProj > 0 ? Math.round((completedProj / totalProj) * 100) : null,
          overdueMilestones,
        },
        reviewMetrics: {
          avgRating: Number(v.avg_rating || 0),
          reviewCount: Number(v.review_count || 0),
        },
        incidentMetrics: {
          total: incidents.length,
          open: openIncidents,
          criticalOrHighOpen,
        },
        correctiveActionMetrics: {
          total: corrective.length,
          active: activeCA,
          overdue: overdueCA,
          completed: completedCA,
        },
        contractMetrics: {
          totalContracts: contracts.length,
          activeContracts,
          expiringContracts,
          totalContractValue,
          totalPaid,
        },
      });
    }

    res.json({
      companyId,
      comparedAt: new Date().toISOString(),
      vendors: items,
      note: 'Metrics combine verified vendor compliance status with project, contract, review, incident, and corrective action records scoped to your organization.',
    });
  });

  router.get('/vendors/:id/intelligence', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const intel = buildVendorIntelligenceData(id, req.authUser!);
    if (!intel) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }
    if ('forbidden' in intel) {
      res.status(403).json({ error: 'You are not authorized to inspect this vendor.' });
      return;
    }
    res.json(intel);
  });

  router.get('/vendors/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const intel = buildVendorIntelligenceData(id, req.authUser!);
    if (!intel) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }
    if ('forbidden' in intel) {
      res.status(403).json({ error: 'You are not authorized to access this vendor.' });
      return;
    }

    res.json({
      vendor: intel.vendor,
      dataQuality: intel.dataQuality,
      reviews: intel.reviews,
      compliance: intel.compliance,
      projects: intel.projects,
      riskHistory: intel.riskHistory,
    });
  });

  router.get('/reports/vendor/:id', requireAuth, requireRole('company'), async (req: AuthenticatedRequest, res) => {
    const vendorId = Number(req.params.id);
    const format = String(req.query.format || 'pdf').trim().toLowerCase();
    const authUser = req.authUser!;

    if (format !== 'pdf' && format !== 'csv') {
      res.status(400).json({ error: 'Unsupported report format. Use format=pdf or format=csv.' });
      return;
    }

    const intel = buildVendorIntelligenceData(vendorId, authUser);
    if (!intel) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }
    if ('forbidden' in intel) {
      res.status(403).json({ error: 'Unauthorized to export risk report for this vendor.' });
      return;
    }

    const company = db.prepare('SELECT company_name FROM companies WHERE id = ?').get(authUser.company_id) as
      | { company_name: string }
      | undefined;

    const v = intel.vendor as any;
    const generatedAt = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const reportPayload: VendorReportPayload = {
      generatedAt,
      generatedBy: {
        fullName: authUser.full_name,
        email: authUser.email,
        companyName: company?.company_name || 'Company Workspace',
      },
      vendor: {
        id: Number(v.id),
        vendor_name: String(v.vendor_name),
        business_category: String(v.business_category),
        services_offered: String(v.services_offered || ''),
        contact_name: String(v.contact_name || ''),
        contact_email: String(v.contact_email || ''),
        phone: String(v.phone || ''),
        location: String(v.location || ''),
        years_experience: Number(v.years_experience || 0),
        description: String(v.description || ''),
      },
      risk: {
        riskScore: Number(v.risk_score ?? 0),
        riskCategory: String(v.risk_category || 'Low Risk'),
        explanation: String(v.risk_explanation || ''),
        factors: v.factors || [],
        recommendations: v.recommendations || [],
        updatedAt: v.risk_updated_at ? String(v.risk_updated_at) : null,
      },
      dataQuality: intel.dataQuality,
      riskHistory: intel.riskHistory as any[],
      compliance: intel.compliance as any[],
      projects: intel.projects as any[],
      incidents: intel.incidents as any[],
      correctiveActions: intel.correctiveActions as any[],
    };

    const safeSlug = String(v.vendor_name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || `vendor-${vendorId}`;

    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);
    recordAuditLog({
      actorUserId: authUser.id,
      actorEmail: authUser.email,
      actorRole: authUser.role,
      organizationCompanyId: authUser.company_id,
      actionType: 'VENDOR_RISK_REPORT_EXPORTED',
      entityType: 'vendor_risk',
      entityId: vendorId,
      description: `Exported ${format.toUpperCase()} risk intelligence report for "${v.vendor_name}".`,
      ipAddress,
      userAgent,
      sessionRef: authUser.session_ref,
      metadata: { vendorId, format },
    });

    if (format === 'csv') {
      const csvContent = buildVendorReportCsv(reportPayload);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="vendorpulse-risk-report-${safeSlug}.csv"`);
      res.send(csvContent);
      return;
    }

    try {
      const pdfBuffer = await buildVendorRiskPdfBuffer(reportPayload);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="vendorpulse-risk-report-${safeSlug}.pdf"`);
      res.send(pdfBuffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to generate PDF report.' });
    }
  });

  router.post('/vendors', requireAuth, requireRole('company'), (req: AuthenticatedRequest, res) => {
    const { vendor_name, business_category, services_offered, contact_name, contact_email, phone, location, years_experience, description } = req.body || {};
    if (!String(vendor_name || '').trim() || !isValidEmail(String(contact_email || '').trim())) {
      res.status(400).json({ error: 'Vendor name and valid contact email are required.' });
      return;
    }
    const authUser = req.authUser!;
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    let vendorId = 0;
    db.transaction(() => {
      const result = db.prepare(`
        INSERT INTO vendors (created_by_company_id, vendor_name, business_category, services_offered, contact_name, contact_email, phone, location, years_experience, description, is_demo)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `).run(
        authUser.company_id,
        String(vendor_name).trim(),
        String(business_category || 'Consulting').trim(),
        String(services_offered || '').trim(),
        String(contact_name || vendor_name).trim(),
        String(contact_email).trim().toLowerCase(),
        String(phone || '').trim(),
        String(location || '').trim(),
        Math.max(0, Number(years_experience || 1)),
        String(description || '').trim()
      );
      vendorId = Number(result.lastInsertRowid);
      recalculateVendorRisk(vendorId, { triggerEvent: 'Vendor Registered in Company Directory' });

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: authUser.company_id,
        actionType: 'VENDOR_CREATED',
        entityType: 'vendor',
        entityId: vendorId,
        description: `Company registered external vendor "${String(vendor_name).trim()}".`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { vendorId },
      });
    })();

    res.status(201).json({ id: vendorId, message: 'Vendor profile created.' });
  });

  router.put('/vendors/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM vendors WHERE id = ?').get(id) as
      | { id: number; user_id: number | null; created_by_company_id: number | null; vendor_name: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }
    const authUser = req.authUser!;
    const isOwnerVendor = authUser.role === 'vendor' && existing.user_id === authUser.id;
    const isCreatorCompany = authUser.role === 'company' && existing.created_by_company_id === authUser.company_id;
    if (!isOwnerVendor && !isCreatorCompany) {
      res.status(403).json({ error: 'You do not have permission to edit this vendor profile.' });
      return;
    }

    const { vendor_name, business_category, services_offered, contact_name, contact_email, phone, location, years_experience, description } = req.body || {};
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    db.transaction(() => {
      db.prepare(`
        UPDATE vendors
        SET vendor_name = ?, business_category = ?, services_offered = ?, contact_name = ?,
            contact_email = ?, phone = ?, location = ?, years_experience = ?, description = ?
        WHERE id = ?
      `).run(
        String(vendor_name || existing.vendor_name).trim(),
        String(business_category || 'Consulting').trim(),
        String(services_offered || '').trim(),
        String(contact_name || '').trim(),
        String(contact_email || '').trim().toLowerCase(),
        String(phone || '').trim(),
        String(location || '').trim(),
        Math.max(0, Number(years_experience || 1)),
        String(description || '').trim(),
        id
      );

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: authUser.company_id,
        actionType: 'VENDOR_PROFILE_UPDATED',
        entityType: 'vendor',
        entityId: id,
        description: `Updated vendor profile "${String(vendor_name || existing.vendor_name).trim()}".`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { vendorId: id },
      });
    })();

    res.json({ message: 'Vendor profile updated.' });
  });

  router.delete('/vendors/:id', requireAuth, requireRole('company'), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT id, vendor_name, user_id, created_by_company_id FROM vendors WHERE id = ?').get(id) as
      | { id: number; vendor_name: string; user_id: number | null; created_by_company_id: number | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }
    const authUser = req.authUser!;
    if (existing.created_by_company_id !== authUser.company_id) {
      res.status(403).json({ error: 'Only vendors registered directly by your company can be deleted.' });
      return;
    }
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    db.transaction(() => {
      db.prepare('DELETE FROM vendors WHERE id = ?').run(id);
      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: authUser.company_id,
        actionType: 'VENDOR_DELETED',
        entityType: 'vendor',
        entityId: id,
        description: `Deleted company-added vendor "${existing.vendor_name}".`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
      });
    })();

    res.json({ message: 'Vendor removed.' });
  });

  // ==================== WORK OPPORTUNITIES & APPLICATIONS ====================
  router.get('/opportunities', requireAuth, (req: AuthenticatedRequest, res) => {
    const search = String(req.query.search || '').trim().toLowerCase();
    const category = String(req.query.category || '').trim();
    const status = String(req.query.status || '').trim();

    let rows = db.prepare(`
      SELECT wo.*, c.company_name, c.industry,
        (SELECT COUNT(*) FROM work_applications wa WHERE wa.opportunity_id = wo.id) AS application_count
      FROM work_opportunities wo
      JOIN companies c ON c.id = wo.company_id
      ORDER BY wo.id DESC
    `).all() as Array<Record<string, unknown>>;

    if (req.authUser!.role === 'company') {
      rows = rows.filter((r) => r.company_id === req.authUser!.company_id);
    } else if (req.authUser!.vendor_id) {
      const myApps = db.prepare('SELECT opportunity_id, status FROM work_applications WHERE vendor_id = ?').all(req.authUser!.vendor_id) as Array<{
        opportunity_id: number;
        status: string;
      }>;
      const appMap = new Map(myApps.map((a) => [a.opportunity_id, a.status]));
      rows = rows.map((r) => ({ ...r, my_application_status: appMap.get(Number(r.id)) || null }));
    }

    if (search) {
      rows = rows.filter((r) => `${r.title} ${r.description} ${r.company_name} ${r.category}`.toLowerCase().includes(search));
    }
    if (category && category !== 'All') {
      rows = rows.filter((r) => r.category === category);
    }
    if (status && status !== 'All') {
      rows = rows.filter((r) => r.status === status);
    }

    res.json(rows);
  });

  router.post('/opportunities', requireAuth, requireRole('company'), (req: AuthenticatedRequest, res) => {
    const { title, category, description, requirements, budget, deadline } = req.body || {};
    if (!String(title || '').trim() || !String(description || '').trim() || !deadline) {
      res.status(400).json({ error: 'Title, description, and application deadline are required.' });
      return;
    }
    const authUser = req.authUser!;
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);
    let oppId = 0;

    db.transaction(() => {
      const result = db.prepare(`
        INSERT INTO work_opportunities (company_id, title, category, description, requirements, budget, deadline, status, is_demo)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'Open', 0)
      `).run(
        authUser.company_id,
        String(title).trim(),
        String(category || 'Cybersecurity & Cloud').trim(),
        String(description).trim(),
        String(requirements || '').trim(),
        Math.max(0, Number(budget || 0)),
        String(deadline).slice(0, 10)
      );
      oppId = Number(result.lastInsertRowid);
      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: authUser.company_id,
        actionType: 'OPPORTUNITY_CREATED',
        entityType: 'opportunity',
        entityId: oppId,
        description: `Published work opportunity "${String(title).trim()}" (budget $${Math.max(0, Number(budget || 0)).toLocaleString()}).`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
      });
    })();

    res.status(201).json({ id: oppId, message: 'Work opportunity published.' });
  });

  router.put('/opportunities/:id', requireAuth, requireRole('company'), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT company_id FROM work_opportunities WHERE id = ?').get(id) as { company_id: number } | undefined;
    const authUser = req.authUser!;
    if (!existing || existing.company_id !== authUser.company_id) {
      res.status(403).json({ error: 'Opportunity not found or unauthorized.' });
      return;
    }
    const { title, category, description, requirements, budget, deadline, status } = req.body || {};
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    db.transaction(() => {
      db.prepare(`
        UPDATE work_opportunities
        SET title = ?, category = ?, description = ?, requirements = ?, budget = ?, deadline = ?, status = ?
        WHERE id = ?
      `).run(
        String(title || '').trim(),
        String(category || 'Consulting').trim(),
        String(description || '').trim(),
        String(requirements || '').trim(),
        Math.max(0, Number(budget || 0)),
        String(deadline || '').slice(0, 10),
        status === 'Closed' ? 'Closed' : 'Open',
        id
      );
      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: authUser.company_id,
        actionType: 'OPPORTUNITY_UPDATED',
        entityType: 'opportunity',
        entityId: id,
        description: `Updated work opportunity "${String(title || '').trim()}".`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
      });
    })();

    res.json({ message: 'Opportunity updated.' });
  });

  router.delete('/opportunities/:id', requireAuth, requireRole('company'), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT company_id, title FROM work_opportunities WHERE id = ?').get(id) as
      | { company_id: number; title: string }
      | undefined;
    const authUser = req.authUser!;
    if (!existing || existing.company_id !== authUser.company_id) {
      res.status(403).json({ error: 'Opportunity not found or unauthorized.' });
      return;
    }
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    db.transaction(() => {
      db.prepare('DELETE FROM work_opportunities WHERE id = ?').run(id);
      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: authUser.company_id,
        actionType: 'OPPORTUNITY_DELETED',
        entityType: 'opportunity',
        entityId: id,
        description: `Deleted work opportunity "${existing.title}".`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
      });
    })();

    res.json({ message: 'Opportunity deleted.' });
  });

  router.get('/applications', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.authUser!.role === 'company') {
      const rows = db.prepare(`
        SELECT wa.*, wo.title AS opportunity_title, wo.category, wo.budget,
               v.vendor_name, v.business_category, vra.risk_score, vra.risk_category
        FROM work_applications wa
        JOIN work_opportunities wo ON wo.id = wa.opportunity_id
        JOIN vendors v ON v.id = wa.vendor_id
        LEFT JOIN vendor_risk_assessments vra ON vra.vendor_id = v.id
        WHERE wo.company_id = ?
        ORDER BY wa.id DESC
      `).all(req.authUser!.company_id);
      res.json(rows);
    } else {
      const rows = db.prepare(`
        SELECT wa.*, wo.title AS opportunity_title, wo.category, wo.budget, wo.deadline,
               c.company_name
        FROM work_applications wa
        JOIN work_opportunities wo ON wo.id = wa.opportunity_id
        JOIN companies c ON c.id = wo.company_id
        WHERE wa.vendor_id = ?
        ORDER BY wa.id DESC
      `).all(req.authUser!.vendor_id);
      res.json(rows);
    }
  });

  router.post('/opportunities/:id/apply', requireAuth, requireRole('vendor'), async (req: AuthenticatedRequest, res) => {
    const opportunityId = Number(req.params.id);
    const authUser = req.authUser!;
    const vendorId = authUser.vendor_id!;
    const { proposal, expected_cost, estimated_days } = req.body || {};

    if (!String(proposal || '').trim() || Number(expected_cost) <= 0) {
      res.status(400).json({ error: 'Proposal narrative and positive expected cost are required.' });
      return;
    }

    const opp = db.prepare(`
      SELECT wo.*, c.user_id AS company_user_id, c.company_name
      FROM work_opportunities wo
      JOIN companies c ON c.id = wo.company_id
      WHERE wo.id = ?
    `).get(opportunityId) as { id: number; company_id: number; title: string; status: string; company_user_id: number; company_name: string } | undefined;

    if (!opp || opp.status !== 'Open') {
      res.status(400).json({ error: 'This work opportunity is no longer accepting applications.' });
      return;
    }

    const duplicate = db.prepare('SELECT id FROM work_applications WHERE opportunity_id = ? AND vendor_id = ?').get(opportunityId, vendorId);
    if (duplicate) {
      res.status(409).json({ error: 'You have already submitted an application for this opportunity.' });
      return;
    }

    const vendor = db.prepare('SELECT vendor_name FROM vendors WHERE id = ?').get(vendorId) as { vendor_name: string };
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);
    let appId = 0;

    db.transaction(() => {
      const appRes = db.prepare(`
        INSERT INTO work_applications (opportunity_id, vendor_id, proposal, expected_cost, estimated_days, status, is_demo)
        VALUES (?, ?, ?, ?, ?, 'Pending', 0)
      `).run(opportunityId, vendorId, String(proposal).trim(), Number(expected_cost), Math.max(1, Number(estimated_days || 30)));
      appId = Number(appRes.lastInsertRowid);

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: opp.company_id,
        actionType: 'APPLICATION_SUBMITTED',
        entityType: 'application',
        entityId: appId,
        description: `${vendor.vendor_name} applied to "${opp.title}" ($${Number(expected_cost).toLocaleString()}).`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { opportunityId, vendorId },
      });
    })();

    await notifyUser({
      userId: opp.company_user_id,
      title: 'New Vendor Application Received',
      message: `${vendor.vendor_name} submitted a proposal ($${Number(expected_cost).toLocaleString()}) for "${opp.title}".`,
      eventType: 'new_application',
      linkTab: 'opportunities',
      emailSubject: `[VendorPulse] New Vendor Proposal: ${opp.title}`,
      emailHeadline: `${vendor.vendor_name} applied to ${opp.title}`,
      emailBody: `Vendor ${vendor.vendor_name} submitted a proposal with expected cost $${Number(expected_cost).toLocaleString()} and estimated delivery of ${Math.max(1, Number(estimated_days || 30))} days.\n\nProposal summary: ${String(proposal).trim()}`,
    });

    res.status(201).json({ id: appId, message: 'Application submitted successfully.' });
  });

  router.patch('/applications/:id/decision', requireAuth, requireRole('company'), async (req: AuthenticatedRequest, res) => {
    const appId = Number(req.params.id);
    const { decision, company_notes } = req.body || {};
    if (decision !== 'Approved' && decision !== 'Rejected') {
      res.status(400).json({ error: 'Decision must be Approved or Rejected.' });
      return;
    }

    const authUser = req.authUser!;
    const appRow = db.prepare(`
      SELECT wa.*, wo.company_id, wo.title AS opportunity_title, wo.description AS opportunity_description,
             c.company_name, c.user_id AS company_user_id,
             v.vendor_name, v.user_id AS vendor_user_id
      FROM work_applications wa
      JOIN work_opportunities wo ON wo.id = wa.opportunity_id
      JOIN companies c ON c.id = wo.company_id
      JOIN vendors v ON v.id = wa.vendor_id
      WHERE wa.id = ?
    `).get(appId) as Record<string, unknown> | undefined;

    if (!appRow || appRow.company_id !== authUser.company_id) {
      res.status(403).json({ error: 'Application not found or unauthorized.' });
      return;
    }
    if (appRow.status !== 'Pending') {
      res.status(400).json({ error: `Application has already been ${String(appRow.status).toLowerCase()}.` });
      return;
    }

    let createdProjectId: number | null = null;
    const today = new Date().toISOString().slice(0, 10);
    const deadlineDate = new Date(Date.now() + Number(appRow.estimated_days || 30) * 86400000).toISOString().slice(0, 10);
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    db.transaction(() => {
      db.prepare(`
        UPDATE work_applications
        SET status = ?, company_notes = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(decision, String(company_notes || '').trim(), appId);

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: authUser.company_id,
        actionType: decision === 'Approved' ? 'APPLICATION_APPROVED' : 'APPLICATION_REJECTED',
        entityType: 'application',
        entityId: appId,
        description: `${decision} proposal from ${appRow.vendor_name} for "${appRow.opportunity_title}".`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { vendorId: appRow.vendor_id, opportunityId: appRow.opportunity_id },
      });

      if (decision === 'Approved') {
        const projRes = db.prepare(`
          INSERT INTO projects (opportunity_id, application_id, company_id, vendor_id, title, description, start_date, deadline, status, progress_percent, is_demo)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'In Progress', 0, 0)
        `).run(
          appRow.opportunity_id,
          appId,
          appRow.company_id,
          appRow.vendor_id,
          appRow.opportunity_title,
          appRow.opportunity_description,
          today,
          deadlineDate
        );
        createdProjectId = Number(projRes.lastInsertRowid);

        db.prepare(`
          INSERT INTO project_milestones (project_id, title, description, due_date, is_completed)
          VALUES (?, ?, ?, ?, 0)
        `).run(createdProjectId, 'Kickoff & Delivery Plan', 'Initial kickoff and technical scope alignment', new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));

        db.prepare(`
          INSERT INTO project_milestones (project_id, title, description, due_date, is_completed)
          VALUES (?, ?, ?, ?, 0)
        `).run(createdProjectId, 'Final Acceptance & Handover', 'Complete final deliverables for sign-off', deadlineDate);

        db.prepare(`
          INSERT INTO project_history (project_id, actor_user_id, actor_name, event_summary)
          VALUES (?, ?, ?, ?)
        `).run(createdProjectId, authUser.id, authUser.full_name, `Project automatically created upon approval of ${appRow.vendor_name}'s proposal.`);

        recordAuditLog({
          actorUserId: authUser.id,
          actorEmail: authUser.email,
          actorRole: authUser.role,
          organizationCompanyId: authUser.company_id,
          actionType: 'PROJECT_CREATED',
          entityType: 'project',
          entityId: createdProjectId,
          description: `Automatically created project "${appRow.opportunity_title}" assigned to ${appRow.vendor_name}.`,
          ipAddress,
          userAgent,
          sessionRef: authUser.session_ref,
          metadata: { vendorId: appRow.vendor_id, applicationId: appId },
        });
      }
    })();

    if (decision === 'Approved') {
      await notifyUser({
        userId: appRow.vendor_user_id as number | null,
        title: 'Application Approved & Project Assigned',
        message: `Your application for "${appRow.opportunity_title}" was approved by ${appRow.company_name}. Project is now active.`,
        eventType: 'application_approved',
        linkTab: 'projects',
        emailSubject: `[VendorPulse] Application Approved: ${appRow.opportunity_title}`,
        emailHeadline: `Congratulations! Your proposal was approved`,
        emailBody: `${appRow.company_name} approved your application for "${appRow.opportunity_title}" and assigned you a new project (deadline: ${deadlineDate}).`,
      });
      await notifyUser({
        userId: appRow.company_user_id as number,
        title: 'New Project Created',
        message: `Project "${appRow.opportunity_title}" assigned to ${appRow.vendor_name} (deadline ${deadlineDate}).`,
        eventType: 'project_assignment',
        linkTab: 'projects',
        emailSubject: `[VendorPulse] New Project Assigned: ${appRow.opportunity_title}`,
        emailHeadline: `New Project Active with ${appRow.vendor_name}`,
        emailBody: `Project "${appRow.opportunity_title}" has been created and assigned to ${appRow.vendor_name} with target deadline ${deadlineDate}.`,
      });
    } else {
      await notifyUser({
        userId: appRow.vendor_user_id as number | null,
        title: 'Application Decision Update',
        message: `Your application for "${appRow.opportunity_title}" was declined by ${appRow.company_name}.`,
        eventType: 'application_rejected',
        linkTab: 'opportunities',
        emailSubject: `[VendorPulse] Application Update: ${appRow.opportunity_title}`,
        emailHeadline: `Update on your application for ${appRow.opportunity_title}`,
        emailBody: `${appRow.company_name} did not select your proposal for "${appRow.opportunity_title}".${company_notes ? `\n\nNotes: ${company_notes}` : ''}`,
      });
    }

    res.json({ message: `Application ${decision.toLowerCase()}.`, projectId: createdProjectId });
  });

  // ==================== PROJECTS & MILESTONES ====================
  router.get('/projects', requireAuth, (req: AuthenticatedRequest, res) => {
    syncOverdueProjects();
    const statusFilter = String(req.query.status || '').trim();
    const isCompany = req.authUser!.role === 'company';

    let projects = db.prepare(`
      SELECT p.*, c.company_name, v.vendor_name, v.business_category,
        (SELECT COUNT(*) FROM reviews r WHERE r.project_id = p.id AND r.reviewer_user_id = ?) AS has_my_review
      FROM projects p
      JOIN companies c ON c.id = p.company_id
      JOIN vendors v ON v.id = p.vendor_id
      WHERE ${isCompany ? 'p.company_id = ?' : 'p.vendor_id = ?'}
      ORDER BY p.id DESC
    `).all(req.authUser!.id, isCompany ? req.authUser!.company_id : req.authUser!.vendor_id) as Array<Record<string, unknown>>;

    if (statusFilter && statusFilter !== 'All') {
      projects = projects.filter((p) => p.status === statusFilter);
    }

    const enriched = projects.map((p) => {
      const milestones = db.prepare('SELECT * FROM project_milestones WHERE project_id = ? ORDER BY due_date ASC, id ASC').all(p.id);
      const history = db.prepare('SELECT * FROM project_history WHERE project_id = ? ORDER BY id DESC LIMIT 10').all(p.id);
      return { ...p, milestones, history };
    });

    res.json(enriched);
  });

  router.patch('/projects/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    const projectId = Number(req.params.id);
    const authUser = req.authUser!;
    const project = db.prepare(`
      SELECT p.*, c.user_id AS company_user_id, c.company_name, v.user_id AS vendor_user_id, v.vendor_name
      FROM projects p
      JOIN companies c ON c.id = p.company_id
      JOIN vendors v ON v.id = p.vendor_id
      WHERE p.id = ?
    `).get(projectId) as Record<string, unknown> | undefined;

    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const isAllowed =
      (authUser.role === 'company' && project.company_id === authUser.company_id) ||
      (authUser.role === 'vendor' && project.vendor_id === authUser.vendor_id);
    if (!isAllowed) {
      res.status(403).json({ error: 'Unauthorized to update this project.' });
      return;
    }

    const { status, progress_percent, deadline, delay_reason } = req.body || {};
    const validStatuses = ['Not Started', 'In Progress', 'Completed', 'Delayed'];
    const nextStatus = validStatuses.includes(status) ? status : project.status;
    const nextProgress =
      nextStatus === 'Completed'
        ? 100
        : progress_percent !== undefined
        ? Math.max(0, Math.min(100, Number(progress_percent)))
        : Number(project.progress_percent);

    const nextDeadline =
      authUser.role === 'company' && deadline ? String(deadline).slice(0, 10) : String(project.deadline);
    const nextDelayReason =
      delay_reason !== undefined ? String(delay_reason || '').trim() : String(project.delay_reason || '');
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    db.transaction(() => {
      db.prepare(`
        UPDATE projects
        SET status = ?, progress_percent = ?, deadline = ?, delay_reason = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(nextStatus, nextProgress, nextDeadline, nextDelayReason, projectId);

      db.prepare(`
        INSERT INTO project_history (project_id, actor_user_id, actor_name, event_summary)
        VALUES (?, ?, ?, ?)
      `).run(
        projectId,
        authUser.id,
        authUser.full_name,
        `Updated project status to "${nextStatus}" (${nextProgress}% complete)${nextDelayReason && nextStatus === 'Delayed' ? ` — Delay reason: ${nextDelayReason}` : ''}.`
      );

      const riskRes = recalculateVendorRisk(Number(project.vendor_id), {
        triggerEvent: `Project "${project.title}" updated to ${nextStatus}`,
      });

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: Number(project.company_id),
        actionType: 'PROJECT_UPDATED',
        entityType: 'project',
        entityId: projectId,
        description: `Updated project "${project.title}" to ${nextStatus} (${nextProgress}%).`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { vendorId: project.vendor_id, riskChanged: riskRes.changed, newRiskScore: riskRes.riskScore },
      });

      if (riskRes.changed) {
        recordAuditLog({
          actorUserId: authUser.id,
          actorEmail: authUser.email,
          actorRole: authUser.role,
          organizationCompanyId: Number(project.company_id),
          actionType: 'VENDOR_RISK_UPDATED',
          entityType: 'vendor_risk',
          entityId: Number(project.vendor_id),
          description: `Vendor risk recalculated to ${riskRes.riskScore}/100 (${riskRes.riskCategory}) after project status change.`,
          ipAddress,
          userAgent,
          sessionRef: authUser.session_ref,
          metadata: { vendorId: project.vendor_id, score: riskRes.riskScore },
        });
      }
    })();

    const targetUserId = authUser.role === 'company' ? (project.vendor_user_id as number | null) : (project.company_user_id as number);
    await notifyUser({
      userId: targetUserId,
      title: `Project Update: ${project.title}`,
      message: `${authUser.full_name} updated "${project.title}" to ${nextStatus} (${nextProgress}%).`,
      eventType: 'project_update',
      linkTab: 'projects',
      emailSubject: `[VendorPulse] Project Updated: ${project.title}`,
      emailHeadline: `Project "${project.title}" is now ${nextStatus}`,
      emailBody: `${authUser.full_name} updated progress to ${nextProgress}% and status to ${nextStatus}.`,
    });

    res.json({ message: 'Project updated.' });
  });

  router.post('/projects/:id/milestones', requireAuth, (req: AuthenticatedRequest, res) => {
    const projectId = Number(req.params.id);
    const authUser = req.authUser!;
    const project = db.prepare('SELECT company_id, vendor_id, title FROM projects WHERE id = ?').get(projectId) as
      | { company_id: number; vendor_id: number; title: string }
      | undefined;

    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const isAllowed =
      (authUser.role === 'company' && project.company_id === authUser.company_id) ||
      (authUser.role === 'vendor' && project.vendor_id === authUser.vendor_id);
    if (!isAllowed) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }

    const { title, description, due_date } = req.body || {};
    if (!String(title || '').trim() || !due_date) {
      res.status(400).json({ error: 'Milestone title and due date are required.' });
      return;
    }

    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);
    let msId = 0;

    db.transaction(() => {
      const result = db.prepare(`
        INSERT INTO project_milestones (project_id, title, description, due_date, is_completed)
        VALUES (?, ?, ?, ?, 0)
      `).run(projectId, String(title).trim(), String(description || '').trim(), String(due_date).slice(0, 10));
      msId = Number(result.lastInsertRowid);

      db.prepare(`
        INSERT INTO project_history (project_id, actor_user_id, actor_name, event_summary)
        VALUES (?, ?, ?, ?)
      `).run(projectId, authUser.id, authUser.full_name, `Added milestone "${String(title).trim()}" (due ${String(due_date).slice(0, 10)}).`);

      recalculateVendorRisk(project.vendor_id, {
        triggerEvent: `Milestone added to "${project.title}"`,
      });

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: project.company_id,
        actionType: 'MILESTONE_CREATED',
        entityType: 'project',
        entityId: projectId,
        description: `Added milestone "${String(title).trim()}" to project "${project.title}".`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { vendorId: project.vendor_id, milestoneId: msId },
      });
    })();

    res.status(201).json({ id: msId, message: 'Milestone added.' });
  });

  router.patch('/milestones/:milestoneId', requireAuth, (req: AuthenticatedRequest, res) => {
    const milestoneId = Number(req.params.milestoneId);
    const authUser = req.authUser!;
    const row = db.prepare(`
      SELECT pm.*, p.company_id, p.vendor_id, p.deadline, p.status AS project_status, p.title AS project_title
      FROM project_milestones pm
      JOIN projects p ON p.id = pm.project_id
      WHERE pm.id = ?
    `).get(milestoneId) as
      | { id: number; project_id: number; title: string; company_id: number; vendor_id: number; deadline: string; project_status: string; project_title: string; is_completed: number }
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'Milestone not found.' });
      return;
    }
    const isAllowed =
      (authUser.role === 'company' && row.company_id === authUser.company_id) ||
      (authUser.role === 'vendor' && row.vendor_id === authUser.vendor_id);
    if (!isAllowed) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }

    const nextCompleted = req.body?.is_completed ? 1 : 0;
    const completionEvidence =
      req.body?.completion_evidence !== undefined ? String(req.body.completion_evidence || '').trim() : undefined;
    const delayReason =
      req.body?.delay_reason !== undefined ? String(req.body.delay_reason || '').trim() : undefined;
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);
    let progress = 0;
    let nextProjectStatus = row.project_status;

    db.transaction(() => {
      db.prepare(`
        UPDATE project_milestones
        SET is_completed = ?,
            completed_at = CASE WHEN ? = 1 THEN datetime('now') ELSE NULL END,
            completion_evidence = COALESCE(?, completion_evidence),
            delay_reason = COALESCE(?, delay_reason)
        WHERE id = ?
      `).run(nextCompleted, nextCompleted, completionEvidence ?? null, delayReason ?? null, milestoneId);

      const stats = db.prepare(`
        SELECT COUNT(*) AS total, SUM(is_completed) AS done
        FROM project_milestones WHERE project_id = ?
      `).get(row.project_id) as { total: number; done: number };

      progress = stats.total > 0 ? Math.round((stats.done / stats.total) * 100) : 0;
      const today = new Date().toISOString().slice(0, 10);
      if (progress === 100) {
        nextProjectStatus = 'Completed';
      } else if (row.deadline < today) {
        nextProjectStatus = 'Delayed';
      } else if (progress > 0 && row.project_status === 'Not Started') {
        nextProjectStatus = 'In Progress';
      } else if (progress < 100 && row.project_status === 'Completed') {
        nextProjectStatus = 'In Progress';
      }

      db.prepare(`
        UPDATE projects SET progress_percent = ?, status = ?, updated_at = datetime('now') WHERE id = ?
      `).run(progress, nextProjectStatus, row.project_id);

      const noteParts: string[] = [];
      if (completionEvidence) noteParts.push(`Evidence: ${completionEvidence}`);
      if (delayReason) noteParts.push(`Delay Note: ${delayReason}`);
      db.prepare(`
        INSERT INTO project_history (project_id, actor_user_id, actor_name, event_summary)
        VALUES (?, ?, ?, ?)
      `).run(
        row.project_id,
        authUser.id,
        authUser.full_name,
        `${nextCompleted ? 'Completed' : 'Updated'} milestone "${row.title}" (${progress}% project progress)${noteParts.length ? ` — ${noteParts.join(' | ')}` : ''}.`
      );

      recalculateVendorRisk(row.vendor_id, {
        triggerEvent: `Milestone "${row.title}" ${nextCompleted ? 'completed' : 'reopened'}`,
      });

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: row.company_id,
        actionType: 'MILESTONE_UPDATED',
        entityType: 'project',
        entityId: row.project_id,
        description: `${nextCompleted ? 'Completed' : 'Updated'} milestone "${row.title}" on "${row.project_title}" (${progress}% progress).`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { vendorId: row.vendor_id, milestoneId, hasEvidence: Boolean(completionEvidence) },
      });
    })();

    res.json({ message: 'Milestone updated.', progress_percent: progress, project_status: nextProjectStatus });
  });

  // ==================== CONTRACTS & PAYMENTS ====================
  router.get('/contracts', requireAuth, async (req: AuthenticatedRequest, res) => {
    await runAutomatedExpiryChecks();
    const statusFilter = String(req.query.status || '').trim();
    const isCompany = req.authUser!.role === 'company';

    let rows = db.prepare(`
      SELECT c.*,
        p.title AS project_title,
        comp.company_name,
        v.vendor_name,
        COALESCE((SELECT SUM(pay.amount) FROM payments pay WHERE pay.contract_id = c.id), 0) AS total_paid
      FROM contracts c
      JOIN projects p ON p.id = c.project_id
      JOIN companies comp ON comp.id = c.company_id
      JOIN vendors v ON v.id = c.vendor_id
      WHERE ${isCompany ? 'c.company_id = ?' : 'c.vendor_id = ?'}
      ORDER BY c.id DESC
    `).all(isCompany ? req.authUser!.company_id : req.authUser!.vendor_id) as Array<Record<string, unknown>>;

    const todayMs = Date.now();
    rows = rows.map((r) => {
      const totalAmount = Number(r.total_amount);
      const totalPaid = Number(r.total_paid);
      const outstanding = Math.max(0, totalAmount - totalPaid);
      const endMs = new Date(String(r.end_date)).getTime();
      const daysRemaining = Math.ceil((endMs - todayMs) / 86400000);
      const paymentStatus =
        totalPaid >= totalAmount && totalAmount > 0
          ? 'Fully Paid'
          : totalPaid > 0
          ? 'Partially Paid'
          : daysRemaining < 0
          ? 'Overdue'
          : 'Pending';
      return {
        ...r,
        total_paid: totalPaid,
        outstanding_amount: outstanding,
        days_remaining: daysRemaining,
        is_expiring_within_7_days: daysRemaining >= 0 && daysRemaining <= 7,
        payment_status: paymentStatus,
      };
    });

    if (statusFilter && statusFilter !== 'All') {
      rows = rows.filter((r) => r.status === statusFilter);
    }

    res.json(rows);
  });

  router.post('/contracts', requireAuth, requireRole('company'), async (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const { project_id, title, description, start_date, end_date, total_amount, upcoming_obligations } = req.body || {};
    const project = db.prepare(`
      SELECT p.*, c.user_id AS company_user_id, c.company_name, v.user_id AS vendor_user_id, v.vendor_name
      FROM projects p
      JOIN companies c ON c.id = p.company_id
      JOIN vendors v ON v.id = p.vendor_id
      WHERE p.id = ? AND p.company_id = ?
    `).get(Number(project_id), authUser.company_id) as Record<string, unknown> | undefined;

    if (!project) {
      res.status(404).json({ error: 'Selected project not found for your company.' });
      return;
    }
    if (!String(title || '').trim() || !start_date || !end_date || Number(total_amount) <= 0) {
      res.status(400).json({ error: 'Contract title, start/end dates, and positive amount are required.' });
      return;
    }

    const codeNum = (db.prepare('SELECT COUNT(*) AS c FROM contracts').get() as { c: number }).c + 1;
    const contractCode = `VP-CON-${new Date().getFullYear()}-${String(codeNum).padStart(3, '0')}`;
    const today = new Date().toISOString().slice(0, 10);
    const in7Days = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const cleanEnd = String(end_date).slice(0, 10);
    const status = cleanEnd < today ? 'Expired' : cleanEnd <= in7Days ? 'Expiring Soon' : 'Active';
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);
    let contractId = 0;

    db.transaction(() => {
      const result = db.prepare(`
        INSERT INTO contracts (contract_code, project_id, company_id, vendor_id, title, description, start_date, end_date, total_amount, status, upcoming_obligations, is_demo)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `).run(
        contractCode,
        project.id,
        project.company_id,
        project.vendor_id,
        String(title).trim(),
        String(description || '').trim(),
        String(start_date).slice(0, 10),
        cleanEnd,
        Number(total_amount),
        status,
        String(upcoming_obligations || '').trim()
      );
      contractId = Number(result.lastInsertRowid);

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: authUser.company_id,
        actionType: 'CONTRACT_CREATED',
        entityType: 'contract',
        entityId: contractCode,
        description: `Created contract ${contractCode} ("${String(title).trim()}") with ${project.vendor_name} for $${Number(total_amount).toLocaleString()}.`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { contractId, vendorId: project.vendor_id, projectId: project.id },
      });
    })();

    await notifyUser({
      userId: project.company_user_id as number,
      title: `Contract Created (${contractCode})`,
      message: `Contract "${String(title).trim()}" created with ${project.vendor_name} for $${Number(total_amount).toLocaleString()}.`,
      eventType: 'contract_created',
      linkTab: 'contracts',
      emailSubject: `[VendorPulse] Contract Created: ${contractCode}`,
      emailHeadline: `New Contract ${contractCode} Registered`,
      emailBody: `Contract "${String(title).trim()}" with ${project.vendor_name} for $${Number(total_amount).toLocaleString()} is active from ${String(start_date).slice(0, 10)} to ${cleanEnd}.`,
    });
    await notifyUser({
      userId: project.vendor_user_id as number | null,
      title: `New Contract Received (${contractCode})`,
      message: `${project.company_name} issued contract "${String(title).trim()}" for $${Number(total_amount).toLocaleString()}.`,
      eventType: 'contract_created',
      linkTab: 'contracts',
      emailSubject: `[VendorPulse] New Contract Issued: ${contractCode}`,
      emailHeadline: `New Contract ${contractCode} from ${project.company_name}`,
      emailBody: `${project.company_name} created contract "${String(title).trim()}" ($${Number(total_amount).toLocaleString()}) valid until ${cleanEnd}.`,
    });

    await runAutomatedExpiryChecks();
    res.status(201).json({ id: contractId, contract_code: contractCode, message: 'Contract created.' });
  });

  router.patch('/contracts/:id', requireAuth, requireRole('company'), async (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const authUser = req.authUser!;
    const existing = db.prepare('SELECT * FROM contracts WHERE id = ? AND company_id = ?').get(id, authUser.company_id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Contract not found for your company.' });
      return;
    }

    const { upcoming_obligations, description } = req.body || {};
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    db.transaction(() => {
      db.prepare(`
        UPDATE contracts
        SET upcoming_obligations = ?, description = ?
        WHERE id = ?
      `).run(
        String(upcoming_obligations ?? existing.upcoming_obligations ?? '').trim(),
        String(description ?? existing.description ?? '').trim(),
        id
      );

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: authUser.company_id,
        actionType: 'CONTRACT_OBLIGATIONS_UPDATED',
        entityType: 'contract',
        entityId: String(existing.contract_code),
        description: `Updated contract obligations/details for ${existing.contract_code}.`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { contractId: id, vendorId: existing.vendor_id },
      });
    })();

    res.json({ message: 'Contract updated.' });
  });

  router.post('/contracts/:id/renew', requireAuth, requireRole('company'), async (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const authUser = req.authUser!;
    const existing = db.prepare(`
      SELECT c.*, comp.company_name, comp.user_id AS company_user_id, v.vendor_name, v.user_id AS vendor_user_id,
        COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.contract_id = c.id), 0) AS total_paid
      FROM contracts c
      JOIN companies comp ON comp.id = c.company_id
      JOIN vendors v ON v.id = c.vendor_id
      WHERE c.id = ? AND c.company_id = ?
    `).get(id, authUser.company_id) as Record<string, unknown> | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Contract not found for your company.' });
      return;
    }

    const { new_end_date, additional_amount, upcoming_obligations, renewal_notes } = req.body || {};
    const cleanEnd = String(new_end_date || '').slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    if (!cleanEnd || cleanEnd <= today) {
      res.status(400).json({ error: 'Renewal end date must be a future date.' });
      return;
    }

    const extraAmt = Math.max(0, Number(additional_amount || 0));
    const nextTotal = Number(existing.total_amount) + extraAmt;
    const in7Days = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const nextStatus = cleanEnd <= in7Days ? 'Expiring Soon' : 'Active';
    const nextCount = Number(existing.renewal_count || 0) + 1;
    const nextObligations = String(upcoming_obligations ?? existing.upcoming_obligations ?? '').trim();
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    db.transaction(() => {
      db.prepare(`
        UPDATE contracts
        SET end_date = ?,
            total_amount = ?,
            status = ?,
            upcoming_obligations = ?,
            renewal_count = ?,
            expiry_notified = 0
        WHERE id = ?
      `).run(cleanEnd, nextTotal, nextStatus, nextObligations, nextCount, id);

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: authUser.company_id,
        actionType: 'CONTRACT_RENEWED',
        entityType: 'contract',
        entityId: String(existing.contract_code),
        description: `Renewed contract ${existing.contract_code} through ${cleanEnd} (+$${extraAmt.toLocaleString()}, renewal #${nextCount}).`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: {
          contractId: id,
          vendorId: existing.vendor_id,
          newEndDate: cleanEnd,
          additionalAmount: extraAmt,
          renewalNotes: String(renewal_notes || '').trim(),
        },
      });
    })();

    await notifyUser({
      userId: existing.vendor_user_id as number | null,
      title: `Contract Renewed (${existing.contract_code})`,
      message: `${existing.company_name} renewed ${existing.contract_code} through ${cleanEnd}.`,
      eventType: 'contract_renewed',
      linkTab: 'contracts',
      emailSubject: `[VendorPulse] Contract Renewed: ${existing.contract_code}`,
      emailHeadline: `Contract ${existing.contract_code} Renewed Through ${cleanEnd}`,
      emailBody: `${existing.company_name} renewed contract "${existing.title}" through ${cleanEnd} with updated contract value $${nextTotal.toLocaleString()}.${renewal_notes ? `\n\nNotes: ${renewal_notes}` : ''}`,
    });

    await runAutomatedExpiryChecks();
    res.json({
      message: `Contract ${existing.contract_code} renewed through ${cleanEnd}.`,
      end_date: cleanEnd,
      total_amount: nextTotal,
      renewal_count: nextCount,
      status: nextStatus,
    });
  });

  router.get('/payments', requireAuth, (req: AuthenticatedRequest, res) => {
    const search = String(req.query.search || '').trim().toLowerCase();
    const isCompany = req.authUser!.role === 'company';

    let rows = db.prepare(`
      SELECT pay.*, c.contract_code, c.title AS contract_title, c.total_amount AS contract_total,
             comp.company_name, v.vendor_name
      FROM payments pay
      JOIN contracts c ON c.id = pay.contract_id
      JOIN companies comp ON comp.id = pay.company_id
      JOIN vendors v ON v.id = pay.vendor_id
      WHERE ${isCompany ? 'pay.company_id = ?' : 'pay.vendor_id = ?'}
      ORDER BY pay.payment_date DESC, pay.id DESC
    `).all(isCompany ? req.authUser!.company_id : req.authUser!.vendor_id) as Array<Record<string, unknown>>;

    if (search) {
      rows = rows.filter((r) =>
        `${r.contract_code} ${r.contract_title} ${r.vendor_name} ${r.company_name} ${r.reference_no} ${r.payment_method}`
          .toLowerCase()
          .includes(search)
      );
    }

    res.json(rows);
  });

  router.post('/payments', requireAuth, requireRole('company'), async (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const { contract_id, amount, payment_date, payment_method, reference_no, description } = req.body || {};
    const cleanAmount = Number(amount);

    const contract = db.prepare(`
      SELECT c.*, comp.user_id AS company_user_id, comp.company_name, v.user_id AS vendor_user_id, v.vendor_name,
        COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.contract_id = c.id), 0) AS total_paid
      FROM contracts c
      JOIN companies comp ON comp.id = c.company_id
      JOIN vendors v ON v.id = c.vendor_id
      WHERE c.id = ? AND c.company_id = ?
    `).get(Number(contract_id), authUser.company_id) as Record<string, unknown> | undefined;

    if (!contract) {
      res.status(404).json({ error: 'Contract not found for your company.' });
      return;
    }
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
      res.status(400).json({ error: 'Payment amount must be greater than zero.' });
      return;
    }
    const outstanding = Number(contract.total_amount) - Number(contract.total_paid);
    if (cleanAmount > outstanding + 0.01) {
      res.status(400).json({ error: `Payment exceeds remaining contract balance ($${outstanding.toLocaleString()}).` });
      return;
    }

    const refNo = String(reference_no || `PAY-${Date.now().toString().slice(-6)}`).trim();
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);
    let paymentId = 0;
    const newOutstanding = Math.max(0, outstanding - cleanAmount);

    db.transaction(() => {
      const payRes = db.prepare(`
        INSERT INTO payments (contract_id, company_id, vendor_id, amount, payment_date, payment_method, reference_no, description, is_demo)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
      `).run(
        contract.id,
        contract.company_id,
        contract.vendor_id,
        cleanAmount,
        String(payment_date || new Date().toISOString().slice(0, 10)).slice(0, 10),
        String(payment_method || 'ACH Wire Transfer').trim(),
        refNo,
        String(description || '').trim()
      );
      paymentId = Number(payRes.lastInsertRowid);

      if (newOutstanding === 0) {
        db.prepare(`UPDATE contracts SET status = 'Completed' WHERE id = ?`).run(contract.id);
      }

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: authUser.company_id,
        actionType: 'PAYMENT_RECORDED',
        entityType: 'payment',
        entityId: refNo,
        description: `Recorded $${cleanAmount.toLocaleString()} payment on contract ${contract.contract_code} to ${contract.vendor_name}.`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { paymentId, contractId: contract.id, vendorId: contract.vendor_id, remainingBalance: newOutstanding },
      });
    })();

    await notifyUser({
      userId: contract.company_user_id as number,
      title: `Payment Recorded ($${cleanAmount.toLocaleString()})`,
      message: `Recorded $${cleanAmount.toLocaleString()} to ${contract.vendor_name} on ${contract.contract_code}. Remaining: $${newOutstanding.toLocaleString()}.`,
      eventType: 'payment_recorded',
      linkTab: 'payments',
      emailSubject: `[VendorPulse] Payment Recorded: ${contract.contract_code}`,
      emailHeadline: `Payment of $${cleanAmount.toLocaleString()} recorded`,
      emailBody: `Payment against contract ${contract.contract_code} (${contract.title}) to ${contract.vendor_name} has been recorded. Remaining balance: $${newOutstanding.toLocaleString()}.`,
    });

    await notifyUser({
      userId: contract.vendor_user_id as number | null,
      title: `Payment Received ($${cleanAmount.toLocaleString()})`,
      message: `${contract.company_name} recorded a payment of $${cleanAmount.toLocaleString()} for ${contract.contract_code}.`,
      eventType: 'payment_recorded',
      linkTab: 'payments',
      emailSubject: `[VendorPulse] Payment Recorded: ${contract.contract_code}`,
      emailHeadline: `You received a payment update of $${cleanAmount.toLocaleString()}`,
      emailBody: `${contract.company_name} recorded a payment of $${cleanAmount.toLocaleString()} (${String(payment_method || 'ACH Wire Transfer')}) for contract ${contract.contract_code}. Remaining balance: $${newOutstanding.toLocaleString()}.`,
    });

    res.status(201).json({ id: paymentId, remaining_balance: newOutstanding, message: 'Payment recorded.' });
  });

  // ==================== TWO-WAY REVIEWS & RATINGS ====================
  router.get('/reviews', requireAuth, (req: AuthenticatedRequest, res) => {
    const sort = String(req.query.sort || 'date_desc');
    const roleFilter = String(req.query.reviewer_role || 'all');
    const isCompany = req.authUser!.role === 'company';

    let rows = db.prepare(`
      SELECT r.*, p.title AS project_title, comp.company_name, v.vendor_name, u.full_name AS reviewer_name
      FROM reviews r
      JOIN projects p ON p.id = r.project_id
      JOIN companies comp ON comp.id = r.company_id
      JOIN vendors v ON v.id = r.vendor_id
      JOIN users u ON u.id = r.reviewer_user_id
      WHERE ${isCompany ? 'r.company_id = ?' : 'r.vendor_id = ?'}
    `).all(isCompany ? req.authUser!.company_id : req.authUser!.vendor_id) as Array<Record<string, unknown>>;

    if (roleFilter === 'company' || roleFilter === 'vendor') {
      rows = rows.filter((r) => r.reviewer_role === roleFilter);
    }

    rows.sort((a, b) => {
      if (sort === 'rating_desc') return Number(b.rating) - Number(a.rating);
      if (sort === 'rating_asc') return Number(a.rating) - Number(b.rating);
      return Number(b.id) - Number(a.id);
    });

    const eligibleProjects = db.prepare(`
      SELECT p.id, p.title, comp.company_name, v.vendor_name
      FROM projects p
      JOIN companies comp ON comp.id = p.company_id
      JOIN vendors v ON v.id = p.vendor_id
      WHERE p.status = 'Completed'
        AND ${isCompany ? 'p.company_id = ?' : 'p.vendor_id = ?'}
        AND NOT EXISTS (
          SELECT 1 FROM reviews r WHERE r.project_id = p.id AND r.reviewer_user_id = ?
        )
    `).all(isCompany ? req.authUser!.company_id : req.authUser!.vendor_id, req.authUser!.id);

    res.json({ reviews: rows, eligibleProjects });
  });

  router.post('/reviews', requireAuth, async (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const { project_id, rating, feedback } = req.body || {};
    const cleanRating = Number(rating);
    const cleanFeedback = String(feedback || '').trim();

    if (!Number.isInteger(cleanRating) || cleanRating < 1 || cleanRating > 5 || !cleanFeedback) {
      res.status(400).json({ error: 'Rating (1-5 stars) and written feedback are required.' });
      return;
    }

    const project = db.prepare(`
      SELECT p.*, c.user_id AS company_user_id, c.company_name, v.user_id AS vendor_user_id, v.vendor_name
      FROM projects p
      JOIN companies c ON c.id = p.company_id
      JOIN vendors v ON v.id = p.vendor_id
      WHERE p.id = ?
    `).get(Number(project_id)) as Record<string, unknown> | undefined;

    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    if (project.status !== 'Completed') {
      res.status(400).json({ error: 'Reviews can only be submitted after the project is Completed.' });
      return;
    }

    const isCompanyParty = authUser.role === 'company' && project.company_id === authUser.company_id;
    const isVendorParty = authUser.role === 'vendor' && project.vendor_id === authUser.vendor_id;
    if (!isCompanyParty && !isVendorParty) {
      res.status(403).json({ error: 'You are not a party on this completed project.' });
      return;
    }

    const duplicate = db.prepare('SELECT id FROM reviews WHERE project_id = ? AND reviewer_user_id = ?').get(project.id, authUser.id);
    if (duplicate) {
      res.status(409).json({ error: 'You have already submitted a review for this project.' });
      return;
    }

    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);
    let revId = 0;

    db.transaction(() => {
      const revRes = db.prepare(`
        INSERT INTO reviews (project_id, reviewer_user_id, reviewer_role, company_id, vendor_id, rating, feedback, is_demo)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0)
      `).run(project.id, authUser.id, authUser.role, project.company_id, project.vendor_id, cleanRating, cleanFeedback);
      revId = Number(revRes.lastInsertRowid);

      const riskRes = recalculateVendorRisk(Number(project.vendor_id), {
        triggerEvent: `Performance Review (${cleanRating}/5) on "${project.title}"`,
      });

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: Number(project.company_id),
        actionType: 'REVIEW_SUBMITTED',
        entityType: 'review',
        entityId: revId,
        description: `Submitted ${cleanRating}/5 performance review for project "${project.title}".`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { projectId: project.id, vendorId: project.vendor_id, riskScore: riskRes.riskScore },
      });
    })();

    const recipientUserId = isCompanyParty ? (project.vendor_user_id as number | null) : (project.company_user_id as number);
    const reviewerLabel = isCompanyParty ? String(project.company_name) : String(project.vendor_name);

    await notifyUser({
      userId: recipientUserId,
      title: `New ${cleanRating}-Star Performance Review`,
      message: `${reviewerLabel} submitted a ${cleanRating}/5 review for "${project.title}".`,
      eventType: 'new_review',
      linkTab: 'reviews',
      emailSubject: `[VendorPulse] New Performance Review (${cleanRating}/5)`,
      emailHeadline: `${reviewerLabel} reviewed "${project.title}"`,
      emailBody: `You received a ${cleanRating} out of 5 star review from ${reviewerLabel} for project "${project.title}".\n\nFeedback: "${cleanFeedback}"`,
    });

    res.status(201).json({ id: revId, message: 'Review published.' });
  });

  // ==================== COMPLIANCE DOCUMENTS ====================
  router.get('/compliance', requireAuth, async (req: AuthenticatedRequest, res) => {
    await runAutomatedExpiryChecks();
    const today = new Date().toISOString().slice(0, 10);
    const in14Days = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

    let rows: Array<Record<string, unknown>>;
    if (req.authUser!.role === 'vendor') {
      rows = db.prepare(`
        SELECT cd.*, v.vendor_name
        FROM compliance_documents cd
        JOIN vendors v ON v.id = cd.vendor_id
        WHERE cd.vendor_id = ?
        ORDER BY cd.expiry_date ASC
      `).all(req.authUser!.vendor_id) as Array<Record<string, unknown>>;
    } else {
      rows = db.prepare(`
        SELECT cd.*, v.vendor_name, v.business_category
        FROM compliance_documents cd
        JOIN vendors v ON v.id = cd.vendor_id
        WHERE v.created_by_company_id IS NULL OR v.created_by_company_id = ?
        ORDER BY cd.expiry_date ASC
      `).all(req.authUser!.company_id) as Array<Record<string, unknown>>;
    }

    rows = rows.map((r) => {
      const exp = String(r.expiry_date);
      const status = exp < today ? 'Expired' : exp <= in14Days ? 'Expiring Soon' : 'Valid';
      return { ...r, status };
    });

    res.json(rows);
  });

  router.patch('/compliance/:id/review', requireAuth, requireRole('company'), async (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const authUser = req.authUser!;
    const { review_status, review_notes } = req.body || {};

    if (!['Pending Review', 'Verified', 'Rejected'].includes(review_status)) {
      res.status(400).json({ error: 'Review status must be Pending Review, Verified, or Rejected.' });
      return;
    }

    const doc = db.prepare(`
      SELECT cd.*, v.user_id AS vendor_user_id, v.vendor_name, v.created_by_company_id
      FROM compliance_documents cd
      JOIN vendors v ON v.id = cd.vendor_id
      WHERE cd.id = ?
    `).get(id) as Record<string, unknown> | undefined;

    if (!doc) {
      res.status(404).json({ error: 'Compliance document not found.' });
      return;
    }
    if (!isVendorAccessibleToCompany({ created_by_company_id: doc.created_by_company_id as number | null }, authUser.company_id)) {
      res.status(403).json({ error: 'Unauthorized to review compliance document for this vendor.' });
      return;
    }

    const cleanNotes = String(review_notes || '').trim();
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    db.transaction(() => {
      db.prepare(`
        UPDATE compliance_documents
        SET review_status = ?,
            reviewed_by_company_id = ?,
            review_notes = ?,
            reviewed_at = datetime('now')
        WHERE id = ?
      `).run(review_status, authUser.company_id, cleanNotes, id);

      recalculateVendorRisk(Number(doc.vendor_id), {
        triggerEvent: `Compliance Review (${review_status}): ${doc.document_name}`,
      });

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: authUser.company_id,
        actionType: 'COMPLIANCE_DOCUMENT_REVIEWED',
        entityType: 'compliance_document',
        entityId: id,
        description: `Marked compliance document "${doc.document_name}" for ${doc.vendor_name} as ${review_status}.`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { vendorId: doc.vendor_id, reviewStatus: review_status },
      });
    })();

    await notifyUser({
      userId: doc.vendor_user_id as number | null,
      title: `Compliance Document ${review_status}`,
      message: `"${doc.document_name}" was marked ${review_status} by ${authUser.full_name}.`,
      eventType: 'compliance_reviewed',
      linkTab: 'compliance',
      emailSubject: `[VendorPulse] Compliance Document ${review_status}`,
      emailHeadline: `Compliance Review Update: ${doc.document_name}`,
      emailBody: `Your compliance document "${doc.document_name}" has been marked "${review_status}".${cleanNotes ? `\n\nReviewer notes: ${cleanNotes}` : ''}`,
    });

    res.json({ message: `Document marked ${review_status}.` });
  });

  router.post('/compliance', requireAuth, requireRole('vendor'), upload.single('document_file'), async (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const { document_name, category, expiry_date, notes } = req.body || {};
    if (!String(document_name || '').trim() || !expiry_date) {
      res.status(400).json({ error: 'Document name and expiry date are required.' });
      return;
    }

    const vendorId = authUser.vendor_id!;
    const today = new Date().toISOString().slice(0, 10);
    const file = req.file;
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);
    let docId = 0;

    db.transaction(() => {
      const result = db.prepare(`
        INSERT INTO compliance_documents (vendor_id, document_name, category, file_path, original_filename, mime_type, file_size, upload_date, expiry_date, notes, is_demo)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `).run(
        vendorId,
        String(document_name).trim(),
        String(category || 'Security & Privacy').trim(),
        file ? file.filename : '',
        file ? file.originalname : '',
        file ? file.mimetype : '',
        file ? file.size : 0,
        today,
        String(expiry_date).slice(0, 10),
        String(notes || '').trim()
      );
      docId = Number(result.lastInsertRowid);

      const riskRes = recalculateVendorRisk(vendorId, {
        triggerEvent: `Compliance Document Uploaded: ${String(document_name).trim()}`,
      });

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        actionType: 'COMPLIANCE_DOCUMENT_UPLOADED',
        entityType: 'compliance_document',
        entityId: docId,
        description: `Uploaded compliance document "${String(document_name).trim()}" (expires ${String(expiry_date).slice(0, 10)}).`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { vendorId, filename: file?.originalname || '', riskScore: riskRes.riskScore },
      });
    })();

    await runAutomatedExpiryChecks();
    res.status(201).json({ id: docId, message: 'Compliance document saved.' });
  });

  router.put('/compliance/:id', requireAuth, requireRole('vendor'), upload.single('document_file'), async (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const authUser = req.authUser!;
    const existing = db.prepare('SELECT * FROM compliance_documents WHERE id = ? AND vendor_id = ?').get(id, authUser.vendor_id) as
      | { id: number; file_path: string; original_filename: string; mime_type: string; file_size: number }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Compliance document not found.' });
      return;
    }

    const { document_name, category, expiry_date, notes } = req.body || {};
    const file = req.file;
    if (file && existing.file_path) {
      const oldResolved = path.resolve(uploadsDir, existing.file_path);
      if (oldResolved.startsWith(uploadsDir + path.sep) && fs.existsSync(oldResolved)) {
        fs.unlinkSync(oldResolved);
      }
    }

    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    db.transaction(() => {
      db.prepare(`
        UPDATE compliance_documents
        SET document_name = ?, category = ?, expiry_date = ?, notes = ?,
            file_path = ?, original_filename = ?, mime_type = ?, file_size = ?,
            upload_date = ?, expiry_notified = 0
        WHERE id = ?
      `).run(
        String(document_name || '').trim(),
        String(category || 'Security & Privacy').trim(),
        String(expiry_date || '').slice(0, 10),
        String(notes || '').trim(),
        file ? file.filename : existing.file_path,
        file ? file.originalname : existing.original_filename,
        file ? file.mimetype : existing.mime_type,
        file ? file.size : existing.file_size,
        new Date().toISOString().slice(0, 10),
        id
      );

      const riskRes = recalculateVendorRisk(authUser.vendor_id!, {
        triggerEvent: `Compliance Document Renewed/Updated: ${String(document_name || '').trim()}`,
      });

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        actionType: 'COMPLIANCE_DOCUMENT_UPDATED',
        entityType: 'compliance_document',
        entityId: id,
        description: `Updated compliance document "${String(document_name || '').trim()}" (new expiry ${String(expiry_date || '').slice(0, 10)}).`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { vendorId: authUser.vendor_id, riskScore: riskRes.riskScore },
      });
    })();

    await runAutomatedExpiryChecks();
    res.json({ message: 'Compliance document updated.' });
  });

  router.delete('/compliance/:id', requireAuth, requireRole('vendor'), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const authUser = req.authUser!;
    const existing = db.prepare('SELECT id, document_name, file_path FROM compliance_documents WHERE id = ? AND vendor_id = ?').get(id, authUser.vendor_id) as
      | { id: number; document_name: string; file_path: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Compliance document not found.' });
      return;
    }
    if (existing.file_path) {
      const resolved = path.resolve(uploadsDir, existing.file_path);
      if (resolved.startsWith(uploadsDir + path.sep) && fs.existsSync(resolved)) {
        fs.unlinkSync(resolved);
      }
    }
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    db.transaction(() => {
      db.prepare('DELETE FROM compliance_documents WHERE id = ?').run(id);
      recalculateVendorRisk(authUser.vendor_id!, {
        triggerEvent: `Compliance Document Removed: ${existing.document_name}`,
      });
      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        actionType: 'COMPLIANCE_DOCUMENT_DELETED',
        entityType: 'compliance_document',
        entityId: id,
        description: `Removed compliance document "${existing.document_name}".`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { vendorId: authUser.vendor_id },
      });
    })();

    res.json({ message: 'Compliance document deleted.' });
  });

  router.get('/compliance/:id/download', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const doc = db.prepare(`
      SELECT cd.*, v.created_by_company_id
      FROM compliance_documents cd
      JOIN vendors v ON v.id = cd.vendor_id
      WHERE cd.id = ?
    `).get(id) as
      | { id: number; vendor_id: number; file_path: string; original_filename: string; created_by_company_id: number | null }
      | undefined;
    if (!doc || !doc.file_path) {
      res.status(404).json({ error: 'Uploaded file not found for this document.' });
      return;
    }
    if (req.authUser!.role === 'vendor' && doc.vendor_id !== req.authUser!.vendor_id) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }
    if (
      req.authUser!.role === 'company' &&
      !isVendorAccessibleToCompany({ created_by_company_id: doc.created_by_company_id }, req.authUser!.company_id)
    ) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }
    const resolved = path.resolve(uploadsDir, doc.file_path);
    if (!resolved.startsWith(uploadsDir + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File does not exist on server.' });
      return;
    }
    res.download(resolved, doc.original_filename || 'compliance-document');
  });

  // ==================== INCIDENTS ====================
  router.get('/incidents', requireAuth, (req: AuthenticatedRequest, res) => {
    const severity = String(req.query.severity || '').trim();
    const status = String(req.query.status || '').trim();
    const isCompany = req.authUser!.role === 'company';

    let rows = db.prepare(`
      SELECT i.*, comp.company_name, v.vendor_name, p.title AS project_title
      FROM incidents i
      JOIN companies comp ON comp.id = i.company_id
      JOIN vendors v ON v.id = i.vendor_id
      LEFT JOIN projects p ON p.id = i.project_id
      WHERE ${isCompany ? 'i.company_id = ?' : 'i.vendor_id = ?'}
      ORDER BY i.id DESC
    `).all(isCompany ? req.authUser!.company_id : req.authUser!.vendor_id) as Array<Record<string, unknown>>;

    if (severity && severity !== 'All') {
      rows = rows.filter((r) => r.severity === severity);
    }
    if (status && status !== 'All') {
      rows = rows.filter((r) => r.status === status);
    }
    res.json(rows);
  });

  router.post('/incidents', requireAuth, requireRole('company'), async (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const { vendor_id, project_id, title, description, incident_date, severity, root_cause } = req.body || {};
    if (!vendor_id || !String(title || '').trim() || !String(description || '').trim()) {
      res.status(400).json({ error: 'Vendor, incident title, and description are required.' });
      return;
    }
    const validSeverity = ['Low', 'Medium', 'High', 'Critical'].includes(severity) ? severity : 'Medium';
    const vendor = db.prepare('SELECT id, vendor_name, user_id, created_by_company_id FROM vendors WHERE id = ?').get(Number(vendor_id)) as
      | { id: number; vendor_name: string; user_id: number | null; created_by_company_id: number | null }
      | undefined;
    if (!vendor) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }
    if (!isVendorAccessibleToCompany(vendor, authUser.company_id)) {
      res.status(403).json({ error: 'Selected vendor is outside your company scope.' });
      return;
    }

    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);
    let incidentId = 0;

    db.transaction(() => {
      const result = db.prepare(`
        INSERT INTO incidents (company_id, vendor_id, project_id, title, description, incident_date, severity, status, root_cause, is_demo)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'Open', ?, 0)
      `).run(
        authUser.company_id,
        vendor.id,
        project_id ? Number(project_id) : null,
        String(title).trim(),
        String(description).trim(),
        String(incident_date || new Date().toISOString().slice(0, 10)).slice(0, 10),
        validSeverity,
        String(root_cause || '').trim()
      );
      incidentId = Number(result.lastInsertRowid);

      const riskRes = recalculateVendorRisk(vendor.id, {
        triggerEvent: `${validSeverity} Incident Reported: ${String(title).trim()}`,
      });

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: authUser.company_id,
        actionType: 'INCIDENT_REPORTED',
        entityType: 'incident',
        entityId: incidentId,
        description: `Reported ${validSeverity} severity incident "${String(title).trim()}" for ${vendor.vendor_name}.`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { vendorId: vendor.id, severity: validSeverity, newRiskScore: riskRes.riskScore },
      });
    })();

    await notifyUser({
      userId: vendor.user_id,
      title: `Incident Reported (${validSeverity})`,
      message: `${String(title).trim()} — logged by ${authUser.full_name}.`,
      eventType: 'incident_reported',
      linkTab: 'incidents',
      emailSubject: `[VendorPulse] ${validSeverity} Severity Incident Reported`,
      emailHeadline: `New ${validSeverity} Incident Logged`,
      emailBody: `An incident titled "${String(title).trim()}" (${validSeverity} severity) has been reported.\n\nDetails: ${String(description).trim()}`,
    });

    res.status(201).json({ id: incidentId, message: 'Incident reported and risk score updated.' });
  });

  router.patch('/incidents/:id', requireAuth, requireRole('company'), async (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const authUser = req.authUser!;
    const existing = db.prepare(`
      SELECT i.*, v.user_id AS vendor_user_id, v.vendor_name
      FROM incidents i
      JOIN vendors v ON v.id = i.vendor_id
      WHERE i.id = ? AND i.company_id = ?
    `).get(id, authUser.company_id) as Record<string, unknown> | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Incident not found or unauthorized.' });
      return;
    }

    const { status, resolution_details, severity, root_cause, resolution_evidence } = req.body || {};
    const nextStatus = ['Open', 'Under Investigation', 'Resolved'].includes(status) ? status : existing.status;
    const nextSeverity = ['Low', 'Medium', 'High', 'Critical'].includes(severity) ? severity : existing.severity;
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    db.transaction(() => {
      db.prepare(`
        UPDATE incidents
        SET status = ?, severity = ?, resolution_details = ?, root_cause = ?, resolution_evidence = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(
        nextStatus,
        nextSeverity,
        String(resolution_details ?? existing.resolution_details ?? '').trim(),
        String(root_cause ?? existing.root_cause ?? '').trim(),
        String(resolution_evidence ?? existing.resolution_evidence ?? '').trim(),
        id
      );

      const riskRes = recalculateVendorRisk(Number(existing.vendor_id), {
        triggerEvent: `Incident "${existing.title}" updated to ${nextStatus}`,
      });

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: authUser.company_id,
        actionType: 'INCIDENT_UPDATED',
        entityType: 'incident',
        entityId: id,
        description: `Updated incident "${existing.title}" to ${nextStatus} (${nextSeverity} severity).`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { vendorId: existing.vendor_id, status: nextStatus, newRiskScore: riskRes.riskScore },
      });
    })();

    await notifyUser({
      userId: existing.vendor_user_id as number | null,
      title: `Incident Status: ${nextStatus}`,
      message: `Incident "${existing.title}" updated to ${nextStatus}.`,
      eventType: 'incident_update',
      linkTab: 'incidents',
      emailSubject: `[VendorPulse] Incident Update: ${existing.title}`,
      emailHeadline: `Incident "${existing.title}" is now ${nextStatus}`,
      emailBody: `Status changed to ${nextStatus} (${nextSeverity} severity).${resolution_details ? `\n\nResolution notes: ${resolution_details}` : ''}`,
    });

    res.json({ message: 'Incident updated and risk recalculated.' });
  });

  // ==================== RISK ASSESSMENTS, TIMELINE & WHAT-IF SIMULATOR ====================
  router.get('/risk-assessments', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const isVendor = authUser.role === 'vendor';
    const rows = db.prepare(`
      SELECT v.id AS vendor_id, v.vendor_name, v.business_category, v.is_demo,
             vra.risk_score, vra.risk_category, vra.factors_json, vra.explanation, vra.recommendations_json, vra.updated_at
      FROM vendors v
      LEFT JOIN vendor_risk_assessments vra ON vra.vendor_id = v.id
      WHERE ${isVendor ? 'v.id = ?' : '(v.created_by_company_id IS NULL OR v.created_by_company_id = ?)'}
      ORDER BY vra.risk_score DESC
    `).all(isVendor ? authUser.vendor_id : authUser.company_id) as Array<Record<string, unknown>>;

    const parsed = rows.map((r) => {
      const factors = JSON.parse(String(r.factors_json || '[]'));
      const dataQuality = computeVendorDataQuality(Number(r.vendor_id), factors, {
        companyId: isVendor ? null : authUser.company_id,
        lastCalculatedAt: r.updated_at ? String(r.updated_at) : null,
      });
      return {
        ...r,
        factors,
        recommendations: JSON.parse(String(r.recommendations_json || '[]')),
        dataQuality,
      };
    });

    res.json(parsed);
  });

  router.post('/risk-assessments/:vendorId/recalculate', requireAuth, (req: AuthenticatedRequest, res) => {
    const vendorId = Number(req.params.vendorId);
    const authUser = req.authUser!;
    if (authUser.role === 'vendor' && authUser.vendor_id !== vendorId) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }
    const vendorRow = db.prepare('SELECT id, created_by_company_id FROM vendors WHERE id = ?').get(vendorId) as
      | { id: number; created_by_company_id: number | null }
      | undefined;
    if (!vendorRow) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }
    if (authUser.role === 'company' && !isVendorAccessibleToCompany(vendorRow, authUser.company_id)) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }

    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);
    let result: ReturnType<typeof recalculateVendorRisk> | null = null;

    db.transaction(() => {
      result = recalculateVendorRisk(vendorId, {
        triggerEvent: `Manual Risk Evaluation by ${authUser.full_name}`,
        forceRecordHistory: true,
      });
      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: authUser.company_id,
        actionType: 'VENDOR_RISK_RECALCULATED',
        entityType: 'vendor_risk',
        entityId: vendorId,
        description: `Evaluated vendor risk score: ${result.riskScore}/100 (${result.riskCategory}).`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { vendorId, score: result.riskScore },
      });
    })();

    res.json(result);
  });

  router.get('/risk-intelligence/timeline', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const isVendor = authUser.role === 'vendor';
    const requestedVendorId = req.query.vendorId ? Number(req.query.vendorId) : null;
    const vendorIdFilter = isVendor ? authUser.vendor_id : requestedVendorId;

    if (!isVendor && vendorIdFilter) {
      const targetVendor = db.prepare('SELECT created_by_company_id FROM vendors WHERE id = ?').get(vendorIdFilter) as
        | { created_by_company_id: number | null }
        | undefined;
      if (targetVendor && !isVendorAccessibleToCompany(targetVendor, authUser.company_id)) {
        res.status(403).json({ error: 'Unauthorized.' });
        return;
      }
    }

    const scopeClause = isVendor
      ? 'v.id = ?'
      : vendorIdFilter
      ? 'v.id = ? AND (v.created_by_company_id IS NULL OR v.created_by_company_id = ?)'
      : '(v.created_by_company_id IS NULL OR v.created_by_company_id = ?)';
    const scopeArgs = isVendor
      ? [authUser.vendor_id]
      : vendorIdFilter
      ? [vendorIdFilter, authUser.company_id]
      : [authUser.company_id];

    const historyRows = db.prepare(`
      SELECT h.*, v.vendor_name, v.business_category
      FROM vendor_risk_history h
      JOIN vendors v ON v.id = h.vendor_id
      WHERE ${scopeClause}
      ORDER BY h.recorded_at ASC, h.id ASC
    `).all(...scopeArgs) as Array<Record<string, unknown>>;

    const parsedHistory = historyRows.map((h) => ({
      ...h,
      factors: JSON.parse(String(h.factors_json || '[]')),
    }));

    // Summarize improving vs deteriorating vendors based on earliest vs latest recorded snapshot
    const vendorSummaries = db.prepare(`
      SELECT v.id AS vendor_id, v.vendor_name, v.business_category, v.is_demo,
             vra.risk_score AS current_score, vra.risk_category AS current_category,
             (SELECT h1.risk_score FROM vendor_risk_history h1 WHERE h1.vendor_id = v.id ORDER BY h1.recorded_at ASC, h1.id ASC LIMIT 1) AS initial_score,
             (SELECT h2.score_delta FROM vendor_risk_history h2 WHERE h2.vendor_id = v.id ORDER BY h2.recorded_at DESC, h2.id DESC LIMIT 1) AS latest_delta,
             (SELECT h2.trigger_event FROM vendor_risk_history h2 WHERE h2.vendor_id = v.id ORDER BY h2.recorded_at DESC, h2.id DESC LIMIT 1) AS latest_trigger
      FROM vendors v
      LEFT JOIN vendor_risk_assessments vra ON vra.vendor_id = v.id
      WHERE ${scopeClause}
      ORDER BY vra.risk_score DESC
    `).all(...scopeArgs) as Array<Record<string, unknown>>;

    const trends = vendorSummaries.map((s) => {
      const current = Number(s.current_score ?? 0);
      const initial = Number(s.initial_score ?? current);
      const netChange = current - initial;
      const trajectory = netChange > 0 ? 'Deteriorating' : netChange < 0 ? 'Improving' : 'Stable';
      return {
        ...s,
        net_change: netChange,
        trajectory,
      };
    });

    res.json({
      timeline: parsedHistory,
      trends,
    });
  });

  router.post('/risk-intelligence/simulate', requireAuth, requireRole('company'), (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const { vendorId, scenario } = req.body || {};
    const vId = Number(vendorId);
    const vendor = db.prepare('SELECT id, vendor_name, created_by_company_id FROM vendors WHERE id = ?').get(vId) as
      | { id: number; vendor_name: string; created_by_company_id: number | null }
      | undefined;

    if (!vendor) {
      res.status(404).json({ error: 'Selected vendor not found.' });
      return;
    }
    if (!isVendorAccessibleToCompany(vendor, authUser.company_id)) {
      res.status(403).json({ error: 'Selected vendor is outside your company scope.' });
      return;
    }

    const simulation = simulateVendorRisk(vId, scenario || {});
    res.json({
      vendorName: vendor.vendor_name,
      ...simulation,
    });
  });

  // ==================== CORRECTIVE ACTIONS MANAGEMENT ====================
  router.get('/corrective-actions', requireAuth, (req: AuthenticatedRequest, res) => {
    syncOverdueCorrectiveActions();
    const authUser = req.authUser!;
    const isCompany = authUser.role === 'company';
    const statusFilter = String(req.query.status || '').trim();

    let rows = db.prepare(`
      SELECT ca.*, c.company_name, v.vendor_name, v.business_category,
             vra.risk_score, vra.risk_category
      FROM corrective_actions ca
      JOIN companies c ON c.id = ca.company_id
      JOIN vendors v ON v.id = ca.vendor_id
      LEFT JOIN vendor_risk_assessments vra ON vra.vendor_id = ca.vendor_id
      WHERE ${isCompany ? 'ca.company_id = ?' : 'ca.vendor_id = ?'}
      ORDER BY ca.id DESC
    `).all(isCompany ? authUser.company_id : authUser.vendor_id) as Array<Record<string, unknown>>;

    if (statusFilter && statusFilter !== 'All') {
      rows = rows.filter((r) => r.status === statusFilter);
    }

    const enriched = rows.map((ca) => {
      const updates = db.prepare(`
        SELECT * FROM corrective_action_updates WHERE action_id = ? ORDER BY id DESC
      `).all(ca.id);
      return { ...ca, updates };
    });

    res.json(enriched);
  });

  router.post('/corrective-actions', requireAuth, requireRole('company'), async (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const { vendor_id, title, description, related_risk_factor, assigned_party, due_date, priority } = req.body || {};

    if (!vendor_id || !String(title || '').trim() || !String(description || '').trim() || !due_date) {
      res.status(400).json({ error: 'Vendor, title, description, and due date are required.' });
      return;
    }

    const vendor = db.prepare('SELECT id, vendor_name, user_id, created_by_company_id FROM vendors WHERE id = ?').get(Number(vendor_id)) as
      | { id: number; vendor_name: string; user_id: number | null; created_by_company_id: number | null }
      | undefined;
    if (!vendor) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }
    if (!isVendorAccessibleToCompany(vendor, authUser.company_id)) {
      res.status(403).json({ error: 'Selected vendor is outside your company scope.' });
      return;
    }

    const cleanPriority = ['Low', 'Medium', 'High', 'Critical'].includes(priority) ? priority : 'Medium';
    const today = new Date().toISOString().slice(0, 10);
    const cleanDue = String(due_date).slice(0, 10);
    const initialStatus = cleanDue < today ? 'Overdue' : 'Pending';
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);
    let actionId = 0;

    db.transaction(() => {
      const resInsert = db.prepare(`
        INSERT INTO corrective_actions (
          company_id, vendor_id, title, description, related_risk_factor, assigned_party,
          due_date, priority, status, is_demo
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `).run(
        authUser.company_id,
        vendor.id,
        String(title).trim(),
        String(description).trim(),
        String(related_risk_factor || 'Operational Risk').trim(),
        String(assigned_party || vendor.vendor_name).trim(),
        cleanDue,
        cleanPriority,
        initialStatus
      );
      actionId = Number(resInsert.lastInsertRowid);

      db.prepare(`
        INSERT INTO corrective_action_updates (action_id, actor_user_id, actor_name, actor_role, status_after, note)
        VALUES (?, ?, ?, 'company', ?, ?)
      `).run(actionId, authUser.id, authUser.full_name, initialStatus, `Corrective action created (Priority: ${cleanPriority}, Due: ${cleanDue}).`);

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: authUser.company_id,
        actionType: 'CORRECTIVE_ACTION_CREATED',
        entityType: 'corrective_action',
        entityId: actionId,
        description: `Assigned corrective action "${String(title).trim()}" to ${vendor.vendor_name} (${cleanPriority}).`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { vendorId: vendor.id, priority: cleanPriority },
      });
    })();

    await notifyUser({
      userId: vendor.user_id,
      title: `New Corrective Action Assigned (${cleanPriority})`,
      message: `"${String(title).trim()}" due by ${cleanDue}.`,
      eventType: 'corrective_action',
      linkTab: 'corrective',
      emailSubject: `[VendorPulse] Corrective Action Assigned: ${String(title).trim()}`,
      emailHeadline: `Corrective Action Required (${cleanPriority})`,
      emailBody: `You have been assigned corrective action "${String(title).trim()}" linked to "${String(related_risk_factor || 'Operational Risk').trim()}". Due date: ${cleanDue}.\n\nDetails: ${String(description).trim()}`,
    });

    res.status(201).json({ id: actionId, message: 'Corrective action assigned.' });
  });

  router.patch(
    '/corrective-actions/:id/vendor-update',
    requireAuth,
    requireRole('vendor'),
    upload.single('evidence_file'),
    async (req: AuthenticatedRequest, res) => {
      const actionId = Number(req.params.id);
      const authUser = req.authUser!;
      const action = db.prepare(`
        SELECT ca.*, c.user_id AS company_user_id, v.vendor_name
        FROM corrective_actions ca
        JOIN companies c ON c.id = ca.company_id
        JOIN vendors v ON v.id = ca.vendor_id
        WHERE ca.id = ? AND ca.vendor_id = ?
      `).get(actionId, authUser.vendor_id) as Record<string, unknown> | undefined;

      if (!action) {
        res.status(404).json({ error: 'Corrective action not found.' });
        return;
      }
      if (action.status === 'Completed') {
        res.status(400).json({ error: 'Completed corrective actions cannot be modified.' });
        return;
      }

      const { status, vendor_notes } = req.body || {};
      const nextStatus = status === 'Submitted for Review' ? 'Submitted for Review' : 'In Progress';
      const cleanNotes = String(vendor_notes || '').trim();
      if (!cleanNotes && !req.file) {
        res.status(400).json({ error: 'Provide progress notes or upload supporting evidence.' });
        return;
      }

      const file = req.file;
      const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

      db.transaction(() => {
        db.prepare(`
          UPDATE corrective_actions
          SET status = ?,
              vendor_notes = ?,
              evidence_file_path = CASE WHEN ? != '' THEN ? ELSE evidence_file_path END,
              evidence_original_filename = CASE WHEN ? != '' THEN ? ELSE evidence_original_filename END,
              updated_at = datetime('now')
          WHERE id = ?
        `).run(
          nextStatus,
          cleanNotes || String(action.vendor_notes || ''),
          file ? file.filename : '',
          file ? file.filename : '',
          file ? file.originalname : '',
          file ? file.originalname : '',
          actionId
        );

        db.prepare(`
          INSERT INTO corrective_action_updates (action_id, actor_user_id, actor_name, actor_role, status_after, note, evidence_filename)
          VALUES (?, ?, ?, 'vendor', ?, ?, ?)
        `).run(
          actionId,
          authUser.id,
          authUser.full_name,
          nextStatus,
          cleanNotes || 'Uploaded supporting evidence.',
          file ? file.originalname : ''
        );

        recordAuditLog({
          actorUserId: authUser.id,
          actorEmail: authUser.email,
          actorRole: authUser.role,
          organizationCompanyId: Number(action.company_id),
          actionType: 'CORRECTIVE_ACTION_UPDATED',
          entityType: 'corrective_action',
          entityId: actionId,
          description: `Vendor updated corrective action "${action.title}" to ${nextStatus}.`,
          ipAddress,
          userAgent,
          sessionRef: authUser.session_ref,
          metadata: { vendorId: authUser.vendor_id, status: nextStatus },
        });
      })();

      await notifyUser({
        userId: action.company_user_id as number,
        title:
          nextStatus === 'Submitted for Review'
            ? `Corrective Action Ready for Review`
            : `Corrective Action Progress Update`,
        message: `${action.vendor_name} updated "${action.title}" to ${nextStatus}.`,
        eventType: 'corrective_action',
        linkTab: 'corrective',
        emailSubject: `[VendorPulse] Corrective Action Update: ${action.title}`,
        emailHeadline: `${action.vendor_name} updated corrective action`,
        emailBody: `Corrective action "${action.title}" is now ${nextStatus}.\n\nVendor notes: ${cleanNotes}`,
      });

      res.json({ message: `Corrective action updated to ${nextStatus}.` });
    }
  );

  router.patch('/corrective-actions/:id/company-review', requireAuth, requireRole('company'), async (req: AuthenticatedRequest, res) => {
    const actionId = Number(req.params.id);
    const authUser = req.authUser!;
    const action = db.prepare(`
      SELECT ca.*, v.user_id AS vendor_user_id, v.vendor_name
      FROM corrective_actions ca
      JOIN vendors v ON v.id = ca.vendor_id
      WHERE ca.id = ? AND ca.company_id = ?
    `).get(actionId, authUser.company_id) as Record<string, unknown> | undefined;

    if (!action) {
      res.status(404).json({ error: 'Corrective action not found.' });
      return;
    }

    const { decision, company_review_notes } = req.body || {};
    if (decision !== 'Approve' && decision !== 'Reject') {
      res.status(400).json({ error: 'Decision must be Approve or Reject.' });
      return;
    }

    const nextStatus = decision === 'Approve' ? 'Completed' : 'In Progress';
    const cleanNotes = String(company_review_notes || '').trim();
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);
    let riskAfter: ReturnType<typeof recalculateVendorRisk> | null = null;

    db.transaction(() => {
      db.prepare(`
        UPDATE corrective_actions
        SET status = ?,
            company_review_notes = ?,
            completed_at = CASE WHEN ? = 'Completed' THEN datetime('now') ELSE NULL END,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(nextStatus, cleanNotes, nextStatus, actionId);

      db.prepare(`
        INSERT INTO corrective_action_updates (action_id, actor_user_id, actor_name, actor_role, status_after, note)
        VALUES (?, ?, ?, 'company', ?, ?)
      `).run(
        actionId,
        authUser.id,
        authUser.full_name,
        nextStatus,
        cleanNotes || (decision === 'Approve' ? 'Approved completion.' : 'Returned for additional remediation.')
      );

      // Recalculate vendor risk strictly from underlying real factors (projects, milestones, compliance, incidents)
      riskAfter = recalculateVendorRisk(Number(action.vendor_id), {
        triggerEvent:
          decision === 'Approve'
            ? `Corrective Action "${action.title}" Completed — Underlying Factors Re-evaluated`
            : `Corrective Action "${action.title}" Returned for Remediation`,
        forceRecordHistory: decision === 'Approve',
      });

      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: authUser.company_id,
        actionType: decision === 'Approve' ? 'CORRECTIVE_ACTION_COMPLETED' : 'CORRECTIVE_ACTION_REJECTED',
        entityType: 'corrective_action',
        entityId: actionId,
        description: `${decision === 'Approve' ? 'Approved completion of' : 'Returned'} corrective action "${action.title}" for ${action.vendor_name}.`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: { vendorId: action.vendor_id, riskScoreAfter: riskAfter.riskScore },
      });
    })();

    await notifyUser({
      userId: action.vendor_user_id as number | null,
      title: decision === 'Approve' ? `Corrective Action Approved` : `Corrective Action Returned`,
      message: `"${action.title}" was ${decision === 'Approve' ? 'marked Completed' : 'returned to In Progress'}.`,
      eventType: 'corrective_action',
      linkTab: 'corrective',
      emailSubject: `[VendorPulse] Corrective Action ${decision === 'Approve' ? 'Completed' : 'Returned'}: ${action.title}`,
      emailHeadline: `Corrective Action ${decision === 'Approve' ? 'Approved' : 'Requires Additional Work'}`,
      emailBody: `Your corrective action "${action.title}" was ${decision === 'Approve' ? 'approved and marked Completed' : 'returned to In Progress'}.${cleanNotes ? `\n\nReviewer notes: ${cleanNotes}` : ''}`,
    });

    res.json({
      message: decision === 'Approve' ? 'Corrective action marked Completed.' : 'Corrective action returned to vendor.',
      riskAssessment: riskAfter,
    });
  });

  router.get('/corrective-actions/:id/evidence', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const authUser = req.authUser!;
    const row = db.prepare(`SELECT company_id, vendor_id, evidence_file_path, evidence_original_filename FROM corrective_actions WHERE id = ?`).get(id) as
      | { company_id: number; vendor_id: number; evidence_file_path: string; evidence_original_filename: string }
      | undefined;
    if (!row || !row.evidence_file_path) {
      res.status(404).json({ error: 'Evidence file not found.' });
      return;
    }
    const allowed =
      (authUser.role === 'company' && row.company_id === authUser.company_id) ||
      (authUser.role === 'vendor' && row.vendor_id === authUser.vendor_id);
    if (!allowed) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }
    const resolved = path.resolve(uploadsDir, row.evidence_file_path);
    if (!resolved.startsWith(uploadsDir + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Evidence file missing from server.' });
      return;
    }
    res.download(resolved, row.evidence_original_filename || 'evidence-file');
  });

  // ==================== APPEND-ONLY SECURITY & AUDIT LOGS ====================
  function queryScopedAuditLogs(req: AuthenticatedRequest) {
    const authUser = req.authUser!;
    const search = String(req.query.search || '').trim().toLowerCase();
    const actionType = String(req.query.action_type || '').trim();
    const actorFilter = String(req.query.actor || '').trim().toLowerCase();
    const dateFrom = String(req.query.date_from || '').trim();
    const dateTo = String(req.query.date_to || '').trim();

    let allRows: Array<Record<string, unknown>>;
    if (authUser.role === 'company') {
      allRows = db.prepare(`
        SELECT *
        FROM audit_logs
        WHERE organization_company_id = ? OR actor_user_id = ?
        ORDER BY id DESC
      `).all(authUser.company_id, authUser.id) as Array<Record<string, unknown>>;
    } else {
      allRows = db.prepare(`
        SELECT *
        FROM audit_logs
        WHERE actor_user_id = ?
           OR (entity_type IN ('corrective_action', 'incident', 'vendor_risk') AND json_extract(metadata_json, '$.vendorId') = ?)
        ORDER BY id DESC
      `).all(authUser.id, authUser.vendor_id) as Array<Record<string, unknown>>;
    }

    const actionTypes = Array.from(new Set(allRows.map((r) => String(r.action_type)))).sort();

    let filtered = allRows;
    if (search) {
      filtered = filtered.filter((r) =>
        `${r.action_type} ${r.entity_type} ${r.entity_id} ${r.description} ${r.actor_email} ${r.ip_address}`
          .toLowerCase()
          .includes(search)
      );
    }
    if (actionType && actionType !== 'All') {
      filtered = filtered.filter((r) => r.action_type === actionType);
    }
    if (actorFilter) {
      filtered = filtered.filter((r) => String(r.actor_email || '').toLowerCase().includes(actorFilter));
    }
    if (dateFrom) {
      filtered = filtered.filter((r) => String(r.created_at).slice(0, 10) >= dateFrom);
    }
    if (dateTo) {
      filtered = filtered.filter((r) => String(r.created_at).slice(0, 10) <= dateTo);
    }

    return { filtered, actionTypes };
  }

  router.get('/audit-logs', requireAuth, (req: AuthenticatedRequest, res) => {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(5, Number(req.query.limit || 20)));
    const { filtered, actionTypes } = queryScopedAuditLogs(req);

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const items = filtered.slice((safePage - 1) * limit, safePage * limit).map((r) => ({
      ...r,
      metadata: JSON.parse(String(r.metadata_json || '{}')),
    }));

    res.json({
      items,
      total,
      page: safePage,
      limit,
      totalPages,
      actionTypes,
    });
  });

  router.get('/audit-logs/export', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const { filtered } = queryScopedAuditLogs(req);
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    recordAuditLog({
      actorUserId: authUser.id,
      actorEmail: authUser.email,
      actorRole: authUser.role,
      organizationCompanyId: authUser.company_id,
      actionType: 'AUDIT_LOGS_EXPORTED',
      entityType: 'audit_logs',
      entityId: String(filtered.length),
      description: `Exported ${filtered.length} scoped audit log entries as CSV.`,
      ipAddress,
      userAgent,
      sessionRef: authUser.session_ref,
      metadata: { rowCount: filtered.length },
    });

    const csv = buildAuditLogsCsv(
      filtered as Array<{
        id: number;
        created_at: string;
        action_type: string;
        actor_email: string;
        actor_role: string;
        entity_type: string;
        entity_id: string;
        description: string;
        ip_address: string;
        session_ref: string;
      }>
    );
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="vendorpulse-audit-logs-${stamp}.csv"`);
    res.send(csv);
  });

  // ==================== NOTIFICATIONS & PREFERENCES ====================
  router.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
    const category = String(req.query.category || '').trim();
    const unreadOnly = String(req.query.unread_only || '').trim() === 'true';

    let rows = db.prepare(`
      SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 100
    `).all(req.authUser!.id) as Array<Record<string, unknown>>;

    rows = rows.map((r) => ({
      ...r,
      category:
        r.category && r.category !== 'system'
          ? r.category
          : mapEventToNotificationCategory(String(r.event_type || '')),
    }));

    if (category && category !== 'all') {
      rows = rows.filter((r) => r.category === category);
    }
    if (unreadOnly) {
      rows = rows.filter((r) => !r.is_read);
    }

    res.json(rows);
  });

  router.get('/notifications/preferences', requireAuth, (req: AuthenticatedRequest, res) => {
    const row = db
      .prepare('SELECT notification_preferences_json FROM users WHERE id = ?')
      .get(req.authUser!.id) as { notification_preferences_json?: string } | undefined;
    res.json(parseNotificationPreferences(row?.notification_preferences_json));
  });

  router.put('/notifications/preferences', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const body = req.body || {};
    const nextPrefs: NotificationPreferences = {
      contract_expiry: Boolean(body.contract_expiry ?? true),
      compliance_expiry: Boolean(body.compliance_expiry ?? true),
      incidents: Boolean(body.incidents ?? true),
      corrective_actions: Boolean(body.corrective_actions ?? true),
      projects: Boolean(body.projects ?? true),
      reviews: Boolean(body.reviews ?? true),
      email_digest: Boolean(body.email_digest ?? true),
    };
    const { ipAddress, userAgent } = extractRequestNetworkMeta(req);

    db.transaction(() => {
      db.prepare('UPDATE users SET notification_preferences_json = ? WHERE id = ?').run(
        JSON.stringify(nextPrefs),
        authUser.id
      );
      recordAuditLog({
        actorUserId: authUser.id,
        actorEmail: authUser.email,
        actorRole: authUser.role,
        organizationCompanyId: getActorCompanyId(authUser),
        actionType: 'NOTIFICATION_PREFERENCES_UPDATED',
        entityType: 'user',
        entityId: authUser.id,
        description: `Updated alert & email notification preferences.`,
        ipAddress,
        userAgent,
        sessionRef: authUser.session_ref,
        metadata: nextPrefs as unknown as Record<string, unknown>,
      });
    })();

    res.json(nextPrefs);
  });

  router.patch('/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(Number(req.params.id), req.authUser!.id);
    res.json({ message: 'Marked as read.' });
  });

  router.post('/notifications/mark-all-read', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(req.authUser!.id);
    res.json({ message: 'All notifications marked as read.' });
  });

  return router;
}
