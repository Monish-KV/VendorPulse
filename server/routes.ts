import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express from 'express';
import multer from 'multer';
import db from './db.ts';
import {
  type AuthenticatedRequest,
  clearSessionCookie,
  extractRequestToken,
  requireAuth,
  requireRole,
  setSessionCookie,
  signSessionToken,
  verifySessionToken,
} from './auth.ts';
import { getEmailConfigStatus, sendVendorPulseEmail } from './emailService.ts';
import { recalculateVendorRisk, syncOverdueProjects } from './riskEngine.ts';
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
  limits: { fileSize: 8 * 1024 * 1024 }, // 8MB max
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
  const user = db.prepare('SELECT id, email, email_verified, is_demo FROM users WHERE id = ?').get(params.userId) as
    | { id: number; email: string; email_verified: number; is_demo: number }
    | undefined;
  if (!user) return;

  let emailStatus: 'sent' | 'not_configured' | 'failed' | 'in_app_only' = 'in_app_only';
  if (user.email_verified && !user.email.endsWith('.local')) {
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
    INSERT INTO notifications (user_id, title, message, event_type, link_tab, email_status, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(user.id, params.title, params.message, params.eventType, params.linkTab, emailStatus, user.is_demo);
}

export async function runAutomatedExpiryChecks(): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const in7Days = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const in14Days = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

  syncOverdueProjects();

  // Expire past contracts
  db.prepare(`
    UPDATE contracts
    SET status = 'Expired'
    WHERE end_date < ? AND status IN ('Active', 'Expiring Soon')
  `).run(today);

  // Flag contracts expiring within 7 days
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

  // Flag compliance docs expiring within 14 days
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
    recalculateVendorRisk(doc.vendor_id);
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

export function createApiRouter(): express.Router {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', email: getEmailConfigStatus() });
  });

  router.get('/email-status', (_req, res) => {
    res.json(getEmailConfigStatus());
  });

  // ==================== AUTH ROUTES ====================
  router.post('/auth/register', async (req, res) => {
    try {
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
        res.status(400).json({ error: 'Please provide a valid email address.' });
        return;
      }
      if (cleanPassword.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters long.' });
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
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const passwordHash = hashPassword(cleanPassword);
      const otp = generateOtp();
      const expiresAt = addMinutesIso(30);

      const tx = db.transaction(() => {
        const uRes = db.prepare(`
          INSERT INTO users (email, password_hash, role, full_name, email_verified, is_demo)
          VALUES (?, ?, ?, ?, 0, 0)
        `).run(cleanEmail, passwordHash, role, cleanName);
        const userId = Number(uRes.lastInsertRowid);

        if (role === 'company') {
          db.prepare(`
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
          recalculateVendorRisk(Number(vRes.lastInsertRowid));
        }

        db.prepare(`
          INSERT INTO auth_tokens (user_id, token_type, otp_code, token_hash, expires_at)
          VALUES (?, 'verify_email', ?, ?, ?)
        `).run(userId, otp, hashToken(otp), expiresAt);

        return userId;
      });

      tx();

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

    if (!cleanEmail || !cleanOtp) {
      res.status(400).json({ error: 'Email and 6-digit verification code are required.' });
      return;
    }

    const user = db.prepare('SELECT id, role, email_verified FROM users WHERE email = ?').get(cleanEmail) as
      | { id: number; role: 'company' | 'vendor'; email_verified: number }
      | undefined;

    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    const tokenRow = db.prepare(`
      SELECT id, token_hash, expires_at
      FROM auth_tokens
      WHERE user_id = ? AND token_type = 'verify_email' AND used = 0
      ORDER BY id DESC LIMIT 1
    `).get(user.id) as { id: number; token_hash: string; expires_at: string } | undefined;

    if (!tokenRow || new Date(tokenRow.expires_at).getTime() < Date.now()) {
      res.status(400).json({ error: 'Verification code is invalid or expired. Please request a new one.' });
      return;
    }

    if (hashToken(cleanOtp) !== tokenRow.token_hash) {
      res.status(400).json({ error: 'Incorrect verification code.' });
      return;
    }

    db.prepare(`UPDATE auth_tokens SET used = 1 WHERE id = ?`).run(tokenRow.id);
    db.prepare(`UPDATE users SET email_verified = 1 WHERE id = ?`).run(user.id);

    const sessionToken = signSessionToken({ userId: user.id, role: user.role });
    setSessionCookie(req, res, sessionToken);

    res.json({
      message: 'Email verified successfully.',
      token: sessionToken,
      ...buildUserContext(user.id),
    });
  });

  router.post('/auth/resend-verification', async (req, res) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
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

    if (!cleanEmail || !cleanPassword) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const user = db.prepare('SELECT id, email, password_hash, role, email_verified FROM users WHERE email = ?').get(cleanEmail) as
      | { id: number; email: string; password_hash: string; role: 'company' | 'vendor'; email_verified: number }
      | undefined;

    if (!user || !verifyPassword(cleanPassword, user.password_hash)) {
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

    await runAutomatedExpiryChecks();

    const token = signSessionToken({ userId: user.id, role: user.role });
    setSessionCookie(req, res, token);

    res.json({
      token,
      ...buildUserContext(user.id),
    });
  });

  router.post('/auth/forgot-password', async (req, res) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const user = db.prepare('SELECT id, full_name FROM users WHERE email = ?').get(cleanEmail) as
      | { id: number; full_name: string }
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

    if (!cleanEmail || !cleanOtp || newPassword.length < 8) {
      res.status(400).json({ error: 'Valid email, reset code, and a new password (min 8 chars) are required.' });
      return;
    }

    const user = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail) as { id: number } | undefined;
    if (!user) {
      res.status(400).json({ error: 'Invalid reset request.' });
      return;
    }

    const tokenRow = db.prepare(`
      SELECT id, token_hash, expires_at
      FROM auth_tokens
      WHERE user_id = ? AND token_type = 'reset_password' AND used = 0
      ORDER BY id DESC LIMIT 1
    `).get(user.id) as { id: number; token_hash: string; expires_at: string } | undefined;

    if (!tokenRow || new Date(tokenRow.expires_at).getTime() < Date.now()) {
      res.status(400).json({ error: 'Reset code is invalid or has expired.' });
      return;
    }

    if (hashToken(cleanOtp) !== tokenRow.token_hash) {
      res.status(400).json({ error: 'Incorrect reset code.' });
      return;
    }

    db.prepare(`UPDATE auth_tokens SET used = 1 WHERE id = ?`).run(tokenRow.id);
    db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(hashPassword(newPassword), user.id);

    res.json({ message: 'Password updated successfully. You can now log in.' });
  });

  router.post('/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ message: 'Logged out.' });
  });

  router.get('/auth/me', (req, res) => {
    const { token } = extractRequestToken(req);
    if (!token) {
      res.status(401).json({ error: 'Not authenticated.' });
      return;
    }
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Session expired.' });
      return;
    }
    const ctx = buildUserContext(payload.userId);
    if (!ctx || !ctx.user.email_verified) {
      res.status(401).json({ error: 'Account unavailable or unverified.' });
      return;
    }
    res.json({ token, ...ctx });
  });

  // ==================== PROFILE UPDATES ====================
  router.put('/profile/company', requireAuth, requireRole('company'), (req: AuthenticatedRequest, res) => {
    const { company_name, industry, website, phone, address, description, full_name } = req.body || {};
    if (!String(company_name || '').trim()) {
      res.status(400).json({ error: 'Company name is required.' });
      return;
    }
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
      req.authUser!.company_id
    );
    if (String(full_name || '').trim()) {
      db.prepare(`UPDATE users SET full_name = ? WHERE id = ?`).run(String(full_name).trim(), req.authUser!.id);
    }
    res.json(buildUserContext(req.authUser!.id));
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
    db.prepare(`
      UPDATE vendors
      SET vendor_name = ?, business_category = ?, services_offered = ?, contact_name = ?,
          phone = ?, location = ?, years_experience = ?, description = ?
      WHERE id = ?
    `).run(
      String(vendor_name).trim(),
      String(business_category || 'Consulting').trim(),
      String(services_offered || '').trim(),
      String(contact_name || req.authUser!.full_name).trim(),
      String(phone || '').trim(),
      String(location || '').trim(),
      Math.max(0, Number(years_experience || 1)),
      String(description || '').trim(),
      req.authUser!.vendor_id
    );
    if (String(contact_name || '').trim()) {
      db.prepare(`UPDATE users SET full_name = ? WHERE id = ?`).run(String(contact_name).trim(), req.authUser!.id);
    }
    res.json(buildUserContext(req.authUser!.id));
  });

  // ==================== DASHBOARDS ====================
  router.get('/dashboard/company', requireAuth, requireRole('company'), async (req: AuthenticatedRequest, res) => {
    await runAutomatedExpiryChecks();
    const companyId = req.authUser!.company_id!;

    const totalVendors = (db.prepare('SELECT COUNT(*) AS c FROM vendors').get() as { c: number }).c;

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

    const pendingApps = (db.prepare(`
      SELECT COUNT(*) AS c
      FROM work_applications wa
      JOIN work_opportunities wo ON wo.id = wa.opportunity_id
      WHERE wo.company_id = ? AND wa.status = 'Pending'
    `).get(companyId) as { c: number }).c;

    const contractSummary = db.prepare(`
      SELECT
        COUNT(*) AS total_contracts,
        SUM(CASE WHEN status = 'Expiring Soon' THEN 1 ELSE 0 END) AS expiring_soon,
        COALESCE(SUM(total_amount), 0) AS total_contract_value
      FROM contracts WHERE company_id = ?
    `).get(companyId) as { total_contracts: number; expiring_soon: number; total_contract_value: number };

    const totalPaid = (db.prepare(`
      SELECT COALESCE(SUM(amount), 0) AS total
      FROM payments WHERE company_id = ?
    `).get(companyId) as { total: number }).total;

    const outstandingPayments = Math.max(0, (contractSummary.total_contract_value || 0) - totalPaid);

    const riskDistribution = db.prepare(`
      SELECT risk_category AS category, COUNT(*) AS count
      FROM vendor_risk_assessments
      GROUP BY risk_category
    `).all() as Array<{ category: string; count: number }>;

    const avgVendorRating = db.prepare(`
      SELECT AVG(rating) AS avg_rating, COUNT(*) AS review_count
      FROM reviews WHERE reviewer_role = 'company'
    `).get() as { avg_rating: number | null; review_count: number };

    const ratingDistribution = db.prepare(`
      SELECT rating, COUNT(*) AS count
      FROM reviews WHERE reviewer_role = 'company'
      GROUP BY rating ORDER BY rating DESC
    `).all() as Array<{ rating: number; count: number }>;

    const paymentMonthly = db.prepare(`
      SELECT substr(payment_date, 1, 7) AS month, SUM(amount) AS paid
      FROM payments WHERE company_id = ?
      GROUP BY substr(payment_date, 1, 7)
      ORDER BY month ASC
    `).all(companyId) as Array<{ month: string; paid: number }>;

    const highRiskVendors = db.prepare(`
      SELECT v.id, v.vendor_name, v.business_category, vra.risk_score, vra.risk_category, vra.explanation
      FROM vendors v
      JOIN vendor_risk_assessments vra ON vra.vendor_id = v.id
      WHERE vra.risk_category IN ('High Risk', 'Medium Risk')
      ORDER BY vra.risk_score DESC LIMIT 5
    `).all();

    const topVendors = db.prepare(`
      SELECT v.id, v.vendor_name, v.business_category,
             COALESCE(AVG(r.rating), 0) AS avg_rating,
             COUNT(DISTINCT r.id) AS review_count,
             vra.risk_score, vra.risk_category
      FROM vendors v
      LEFT JOIN reviews r ON r.vendor_id = v.id AND r.reviewer_role = 'company'
      LEFT JOIN vendor_risk_assessments vra ON vra.vendor_id = v.id
      GROUP BY v.id
      ORDER BY avg_rating DESC, vra.risk_score ASC LIMIT 5
    `).all();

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

    res.json({
      metrics: {
        totalVendors,
        activeProjects: projectStats?.active || 0,
        completedProjects: projectStats?.completed || 0,
        delayedProjects: projectStats?.delayed || 0,
        pendingApplications: pendingApps,
        expiringContracts: contractSummary?.expiring_soon || 0,
        totalContractValue: contractSummary?.total_contract_value || 0,
        totalPaid,
        outstandingPayments,
        avgVendorRating: avgVendorRating?.avg_rating ? Number(avgVendorRating.avg_rating.toFixed(2)) : 0,
        totalVendorReviews: avgVendorRating?.review_count || 0,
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
      upcomingExpirations,
      recentNotifications,
      recentReviews,
      applicationBreakdown: [
        { name: 'Approved', value: appStats?.approved || 0 },
        { name: 'Pending', value: appStats?.pending || 0 },
        { name: 'Rejected', value: appStats?.rejected || 0 },
      ],
    });
  });

  // ==================== VENDOR DIRECTORY & MANAGEMENT ====================
  router.get('/vendors', requireAuth, (req: AuthenticatedRequest, res) => {
    const search = String(req.query.search || '').trim().toLowerCase();
    const category = String(req.query.category || '').trim();
    const riskLevel = String(req.query.risk || '').trim();
    const sort = String(req.query.sort || 'name').trim();

    let rows = db.prepare(`
      SELECT v.*,
        COALESCE(vra.risk_score, 0) AS risk_score,
        COALESCE(vra.risk_category, 'Low Risk') AS risk_category,
        vra.explanation AS risk_explanation,
        vra.factors_json,
        vra.recommendations_json,
        (SELECT COUNT(*) FROM projects p WHERE p.vendor_id = v.id AND p.status = 'Completed') AS completed_projects,
        (SELECT COUNT(*) FROM projects p WHERE p.vendor_id = v.id AND p.status IN ('Not Started', 'In Progress', 'Delayed')) AS active_projects,
        (SELECT COALESCE(AVG(r.rating), 0) FROM reviews r WHERE r.vendor_id = v.id AND r.reviewer_role = 'company') AS avg_rating,
        (SELECT COUNT(*) FROM reviews r WHERE r.vendor_id = v.id AND r.reviewer_role = 'company') AS review_count
      FROM vendors v
      LEFT JOIN vendor_risk_assessments vra ON vra.vendor_id = v.id
    `).all() as Array<Record<string, unknown>>;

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

  router.get('/vendors/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const vendor = db.prepare(`
      SELECT v.*,
        COALESCE(vra.risk_score, 0) AS risk_score,
        COALESCE(vra.risk_category, 'Low Risk') AS risk_category,
        vra.explanation AS risk_explanation,
        vra.factors_json,
        vra.recommendations_json,
        (SELECT COUNT(*) FROM projects p WHERE p.vendor_id = v.id AND p.status = 'Completed') AS completed_projects,
        (SELECT COALESCE(AVG(r.rating), 0) FROM reviews r WHERE r.vendor_id = v.id AND r.reviewer_role = 'company') AS avg_rating,
        (SELECT COUNT(*) FROM reviews r WHERE r.vendor_id = v.id AND r.reviewer_role = 'company') AS review_count
      FROM vendors v
      LEFT JOIN vendor_risk_assessments vra ON vra.vendor_id = v.id
      WHERE v.id = ?
    `).get(id) as Record<string, unknown> | undefined;

    if (!vendor) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }

    const reviews = db.prepare(`
      SELECT r.*, comp.company_name, p.title AS project_title
      FROM reviews r
      JOIN companies comp ON comp.id = r.company_id
      JOIN projects p ON p.id = r.project_id
      WHERE r.vendor_id = ? AND r.reviewer_role = 'company'
      ORDER BY r.id DESC
    `).all(id);

    const compliance = db.prepare(`
      SELECT id, document_name, category, upload_date, expiry_date, original_filename, notes
      FROM compliance_documents WHERE vendor_id = ? ORDER BY expiry_date ASC
    `).all(id);

    const projects = db.prepare(`
      SELECT p.id, p.title, p.status, p.progress_percent, p.deadline, comp.company_name
      FROM projects p
      JOIN companies comp ON comp.id = p.company_id
      WHERE p.vendor_id = ? ORDER BY p.id DESC
    `).all(id);

    res.json({ vendor, reviews, compliance, projects });
  });

  router.post('/vendors', requireAuth, requireRole('company'), (req: AuthenticatedRequest, res) => {
    const { vendor_name, business_category, services_offered, contact_name, contact_email, phone, location, years_experience, description } = req.body || {};
    if (!String(vendor_name || '').trim() || !isValidEmail(String(contact_email || '').trim())) {
      res.status(400).json({ error: 'Vendor name and valid contact email are required.' });
      return;
    }
    const result = db.prepare(`
      INSERT INTO vendors (created_by_company_id, vendor_name, business_category, services_offered, contact_name, contact_email, phone, location, years_experience, description, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `).run(
      req.authUser!.company_id,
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
    const vendorId = Number(result.lastInsertRowid);
    recalculateVendorRisk(vendorId);
    res.status(201).json({ id: vendorId, message: 'Vendor profile created.' });
  });

  router.put('/vendors/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM vendors WHERE id = ?').get(id) as
      | { id: number; user_id: number | null; created_by_company_id: number | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }
    const isOwnerVendor = req.authUser!.role === 'vendor' && existing.user_id === req.authUser!.id;
    const isCreatorCompany = req.authUser!.role === 'company' && existing.created_by_company_id === req.authUser!.company_id;
    if (!isOwnerVendor && !isCreatorCompany) {
      res.status(403).json({ error: 'You do not have permission to edit this vendor profile.' });
      return;
    }

    const { vendor_name, business_category, services_offered, contact_name, contact_email, phone, location, years_experience, description } = req.body || {};
    db.prepare(`
      UPDATE vendors
      SET vendor_name = ?, business_category = ?, services_offered = ?, contact_name = ?,
          contact_email = ?, phone = ?, location = ?, years_experience = ?, description = ?
      WHERE id = ?
    `).run(
      String(vendor_name || '').trim(),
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
    res.json({ message: 'Vendor profile updated.' });
  });

  router.delete('/vendors/:id', requireAuth, requireRole('company'), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT id, user_id, created_by_company_id FROM vendors WHERE id = ?').get(id) as
      | { id: number; user_id: number | null; created_by_company_id: number | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }
    if (existing.created_by_company_id !== req.authUser!.company_id) {
      res.status(403).json({ error: 'Only vendors registered directly by your company can be deleted.' });
      return;
    }
    db.prepare('DELETE FROM vendors WHERE id = ?').run(id);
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
      // Companies see all their own opportunities prominently (and can filter)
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
    const result = db.prepare(`
      INSERT INTO work_opportunities (company_id, title, category, description, requirements, budget, deadline, status, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Open', 0)
    `).run(
      req.authUser!.company_id,
      String(title).trim(),
      String(category || 'Cybersecurity & Cloud').trim(),
      String(description).trim(),
      String(requirements || '').trim(),
      Math.max(0, Number(budget || 0)),
      String(deadline).slice(0, 10)
    );
    res.status(201).json({ id: Number(result.lastInsertRowid), message: 'Work opportunity published.' });
  });

  router.put('/opportunities/:id', requireAuth, requireRole('company'), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT company_id FROM work_opportunities WHERE id = ?').get(id) as { company_id: number } | undefined;
    if (!existing || existing.company_id !== req.authUser!.company_id) {
      res.status(403).json({ error: 'Opportunity not found or unauthorized.' });
      return;
    }
    const { title, category, description, requirements, budget, deadline, status } = req.body || {};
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
    res.json({ message: 'Opportunity updated.' });
  });

  router.delete('/opportunities/:id', requireAuth, requireRole('company'), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT company_id FROM work_opportunities WHERE id = ?').get(id) as { company_id: number } | undefined;
    if (!existing || existing.company_id !== req.authUser!.company_id) {
      res.status(403).json({ error: 'Opportunity not found or unauthorized.' });
      return;
    }
    db.prepare('DELETE FROM work_opportunities WHERE id = ?').run(id);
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
    const vendorId = req.authUser!.vendor_id!;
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
    `).get(opportunityId) as { id: number; title: string; status: string; company_user_id: number; company_name: string } | undefined;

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

    const appRes = db.prepare(`
      INSERT INTO work_applications (opportunity_id, vendor_id, proposal, expected_cost, estimated_days, status, is_demo)
      VALUES (?, ?, ?, ?, ?, 'Pending', 0)
    `).run(opportunityId, vendorId, String(proposal).trim(), Number(expected_cost), Math.max(1, Number(estimated_days || 30)));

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

    res.status(201).json({ id: Number(appRes.lastInsertRowid), message: 'Application submitted successfully.' });
  });

  router.patch('/applications/:id/decision', requireAuth, requireRole('company'), async (req: AuthenticatedRequest, res) => {
    const appId = Number(req.params.id);
    const { decision, company_notes } = req.body || {};
    if (decision !== 'Approved' && decision !== 'Rejected') {
      res.status(400).json({ error: 'Decision must be Approved or Rejected.' });
      return;
    }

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

    if (!appRow || appRow.company_id !== req.authUser!.company_id) {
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

    const tx = db.transaction(() => {
      db.prepare(`
        UPDATE work_applications
        SET status = ?, company_notes = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(decision, String(company_notes || '').trim(), appId);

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
        `).run(createdProjectId, req.authUser!.id, req.authUser!.full_name, `Project automatically created upon approval of ${appRow.vendor_name}'s proposal.`);
      }
    });
    tx();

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
      (req.authUser!.role === 'company' && project.company_id === req.authUser!.company_id) ||
      (req.authUser!.role === 'vendor' && project.vendor_id === req.authUser!.vendor_id);
    if (!isAllowed) {
      res.status(403).json({ error: 'Unauthorized to update this project.' });
      return;
    }

    const { status, progress_percent, deadline } = req.body || {};
    const validStatuses = ['Not Started', 'In Progress', 'Completed', 'Delayed'];
    const nextStatus = validStatuses.includes(status) ? status : project.status;
    const nextProgress =
      nextStatus === 'Completed'
        ? 100
        : progress_percent !== undefined
        ? Math.max(0, Math.min(100, Number(progress_percent)))
        : Number(project.progress_percent);

    const nextDeadline =
      req.authUser!.role === 'company' && deadline ? String(deadline).slice(0, 10) : String(project.deadline);

    db.prepare(`
      UPDATE projects
      SET status = ?, progress_percent = ?, deadline = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(nextStatus, nextProgress, nextDeadline, projectId);

    db.prepare(`
      INSERT INTO project_history (project_id, actor_user_id, actor_name, event_summary)
      VALUES (?, ?, ?, ?)
    `).run(projectId, req.authUser!.id, req.authUser!.full_name, `Updated project status to "${nextStatus}" (${nextProgress}% complete).`);

    recalculateVendorRisk(Number(project.vendor_id));

    const targetUserId = req.authUser!.role === 'company' ? (project.vendor_user_id as number | null) : (project.company_user_id as number);
    await notifyUser({
      userId: targetUserId,
      title: `Project Update: ${project.title}`,
      message: `${req.authUser!.full_name} updated "${project.title}" to ${nextStatus} (${nextProgress}%).`,
      eventType: 'project_update',
      linkTab: 'projects',
      emailSubject: `[VendorPulse] Project Updated: ${project.title}`,
      emailHeadline: `Project "${project.title}" is now ${nextStatus}`,
      emailBody: `${req.authUser!.full_name} updated progress to ${nextProgress}% and status to ${nextStatus}.`,
    });

    res.json({ message: 'Project updated.' });
  });

  router.post('/projects/:id/milestones', requireAuth, (req: AuthenticatedRequest, res) => {
    const projectId = Number(req.params.id);
    const project = db.prepare('SELECT company_id, vendor_id FROM projects WHERE id = ?').get(projectId) as
      | { company_id: number; vendor_id: number }
      | undefined;

    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const isAllowed =
      (req.authUser!.role === 'company' && project.company_id === req.authUser!.company_id) ||
      (req.authUser!.role === 'vendor' && project.vendor_id === req.authUser!.vendor_id);
    if (!isAllowed) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }

    const { title, description, due_date } = req.body || {};
    if (!String(title || '').trim() || !due_date) {
      res.status(400).json({ error: 'Milestone title and due date are required.' });
      return;
    }

    const result = db.prepare(`
      INSERT INTO project_milestones (project_id, title, description, due_date, is_completed)
      VALUES (?, ?, ?, ?, 0)
    `).run(projectId, String(title).trim(), String(description || '').trim(), String(due_date).slice(0, 10));

    db.prepare(`
      INSERT INTO project_history (project_id, actor_user_id, actor_name, event_summary)
      VALUES (?, ?, ?, ?)
    `).run(projectId, req.authUser!.id, req.authUser!.full_name, `Added milestone "${String(title).trim()}" (due ${String(due_date).slice(0, 10)}).`);

    recalculateVendorRisk(project.vendor_id);
    res.status(201).json({ id: Number(result.lastInsertRowid), message: 'Milestone added.' });
  });

  router.patch('/milestones/:milestoneId', requireAuth, (req: AuthenticatedRequest, res) => {
    const milestoneId = Number(req.params.milestoneId);
    const row = db.prepare(`
      SELECT pm.*, p.company_id, p.vendor_id, p.deadline, p.status AS project_status
      FROM project_milestones pm
      JOIN projects p ON p.id = pm.project_id
      WHERE pm.id = ?
    `).get(milestoneId) as
      | { id: number; project_id: number; title: string; company_id: number; vendor_id: number; deadline: string; project_status: string; is_completed: number }
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'Milestone not found.' });
      return;
    }
    const isAllowed =
      (req.authUser!.role === 'company' && row.company_id === req.authUser!.company_id) ||
      (req.authUser!.role === 'vendor' && row.vendor_id === req.authUser!.vendor_id);
    if (!isAllowed) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }

    const nextCompleted = req.body?.is_completed ? 1 : 0;
    db.prepare(`
      UPDATE project_milestones
      SET is_completed = ?, completed_at = CASE WHEN ? = 1 THEN datetime('now') ELSE NULL END
      WHERE id = ?
    `).run(nextCompleted, nextCompleted, milestoneId);

    const stats = db.prepare(`
      SELECT COUNT(*) AS total, SUM(is_completed) AS done
      FROM project_milestones WHERE project_id = ?
    `).get(row.project_id) as { total: number; done: number };

    const progress = stats.total > 0 ? Math.round((stats.done / stats.total) * 100) : 0;
    const today = new Date().toISOString().slice(0, 10);
    let nextProjectStatus = row.project_status;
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

    db.prepare(`
      INSERT INTO project_history (project_id, actor_user_id, actor_name, event_summary)
      VALUES (?, ?, ?, ?)
    `).run(
      row.project_id,
      req.authUser!.id,
      req.authUser!.full_name,
      `${nextCompleted ? 'Completed' : 'Reopened'} milestone "${row.title}" (${progress}% project progress).`
    );

    recalculateVendorRisk(row.vendor_id);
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
    const { project_id, title, description, start_date, end_date, total_amount } = req.body || {};
    const project = db.prepare(`
      SELECT p.*, c.user_id AS company_user_id, c.company_name, v.user_id AS vendor_user_id, v.vendor_name
      FROM projects p
      JOIN companies c ON c.id = p.company_id
      JOIN vendors v ON v.id = p.vendor_id
      WHERE p.id = ? AND p.company_id = ?
    `).get(Number(project_id), req.authUser!.company_id) as Record<string, unknown> | undefined;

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

    const result = db.prepare(`
      INSERT INTO contracts (contract_code, project_id, company_id, vendor_id, title, description, start_date, end_date, total_amount, status, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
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
      status
    );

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
    res.status(201).json({ id: Number(result.lastInsertRowid), contract_code: contractCode, message: 'Contract created.' });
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
    const { contract_id, amount, payment_date, payment_method, reference_no, description } = req.body || {};
    const cleanAmount = Number(amount);

    const contract = db.prepare(`
      SELECT c.*, comp.user_id AS company_user_id, comp.company_name, v.user_id AS vendor_user_id, v.vendor_name,
        COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.contract_id = c.id), 0) AS total_paid
      FROM contracts c
      JOIN companies comp ON comp.id = c.company_id
      JOIN vendors v ON v.id = c.vendor_id
      WHERE c.id = ? AND c.company_id = ?
    `).get(Number(contract_id), req.authUser!.company_id) as Record<string, unknown> | undefined;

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
      String(reference_no || `PAY-${Date.now().toString().slice(-6)}`).trim(),
      String(description || '').trim()
    );

    const newOutstanding = Math.max(0, outstanding - cleanAmount);
    if (newOutstanding === 0) {
      db.prepare(`UPDATE contracts SET status = 'Completed' WHERE id = ?`).run(contract.id);
    }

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

    res.status(201).json({ id: Number(payRes.lastInsertRowid), remaining_balance: newOutstanding, message: 'Payment recorded.' });
  });

  // ==================== TWO-WAY REVIEWS & RATINGS ====================
  router.get('/reviews', requireAuth, (req: AuthenticatedRequest, res) => {
    const sort = String(req.query.sort || 'date_desc');
    const roleFilter = String(req.query.reviewer_role || 'all');

    let rows = db.prepare(`
      SELECT r.*, p.title AS project_title, comp.company_name, v.vendor_name, u.full_name AS reviewer_name
      FROM reviews r
      JOIN projects p ON p.id = r.project_id
      JOIN companies comp ON comp.id = r.company_id
      JOIN vendors v ON v.id = r.vendor_id
      JOIN users u ON u.id = r.reviewer_user_id
    `).all() as Array<Record<string, unknown>>;

    if (roleFilter === 'company' || roleFilter === 'vendor') {
      rows = rows.filter((r) => r.reviewer_role === roleFilter);
    }

    rows.sort((a, b) => {
      if (sort === 'rating_desc') return Number(b.rating) - Number(a.rating);
      if (sort === 'rating_asc') return Number(a.rating) - Number(b.rating);
      return Number(b.id) - Number(a.id);
    });

    // Also include completed projects eligible for review by current user
    const isCompany = req.authUser!.role === 'company';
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

    const isCompanyParty = req.authUser!.role === 'company' && project.company_id === req.authUser!.company_id;
    const isVendorParty = req.authUser!.role === 'vendor' && project.vendor_id === req.authUser!.vendor_id;
    if (!isCompanyParty && !isVendorParty) {
      res.status(403).json({ error: 'You are not a party on this completed project.' });
      return;
    }

    const duplicate = db.prepare('SELECT id FROM reviews WHERE project_id = ? AND reviewer_user_id = ?').get(project.id, req.authUser!.id);
    if (duplicate) {
      res.status(409).json({ error: 'You have already submitted a review for this project.' });
      return;
    }

    const revRes = db.prepare(`
      INSERT INTO reviews (project_id, reviewer_user_id, reviewer_role, company_id, vendor_id, rating, feedback, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0)
    `).run(project.id, req.authUser!.id, req.authUser!.role, project.company_id, project.vendor_id, cleanRating, cleanFeedback);

    // Recalculate vendor risk whenever a company reviews a vendor
    recalculateVendorRisk(Number(project.vendor_id));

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

    res.status(201).json({ id: Number(revRes.lastInsertRowid), message: 'Review published.' });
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
        ORDER BY cd.expiry_date ASC
      `).all() as Array<Record<string, unknown>>;
    }

    rows = rows.map((r) => {
      const exp = String(r.expiry_date);
      const status = exp < today ? 'Expired' : exp <= in14Days ? 'Expiring Soon' : 'Valid';
      return { ...r, status };
    });

    res.json(rows);
  });

  router.post('/compliance', requireAuth, requireRole('vendor'), upload.single('document_file'), async (req: AuthenticatedRequest, res) => {
    const { document_name, category, expiry_date, notes } = req.body || {};
    if (!String(document_name || '').trim() || !expiry_date) {
      res.status(400).json({ error: 'Document name and expiry date are required.' });
      return;
    }

    const vendorId = req.authUser!.vendor_id!;
    const today = new Date().toISOString().slice(0, 10);
    const file = req.file;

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

    recalculateVendorRisk(vendorId);
    await runAutomatedExpiryChecks();

    res.status(201).json({ id: Number(result.lastInsertRowid), message: 'Compliance document saved.' });
  });

  router.put('/compliance/:id', requireAuth, requireRole('vendor'), upload.single('document_file'), async (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM compliance_documents WHERE id = ? AND vendor_id = ?').get(id, req.authUser!.vendor_id) as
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

    recalculateVendorRisk(req.authUser!.vendor_id!);
    await runAutomatedExpiryChecks();
    res.json({ message: 'Compliance document updated.' });
  });

  router.delete('/compliance/:id', requireAuth, requireRole('vendor'), (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT id, file_path FROM compliance_documents WHERE id = ? AND vendor_id = ?').get(id, req.authUser!.vendor_id) as
      | { id: number; file_path: string }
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
    db.prepare('DELETE FROM compliance_documents WHERE id = ?').run(id);
    recalculateVendorRisk(req.authUser!.vendor_id!);
    res.json({ message: 'Compliance document deleted.' });
  });

  router.get('/compliance/:id/download', requireAuth, (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const doc = db.prepare('SELECT * FROM compliance_documents WHERE id = ?').get(id) as
      | { id: number; vendor_id: number; file_path: string; original_filename: string }
      | undefined;
    if (!doc || !doc.file_path) {
      res.status(404).json({ error: 'Uploaded file not found for this document.' });
      return;
    }
    if (req.authUser!.role === 'vendor' && doc.vendor_id !== req.authUser!.vendor_id) {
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
    const { vendor_id, project_id, title, description, incident_date, severity } = req.body || {};
    if (!vendor_id || !String(title || '').trim() || !String(description || '').trim()) {
      res.status(400).json({ error: 'Vendor, incident title, and description are required.' });
      return;
    }
    const validSeverity = ['Low', 'Medium', 'High', 'Critical'].includes(severity) ? severity : 'Medium';
    const vendor = db.prepare('SELECT id, vendor_name, user_id FROM vendors WHERE id = ?').get(Number(vendor_id)) as
      | { id: number; vendor_name: string; user_id: number | null }
      | undefined;
    if (!vendor) {
      res.status(404).json({ error: 'Vendor not found.' });
      return;
    }

    const result = db.prepare(`
      INSERT INTO incidents (company_id, vendor_id, project_id, title, description, incident_date, severity, status, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'Open', 0)
    `).run(
      req.authUser!.company_id,
      vendor.id,
      project_id ? Number(project_id) : null,
      String(title).trim(),
      String(description).trim(),
      String(incident_date || new Date().toISOString().slice(0, 10)).slice(0, 10),
      validSeverity
    );

    recalculateVendorRisk(vendor.id);

    await notifyUser({
      userId: vendor.user_id,
      title: `Incident Reported (${validSeverity})`,
      message: `${String(title).trim()} — logged by ${req.authUser!.full_name}.`,
      eventType: 'incident_reported',
      linkTab: 'incidents',
      emailSubject: `[VendorPulse] ${validSeverity} Severity Incident Reported`,
      emailHeadline: `New ${validSeverity} Incident Logged`,
      emailBody: `An incident titled "${String(title).trim()}" (${validSeverity} severity) has been reported.\n\nDetails: ${String(description).trim()}`,
    });

    res.status(201).json({ id: Number(result.lastInsertRowid), message: 'Incident reported and risk score updated.' });
  });

  router.patch('/incidents/:id', requireAuth, requireRole('company'), async (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare(`
      SELECT i.*, v.user_id AS vendor_user_id, v.vendor_name
      FROM incidents i
      JOIN vendors v ON v.id = i.vendor_id
      WHERE i.id = ? AND i.company_id = ?
    `).get(id, req.authUser!.company_id) as Record<string, unknown> | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Incident not found or unauthorized.' });
      return;
    }

    const { status, resolution_details, severity } = req.body || {};
    const nextStatus = ['Open', 'Under Investigation', 'Resolved'].includes(status) ? status : existing.status;
    const nextSeverity = ['Low', 'Medium', 'High', 'Critical'].includes(severity) ? severity : existing.severity;

    db.prepare(`
      UPDATE incidents
      SET status = ?, severity = ?, resolution_details = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(nextStatus, nextSeverity, String(resolution_details ?? existing.resolution_details ?? '').trim(), id);

    recalculateVendorRisk(Number(existing.vendor_id));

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

  // ==================== RISK ASSESSMENTS ====================
  router.get('/risk-assessments', requireAuth, (req: AuthenticatedRequest, res) => {
    const isVendor = req.authUser!.role === 'vendor';
    const rows = db.prepare(`
      SELECT v.id AS vendor_id, v.vendor_name, v.business_category, v.is_demo,
             vra.risk_score, vra.risk_category, vra.factors_json, vra.explanation, vra.recommendations_json, vra.updated_at
      FROM vendors v
      LEFT JOIN vendor_risk_assessments vra ON vra.vendor_id = v.id
      ${isVendor ? 'WHERE v.id = ?' : ''}
      ORDER BY vra.risk_score DESC
    `).all(...(isVendor ? [req.authUser!.vendor_id] : [])) as Array<Record<string, unknown>>;

    const parsed = rows.map((r) => ({
      ...r,
      factors: JSON.parse(String(r.factors_json || '[]')),
      recommendations: JSON.parse(String(r.recommendations_json || '[]')),
    }));

    res.json(parsed);
  });

  router.post('/risk-assessments/:vendorId/recalculate', requireAuth, (req: AuthenticatedRequest, res) => {
    const vendorId = Number(req.params.vendorId);
    if (req.authUser!.role === 'vendor' && req.authUser!.vendor_id !== vendorId) {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }
    const result = recalculateVendorRisk(vendorId);
    res.json(result);
  });

  // ==================== NOTIFICATIONS ====================
  router.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db.prepare(`
      SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50
    `).all(req.authUser!.id);
    res.json(rows);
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
