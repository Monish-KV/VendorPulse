# VendorPulse — Vendor Intelligence Control Center

VendorPulse is a full-stack B2B vendor operations, governance, and risk intelligence platform built with **React, TypeScript, Tailwind CSS, Express, SQLite (`better-sqlite3`), Recharts, Multer, and Nodemailer**.

---

## 1. Quick Start (Windows Laptop & Local Development)

### Prerequisites
- **Node.js 20+** (recommended Node 22 LTS)
- **npm** (included with Node.js)

### Installation & Startup
1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env`:
   ```bash
   copy .env.example .env
   ```
   *(On macOS/Linux: `cp .env.example .env`)*
3. Start the full-stack application (Express API + Vite frontend on port 3000):
   ```bash
   npm run dev
   ```
4. Open your browser to **http://localhost:3000**.

### Production Deployment
In production (`NODE_ENV=production`), `SESSION_SECRET` is strictly required (minimum 16 characters, no fallback secret):
```bash
export NODE_ENV=production
export SESSION_SECRET="replace-with-strong-random-32-char-secret"
npm run build
npm start
```

---

## 2. Database Setup & Additive Migrations

VendorPulse uses **SQLite (`vendorpulse.db`)** with `PRAGMA foreign_keys = ON` and additive migrations in `server/db.ts`. Existing tables (`users`, `auth_tokens`, `companies`, `vendors`, `work_opportunities`, `work_applications`, `projects`, `project_milestones`, `project_history`, `contracts`, `payments`, `reviews`, `compliance_documents`, `incidents`, `vendor_risk_assessments`, `notifications`) are preserved alongside:

- `auth_rate_limits`: Auth rate-limiting & 15-minute lockouts (IP+account pair & IP caps).
- `auth_sessions`: Server-tracked revocable sessions (hashed token IDs, expiration, revocation reason).
- `audit_logs`: Immutable append-only audit trail protected by SQLite `BEFORE UPDATE` and `BEFORE DELETE` triggers.
- `vendor_risk_history`: Timestamped risk score snapshots, deltas, and trigger events.
- `corrective_actions` & `corrective_action_updates`: Risk remediation workflow and file evidence audit trail.

- **Zero manual setup required:** `server/db.ts` initializes and migrates `vendorpulse.db` automatically on startup without overwriting existing records.
- **Automatic Demo Seeding:** `server/seed.ts` seeds clearly labeled demonstration records (`is_demo = 1`) and backfills baseline risk history, corrective actions, and baseline audit records when empty.

---

## 3. Security Hardening & Immutable Audit Logging

- **Rate Limiting:** Auth endpoints (`login`, `register`, `verify-email`, `resend-verification`, `forgot-password`, `reset-password`) enforce a 5-failed-attempt limit with a 15-minute lockout (`429`) keyed by IP + account so attackers cannot lock out other users from external IPs.
- **Password Complexity:** Registration, password reset, and change-password require `>= 8` characters, uppercase, lowercase, digit, and special character.
- **Session Control:** Tokens are tracked in `auth_sessions`, invalidated on password change/reset, and support single-session revocation or **Logout All Active Sessions** in **Security & Settings**.
- **Immutable Audit Ledger:** Every authentication and business mutation writes sanitized metadata (redacting passwords, OTPs, and tokens) into `audit_logs`, which cannot be modified or deleted via API or SQLite queries.

---

## 4. Configuring Real Email Integration (SMTP)

VendorPulse sends real verification OTPs, password reset codes, and workflow notifications via **Nodemailer**.

1. Edit `.env` (or configure AI Studio **Secrets**):
   ```env
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=your-email@gmail.com
   SMTP_PASS=your-16-character-app-password
   SMTP_FROM="VendorPulse <your-email@gmail.com>"
   ```
2. Restart the server and inspect **Security & Settings** to verify `Configured` status.

---

## 5. Demonstration Login Credentials

| Role | Email | Password | Organization |
|---|---|---|---|
| **Company (Demo)** | `demo.company@vendorpulse.local` | `DemoCompany@2026` | Apex Meridian Corp |
| **Vendor 1 (Demo)** | `demo.vendor@vendorpulse.local` | `DemoVendor@2026` | Vanguard Cloud & Security Systems (Low Risk) |
| **Vendor 2 (Demo)** | `demo.vendor2@vendorpulse.local` | `DemoVendor@2026` | Kestrel Logistics & Freight (Elevated Risk Demo) |
| **Vendor 3 (Demo)** | `demo.vendor3@vendorpulse.local` | `DemoVendor@2026` | Helios Precision Engineering (Low Risk) |

---

## 6. Testing End-to-End Workflows

1. **Cobalt Enterprise Control Center:** Sign in as Company or Vendor to inspect portfolio risk distribution, risk trend charts, contract exposure, overdue alerts, and collapsible sidebar navigation.
2. **Risk Intelligence Timeline & What-If Simulator:** Open **Risk Intelligence** -> **Risk Timeline** to compare improving vs. deteriorating trajectories; open **What-If Simulator** (Company) to model hypothetical delays, compliance expiries, or incidents without mutating real database records.
3. **Corrective Actions:** Assign a corrective action as Company, submit progress notes and evidence file as Vendor, and approve/reject completion as Company (risk only improves when underlying operational risk factors recover).
4. **Security & Audit Logs:** Inspect filtered, paginated immutable audit events and verify **Account Security Settings** (password change, active session revocation, and Logout All Active Sessions).
