# VendorPulse — Intelligent Vendor Risk Management Platform

VendorPulse is a full-stack B2B vendor operations and risk management platform built with **React, TypeScript, Tailwind CSS, Express, SQLite (`better-sqlite3`), Multer, and Nodemailer**.

---

## 1. Quick Start (Windows Laptop & Local Development)

### Prerequisites
- **Node.js 20+** (recommended Node 22 LTS)
- **npm** (included with Node.js)

### Installation & Startup
1. Open a terminal (PowerShell or Command Prompt) in the project root folder:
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

### Production Build
```bash
npm run build
npm start
```

---

## 2. Database Setup & Initialization

VendorPulse uses **SQLite (`vendorpulse.db`)** with `PRAGMA foreign_keys = ON` and 16 relational tables (`users`, `auth_tokens`, `companies`, `vendors`, `work_opportunities`, `work_applications`, `projects`, `project_milestones`, `project_history`, `contracts`, `payments`, `reviews`, `compliance_documents`, `incidents`, `vendor_risk_assessments`, `notifications`).

- **Zero manual setup required:** On first startup, `server/db.ts` automatically creates `vendorpulse.db` and initializes all tables.
- **Automatic Demo Seeding:** If the database has no users, `server/seed.ts` seeds clearly labeled demonstration records and computes initial risk scores deterministically.
- **Resetting the Database:** Stop the server, delete `vendorpulse.db` (and `vendorpulse.db-wal` / `vendorpulse.db-shm` if present), and restart `npm run dev`.

---

## 3. Configuring Real Email Integration (SMTP)

VendorPulse sends real verification OTPs, password reset codes, and automated workflow notifications via **Nodemailer**.

1. Edit `.env` (or add secrets in the AI Studio **Secrets** panel):
   ```env
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=your-email@gmail.com
   SMTP_PASS=your-16-character-app-password
   SMTP_FROM="VendorPulse <your-email@gmail.com>"
   ```
   > **Gmail tip:** Enable 2-Step Verification on your Google Account and generate a 16-character **App Password** for `SMTP_PASS`. You can also use Mailtrap, Brevo, SendGrid, or Outlook SMTP.
2. Restart the server (`npm run dev`).
3. Verify the status inside **Profile & Email Setup** in the app—it updates from `SMTP Not Configured` to `Configured`.

When SMTP credentials are omitted, VendorPulse honestly reports `SMTP Not Configured`, blocks unverified registrations until verified, and keeps all in-app notifications operating normally.

---

## 4. Demonstration Login Credentials

Use the quick-launch buttons on the Landing Page / Sign-In screen or enter credentials manually:

| Role | Email | Password | Organization |
|---|---|---|---|
| **Company (Demo)** | `demo.company@vendorpulse.local` | `DemoCompany@2026` | Apex Meridian Corp |
| **Vendor 1 (Demo)** | `demo.vendor@vendorpulse.local` | `DemoVendor@2026` | Vanguard Cloud & Security Systems (Low Risk) |
| **Vendor 2 (Demo)** | `demo.vendor2@vendorpulse.local` | `DemoVendor@2026` | Kestrel Logistics & Freight (Elevated Risk Demo) |
| **Vendor 3 (Demo)** | `demo.vendor3@vendorpulse.local` | `DemoVendor@2026` | Helios Precision Engineering (Low Risk) |

---

## 5. Testing End-to-End Workflows

1. **Real Registration & Email Verification:** Configure SMTP in `.env`, register a new Company or Vendor account with a real email address, enter the 6-digit OTP from your inbox, and verify unverified login blocking.
2. **Password Reset:** Click *Forgot password?*, receive the 6-digit OTP by email, and set a new password.
3. **Opportunity -> Application -> Auto-Project:** Log in as Company, publish an Opportunity; log in as Vendor, submit a proposal (duplicate bids are blocked); switch back to Company and click **Approve & Create Project**.
4. **Milestones & Progress:** Toggle milestones in **Projects** and watch progress percentage and project history update automatically.
5. **Contracts & Payment Balances:** Create a contract on a project (expiring within 7 days triggers highlighted expiry alerts) and record partial/full payments to verify `Outstanding = Total - Paid`.
6. **Two-Way Reviews:** Mark a project `Completed`, submit a Company -> Vendor review and a Vendor -> Company review (duplicate reviews are blocked).
7. **Explainable Risk Engine:** Upload an expired compliance document or report an incident and observe the vendor's 0–100 risk score, contributing factors, and corrective recommendations recalculate immediately.
