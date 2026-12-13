import crypto from 'crypto';
import { recordAuditLog } from './audit.ts';
import db from './db.ts';
import { recalculateAllVendorRisks } from './riskEngine.ts';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function addDays(days: number): string {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}

export function seedDemoDataIfEmpty(): void {
  const existingUsers = db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
  if (existingUsers.count > 0) return;

  const companyPass = hashPassword('DemoCompany@2026');
  const vendorPass = hashPassword('DemoVendor@2026');

  // 1. Demo Users
  const compUserRes = db.prepare(`
    INSERT INTO users (email, password_hash, role, full_name, email_verified, is_demo)
    VALUES (?, ?, 'company', ?, 1, 1)
  `).run('demo.company@vendorpulse.local', companyPass, 'Claire Vance (Demo)');
  const compUserId = Number(compUserRes.lastInsertRowid);

  const v1UserRes = db.prepare(`
    INSERT INTO users (email, password_hash, role, full_name, email_verified, is_demo)
    VALUES (?, ?, 'vendor', ?, 1, 1)
  `).run('demo.vendor@vendorpulse.local', vendorPass, 'Marcus Sterling (Demo)');
  const v1UserId = Number(v1UserRes.lastInsertRowid);

  const v2UserRes = db.prepare(`
    INSERT INTO users (email, password_hash, role, full_name, email_verified, is_demo)
    VALUES (?, ?, 'vendor', ?, 1, 1)
  `).run('demo.vendor2@vendorpulse.local', vendorPass, 'Elena Rostova (Demo)');
  const v2UserId = Number(v2UserRes.lastInsertRowid);

  const v3UserRes = db.prepare(`
    INSERT INTO users (email, password_hash, role, full_name, email_verified, is_demo)
    VALUES (?, ?, 'vendor', ?, 1, 1)
  `).run('demo.vendor3@vendorpulse.local', vendorPass, 'Devon Park (Demo)');
  const v3UserId = Number(v3UserRes.lastInsertRowid);

  // 2. Company Profile
  const companyRes = db.prepare(`
    INSERT INTO companies (user_id, company_name, industry, website, phone, address, description, contact_email, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `).run(
    compUserId,
    'Apex Meridian Corp',
    'Industrial Technology & Supply Chain',
    'https://apexmeridian.example.com',
    '+1 (415) 555-0190',
    '450 Mission St, Suite 1200, San Francisco, CA',
    'Enterprise industrial equipment and cloud telemetry operator managing strategic regional suppliers.',
    'demo.company@vendorpulse.local'
  );
  const companyId = Number(companyRes.lastInsertRowid);

  // 3. Vendor Profiles
  const v1Res = db.prepare(`
    INSERT INTO vendors (user_id, vendor_name, business_category, services_offered, contact_name, contact_email, phone, location, years_experience, description, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `).run(
    v1UserId,
    'Vanguard Cloud & Security Systems',
    'Cybersecurity & Cloud',
    'SOC2 Readiness, Zero-Trust Architecture, Cloud IAM Hardening',
    'Marcus Sterling',
    'demo.vendor@vendorpulse.local',
    '+1 (206) 555-0142',
    'Seattle, WA',
    8,
    'Certified enterprise security engineering firm specializing in SOC2 audits and zero-trust cloud deployments.'
  );
  const v1Id = Number(v1Res.lastInsertRowid);

  const v2Res = db.prepare(`
    INSERT INTO vendors (user_id, vendor_name, business_category, services_offered, contact_name, contact_email, phone, location, years_experience, description, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `).run(
    v2UserId,
    'Kestrel Logistics & Freight',
    'Logistics & Supply Chain',
    'Cold-Chain Freight, Warehouse Telemetry, Customs Brokerage',
    'Elena Rostova',
    'demo.vendor2@vendorpulse.local',
    '+1 (312) 555-0177',
    'Chicago, IL',
    5,
    'Regional freight and temperature-controlled distribution partner serving Midwest manufacturing hubs.'
  );
  const v2Id = Number(v2Res.lastInsertRowid);

  const v3Res = db.prepare(`
    INSERT INTO vendors (user_id, vendor_name, business_category, services_offered, contact_name, contact_email, phone, location, years_experience, description, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `).run(
    v3UserId,
    'Helios Precision Engineering',
    'Hardware & IoT',
    'Industrial Sensor Calibration, Edge Gateways, PLC Integration',
    'Devon Park',
    'demo.vendor3@vendorpulse.local',
    '+1 (512) 555-0163',
    'Austin, TX',
    11,
    'ISO-9001 precision hardware engineering team delivering automated factory telemetry sensors.'
  );
  const v3Id = Number(v3Res.lastInsertRowid);

  // 4. Work Opportunities
  const opp1Res = db.prepare(`
    INSERT INTO work_opportunities (company_id, title, category, description, requirements, budget, deadline, status, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'Open', 1)
  `).run(
    companyId,
    'Zero-Trust Cloud Infrastructure Hardening',
    'Cybersecurity & Cloud',
    'Implement multi-region IAM boundaries, VPC flow audit pipelines, and automated vulnerability gating across production workloads.',
    'Active SOC2 Type II attestation, 5+ years cloud IAM delivery, weekly sprint reporting.',
    48000,
    addDays(18)
  );
  const opp1Id = Number(opp1Res.lastInsertRowid);

  const opp2Res = db.prepare(`
    INSERT INTO work_opportunities (company_id, title, category, description, requirements, budget, deadline, status, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'Open', 1)
  `).run(
    companyId,
    'Midwest Cold-Chain Telemetry Rollout',
    'Logistics & Supply Chain',
    'Deploy real-time temperature loggers and regional fleet dispatch compliance tracking across 18 distribution routes.',
    'DOT & cold-chain compliance certification, API telemetry export, 24/7 dispatch support.',
    36000,
    addDays(12)
  );
  const opp2Id = Number(opp2Res.lastInsertRowid);

  const opp3Res = db.prepare(`
    INSERT INTO work_opportunities (company_id, title, category, description, requirements, budget, deadline, status, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'Open', 1)
  `).run(
    companyId,
    'Edge Sensor Calibration & Firmware Upgrade',
    'Hardware & IoT',
    'Upgrade firmware and recalibrate 120 factory gateway nodes for continuous latency monitoring.',
    'ISO-9001 calibration certificate and field maintenance SLA.',
    28500,
    addDays(25)
  );
  const opp3Id = Number(opp3Res.lastInsertRowid);

  // 5. Work Applications
  const app1Res = db.prepare(`
    INSERT INTO work_applications (opportunity_id, vendor_id, proposal, expected_cost, estimated_days, status, company_notes, is_demo)
    VALUES (?, ?, ?, ?, ?, 'Approved', ?, 1)
  `).run(
    opp1Id,
    v1Id,
    'Full zero-trust IAM architecture overhaul with automated policy-as-code checks and SOC2 evidence packaging.',
    45500,
    45,
    'Approved after technical architecture walkthrough.'
  );
  const app1Id = Number(app1Res.lastInsertRowid);

  const app2Res = db.prepare(`
    INSERT INTO work_applications (opportunity_id, vendor_id, proposal, expected_cost, estimated_days, status, company_notes, is_demo)
    VALUES (?, ?, ?, ?, ?, 'Approved', ?, 1)
  `).run(
    opp2Id,
    v2Id,
    'Route telemetry integration across 18 refrigerated trucks with automated exception alerts.',
    34000,
    30,
    'Approved for Phase 1 corridor rollout.'
  );
  const app2Id = Number(app2Res.lastInsertRowid);

  db.prepare(`
    INSERT INTO work_applications (opportunity_id, vendor_id, proposal, expected_cost, estimated_days, status, company_notes, is_demo)
    VALUES (?, ?, ?, ?, ?, 'Pending', ?, 1)
  `).run(
    opp3Id,
    v1Id,
    'Security validation and encrypted MQTT broker hardening for factory edge gateways.',
    26000,
    24,
    ''
  );

  db.prepare(`
    INSERT INTO work_applications (opportunity_id, vendor_id, proposal, expected_cost, estimated_days, status, company_notes, is_demo)
    VALUES (?, ?, ?, ?, ?, 'Pending', ?, 1)
  `).run(
    opp3Id,
    v3Id,
    'On-site ISO-9001 recalibration of all 120 gateway nodes plus automated health heartbeat firmware.',
    27800,
    20,
    ''
  );

  db.prepare(`
    INSERT INTO work_applications (opportunity_id, vendor_id, proposal, expected_cost, estimated_days, status, company_notes, is_demo)
    VALUES (?, ?, ?, ?, ?, 'Rejected', ?, 1)
  `).run(
    opp1Id,
    v2Id,
    'Subcontracted security perimeter assessment alongside logistics network monitoring.',
    52000,
    60,
    'Budget and specialized cloud IAM scope outside core logistics profile.'
  );

  // 6. Projects (Active, Delayed, Completed)
  const proj1Res = db.prepare(`
    INSERT INTO projects (opportunity_id, application_id, company_id, vendor_id, title, description, start_date, deadline, status, progress_percent, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'In Progress', 67, 1)
  `).run(
    opp1Id,
    app1Id,
    companyId,
    v1Id,
    'Zero-Trust Cloud Infrastructure Hardening',
    'Production IAM segmentation, least-privilege role enforcement, and SOC2 evidence automation.',
    addDays(-25),
    addDays(20)
  );
  const proj1Id = Number(proj1Res.lastInsertRowid);

  const proj2Res = db.prepare(`
    INSERT INTO projects (opportunity_id, application_id, company_id, vendor_id, title, description, start_date, deadline, status, progress_percent, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Delayed', 40, 1)
  `).run(
    opp2Id,
    app2Id,
    companyId,
    v2Id,
    'Midwest Cold-Chain Telemetry Rollout',
    'Fleet sensor installation and real-time thermal threshold alerting across Midwest hubs.',
    addDays(-38),
    addDays(-5)
  );
  const proj2Id = Number(proj2Res.lastInsertRowid);

  const proj3Res = db.prepare(`
    INSERT INTO projects (opportunity_id, application_id, company_id, vendor_id, title, description, start_date, deadline, status, progress_percent, is_demo)
    VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 'Completed', 100, 1)
  `).run(
    null,
    companyId,
    v1Id,
    'Annual Vendor Security & Penetration Audit',
    'Comprehensive external penetration testing and remediation verification for enterprise portals.',
    addDays(-80),
    addDays(-18)
  );
  const proj3Id = Number(proj3Res.lastInsertRowid);

  const proj4Res = db.prepare(`
    INSERT INTO projects (opportunity_id, application_id, company_id, vendor_id, title, description, start_date, deadline, status, progress_percent, is_demo)
    VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 'Completed', 100, 1)
  `).run(
    null,
    companyId,
    v3Id,
    'Plant Floor PLC Gateway Modernization',
    'Hardware retrofit and latency telemetry deployment for Assembly Line B.',
    addDays(-95),
    addDays(-30)
  );
  const proj4Id = Number(proj4Res.lastInsertRowid);

  // 7. Project Milestones & History
  db.prepare(`INSERT INTO project_milestones (project_id, title, description, due_date, is_completed, completed_at) VALUES (?, ?, ?, ?, 1, datetime('now', '-12 days'))`)
    .run(proj1Id, 'IAM Identity Audit', 'Map all cross-account roles and service principals', addDays(-10));
  db.prepare(`INSERT INTO project_milestones (project_id, title, description, due_date, is_completed, completed_at) VALUES (?, ?, ?, ?, 1, datetime('now', '-3 days'))`)
    .run(proj1Id, 'VPC Segmentation Rollout', 'Isolate staging and production traffic policies', addDays(-2));
  db.prepare(`INSERT INTO project_milestones (project_id, title, description, due_date, is_completed) VALUES (?, ?, ?, ?, 0)`)
    .run(proj1Id, 'SOC2 Evidence Sign-Off', 'Deliver final automated compliance attestation packet', addDays(15));

  db.prepare(`INSERT INTO project_milestones (project_id, title, description, due_date, is_completed, completed_at) VALUES (?, ?, ?, ?, 1, datetime('now', '-22 days'))`)
    .run(proj2Id, 'Depot Gateway Installation', 'Mount base receivers at 3 distribution hubs', addDays(-20));
  db.prepare(`INSERT INTO project_milestones (project_id, title, description, due_date, is_completed) VALUES (?, ?, ?, ?, 0)`)
    .run(proj2Id, 'Truck Sensor Calibration', 'Verify +/- 0.2C accuracy on 18 active vehicles', addDays(-8));
  db.prepare(`INSERT INTO project_milestones (project_id, title, description, due_date, is_completed) VALUES (?, ?, ?, ?, 0)`)
    .run(proj2Id, 'Dispatch Alert Webhook Live', 'Stream exception telemetry into VendorPulse portal', addDays(-5));

  db.prepare(`INSERT INTO project_milestones (project_id, title, description, due_date, is_completed, completed_at) VALUES (?, ?, ?, ?, 1, datetime('now', '-20 days'))`)
    .run(proj3Id, 'Final Remediation Verification', 'Confirm zero critical CVEs remaining', addDays(-20));

  db.prepare(`INSERT INTO project_milestones (project_id, title, description, due_date, is_completed, completed_at) VALUES (?, ?, ?, ?, 1, datetime('now', '-32 days'))`)
    .run(proj4Id, 'Production Cutover Sign-Off', 'Zero packet drop confirmed over 72-hour burn-in', addDays(-32));

  db.prepare(`INSERT INTO project_history (project_id, actor_user_id, actor_name, event_summary) VALUES (?, ?, ?, ?)`)
    .run(proj1Id, v1UserId, 'Marcus Sterling (Demo)', 'Completed VPC Segmentation Rollout milestone (67% overall progress).');
  db.prepare(`INSERT INTO project_history (project_id, actor_user_id, actor_name, event_summary) VALUES (?, ?, ?, ?)`)
    .run(proj2Id, compUserId, 'Claire Vance (Demo)', 'Flagged project as Delayed due to 2 overdue telemetry milestones.');

  // 8. Contracts (including one expiring within 5 days!)
  const con1Res = db.prepare(`
    INSERT INTO contracts (contract_code, project_id, company_id, vendor_id, title, description, start_date, end_date, total_amount, status, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', 1)
  `).run(
    'VP-CON-2026-001',
    proj1Id,
    companyId,
    v1Id,
    'MSA — Zero-Trust Cloud Security Engagement',
    'Fixed-fee security engineering agreement with milestone-based payment tranches.',
    addDays(-25),
    addDays(45),
    45500
  );
  const con1Id = Number(con1Res.lastInsertRowid);

  const con2Res = db.prepare(`
    INSERT INTO contracts (contract_code, project_id, company_id, vendor_id, title, description, start_date, end_date, total_amount, status, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Expiring Soon', 1)
  `).run(
    'VP-CON-2026-002',
    proj2Id,
    companyId,
    v2Id,
    'Cold-Chain Telemetry & Fleet SLA',
    'Regional logistics monitoring contract expiring within 5 days; renewal pending risk clearance.',
    addDays(-38),
    addDays(5),
    34000
  );
  const con2Id = Number(con2Res.lastInsertRowid);

  const con3Res = db.prepare(`
    INSERT INTO contracts (contract_code, project_id, company_id, vendor_id, title, description, start_date, end_date, total_amount, status, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Completed', 1)
  `).run(
    'VP-CON-2026-003',
    proj3Id,
    companyId,
    v1Id,
    'Annual Penetration Testing Agreement',
    'Completed security engagement fully settled.',
    addDays(-80),
    addDays(-15),
    22000
  );
  const con3Id = Number(con3Res.lastInsertRowid);

  // 9. Payments
  db.prepare(`
    INSERT INTO payments (contract_id, company_id, vendor_id, amount, payment_date, payment_method, reference_no, description, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `).run(con1Id, companyId, v1Id, 20000, addDays(-15), 'ACH Wire Transfer', 'ACH-884102', 'Initial mobilization & IAM audit tranche');

  db.prepare(`
    INSERT INTO payments (contract_id, company_id, vendor_id, amount, payment_date, payment_method, reference_no, description, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `).run(con2Id, companyId, v2Id, 12000, addDays(-28), 'Corporate ACH', 'ACH-882914', 'Depot hardware installation advance');

  db.prepare(`
    INSERT INTO payments (contract_id, company_id, vendor_id, amount, payment_date, payment_method, reference_no, description, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `).run(con3Id, companyId, v1Id, 22000, addDays(-16), 'ACH Wire Transfer', 'ACH-879301', 'Full final settlement for penetration audit');

  // 10. Two-Way Reviews (on completed projects proj3Id & proj4Id)
  db.prepare(`
    INSERT INTO reviews (project_id, reviewer_user_id, reviewer_role, company_id, vendor_id, rating, feedback, is_demo)
    VALUES (?, ?, 'company', ?, ?, 5, ?, 1)
  `).run(proj3Id, compUserId, companyId, v1Id, 'Vanguard delivered crisp remediation documentation ahead of schedule and passed external audit review with zero rework.');

  db.prepare(`
    INSERT INTO reviews (project_id, reviewer_user_id, reviewer_role, company_id, vendor_id, rating, feedback, is_demo)
    VALUES (?, ?, 'vendor', ?, ?, 5, ?, 1)
  `).run(proj3Id, v1UserId, companyId, v1Id, 'Apex Meridian engineering stakeholders provided timely staging access and settled invoices promptly.');

  db.prepare(`
    INSERT INTO reviews (project_id, reviewer_user_id, reviewer_role, company_id, vendor_id, rating, feedback, is_demo)
    VALUES (?, ?, 'company', ?, ?, 5, ?, 1)
  `).run(proj4Id, compUserId, companyId, v3Id, 'Helios Precision hit 99.98% uptime across all 120 retrofit PLC gateways during burn-in.');

  db.prepare(`
    INSERT INTO reviews (project_id, reviewer_user_id, reviewer_role, company_id, vendor_id, rating, feedback, is_demo)
    VALUES (?, ?, 'vendor', ?, ?, 4, ?, 1)
  `).run(proj4Id, v3UserId, companyId, v3Id, 'Clear technical specification and well-organized site safety onboarding.');

  // 11. Compliance Documents
  db.prepare(`
    INSERT INTO compliance_documents (vendor_id, document_name, category, upload_date, expiry_date, notes, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, 1)
  `).run(v1Id, 'SOC2 Type II Attestation Report', 'Security & Privacy', addDays(-120), addDays(245), 'Audited by external CPA firm; zero material exceptions.');

  db.prepare(`
    INSERT INTO compliance_documents (vendor_id, document_name, category, upload_date, expiry_date, notes, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, 1)
  `).run(v1Id, 'Cyber Liability Insurance Certificate ($5M)', 'Insurance', addDays(-340), addDays(11), 'Annual policy renewal currently underway.');

  db.prepare(`
    INSERT INTO compliance_documents (vendor_id, document_name, category, upload_date, expiry_date, notes, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, 1)
  `).run(v2Id, 'DOT Cold-Chain Carrier Safety Permit', 'Regulatory License', addDays(-380), addDays(-14), 'Expired 14 days ago — awaiting renewed state inspection upload.');

  db.prepare(`
    INSERT INTO compliance_documents (vendor_id, document_name, category, upload_date, expiry_date, notes, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, 1)
  `).run(v3Id, 'ISO 9001:2015 Quality Management Certificate', 'Quality Assurance', addDays(-90), addDays(275), 'Verified manufacturing calibration quality certification.');

  // 12. Incidents
  db.prepare(`
    INSERT INTO incidents (company_id, vendor_id, project_id, title, description, incident_date, severity, status, resolution_details, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, 'High', 'Under Investigation', ?, 1)
  `).run(
    companyId,
    v2Id,
    proj2Id,
    'Telemetry Gateway Outage on Corridor Route 7',
    'Six refrigerated units stopped transmitting temperature telemetry for 9 hours during overnight transit.',
    addDays(-4),
    'Vendor dispatch reviewing cellular SIM failover configuration.'
  );

  db.prepare(`
    INSERT INTO incidents (company_id, vendor_id, project_id, title, description, incident_date, severity, status, resolution_details, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, 'Low', 'Resolved', ?, 1)
  `).run(
    companyId,
    v1Id,
    proj1Id,
    'Staging Role Permission Drift Alert',
    'Automated drift check flagged an overly permissive staging S3 read policy during migration.',
    addDays(-14),
    'Rolled back within 25 minutes via Terraform policy guardrails.'
  );

  // 13. Calculate deterministic initial risk assessments
  recalculateAllVendorRisks();

  // 14. Seed Notifications
  db.prepare(`
    INSERT INTO notifications (user_id, title, message, event_type, link_tab, is_read, email_status, is_demo)
    VALUES (?, ?, ?, 'contract_expiring', 'contracts', 0, 'in_app_only', 1)
  `).run(compUserId, 'Contract Expiring in 5 Days', 'VP-CON-2026-002 with Kestrel Logistics & Freight expires soon.', );

  db.prepare(`
    INSERT INTO notifications (user_id, title, message, event_type, link_tab, is_read, email_status, is_demo)
    VALUES (?, ?, ?, 'new_application', 'opportunities', 0, 'in_app_only', 1)
  `).run(compUserId, 'New Vendor Proposal Received', '2 pending proposals awaiting review for Edge Sensor Calibration & Firmware Upgrade.');

  db.prepare(`
    INSERT INTO notifications (user_id, title, message, event_type, link_tab, is_read, email_status, is_demo)
    VALUES (?, ?, ?, 'compliance_expiring', 'compliance', 0, 'in_app_only', 1)
  `).run(v1UserId, 'Compliance Document Expiring Soon', 'Cyber Liability Insurance Certificate ($5M) expires in 11 days.');

  db.prepare(`
    INSERT INTO notifications (user_id, title, message, event_type, link_tab, is_read, email_status, is_demo)
    VALUES (?, ?, ?, 'payment_recorded', 'payments', 1, 'in_app_only', 1)
  `).run(v1UserId, 'Payment Recorded ($20,000)', 'Apex Meridian Corp recorded ACH-884102 against VP-CON-2026-001.');

  seedUpgradeDemoDataIfMissing();
}

export function seedUpgradeDemoDataIfMissing(): void {
  const demoCompany = db.prepare(`SELECT c.id, c.user_id, u.email FROM companies c JOIN users u ON u.id = c.user_id WHERE c.is_demo = 1 LIMIT 1`).get() as
    | { id: number; user_id: number; email: string }
    | undefined;
  if (!demoCompany) return;

  const demoVendors = db.prepare(`SELECT id, vendor_name, contact_email FROM vendors WHERE is_demo = 1 ORDER BY id ASC`).all() as Array<{
    id: number;
    vendor_name: string;
    contact_email: string;
  }>;
  if (demoVendors.length === 0) return;

  const existingHistoryCount = (db.prepare(`SELECT COUNT(*) AS c FROM vendor_risk_history`).get() as { c: number }).c;
  if (existingHistoryCount === 0) {
    const v1 = demoVendors[0];
    const v2 = demoVendors[1];
    const v3 = demoVendors[2];

    if (v1) {
      db.prepare(`
        INSERT INTO vendor_risk_history (vendor_id, risk_score, risk_category, previous_score, score_delta, trigger_event, factors_json, explanation, is_demo, recorded_at)
        VALUES (?, 0, 'Low Risk', NULL, 0, 'Initial Onboarding Baseline', '[]', 'Vendor onboarded with clean operational standing and active SOC2 Type II report.', 1, datetime('now', '-45 days'))
      `).run(v1.id);
      db.prepare(`
        INSERT INTO vendor_risk_history (vendor_id, risk_score, risk_category, previous_score, score_delta, trigger_event, factors_json, explanation, is_demo, recorded_at)
        VALUES (?, 0, 'Low Risk', 0, 0, 'Completed Annual Penetration Audit (5/5 Rating)', '[]', 'Positive 5.0 company performance review reinforced Low Risk standing.', 1, datetime('now', '-18 days'))
      `).run(v1.id);
      const current1 = db.prepare(`SELECT risk_score, risk_category, factors_json, explanation FROM vendor_risk_assessments WHERE vendor_id = ?`).get(v1.id) as
        | { risk_score: number; risk_category: string; factors_json: string; explanation: string }
        | undefined;
      if (current1) {
        db.prepare(`
          INSERT INTO vendor_risk_history (vendor_id, risk_score, risk_category, previous_score, score_delta, trigger_event, factors_json, explanation, is_demo, recorded_at)
          VALUES (?, ?, ?, 0, ?, 'Compliance Renewal Window Approaching', ?, ?, 1, datetime('now', '-3 days'))
        `).run(v1.id, current1.risk_score, current1.risk_category, current1.risk_score, current1.factors_json, current1.explanation);
      }
    }

    if (v2) {
      db.prepare(`
        INSERT INTO vendor_risk_history (vendor_id, risk_score, risk_category, previous_score, score_delta, trigger_event, factors_json, explanation, is_demo, recorded_at)
        VALUES (?, 0, 'Low Risk', NULL, 0, 'Initial Onboarding Baseline', '[]', 'Onboarded with valid DOT permit and Phase 1 corridor schedule.', 1, datetime('now', '-38 days'))
      `).run(v2.id);
      db.prepare(`
        INSERT INTO vendor_risk_history (vendor_id, risk_score, risk_category, previous_score, score_delta, trigger_event, factors_json, explanation, is_demo, recorded_at)
        VALUES (?, 12, 'Low Risk', 0, 12, 'DOT Carrier Safety Permit Expired', '[{"label":"Expired Compliance Documents","impact":12,"detail":"1 compliance document passed expiry date","severity":"critical"}]', 'Compliance document expired prior to renewal upload (+12).', 1, datetime('now', '-14 days'))
      `).run(v2.id);
      db.prepare(`
        INSERT INTO vendor_risk_history (vendor_id, risk_score, risk_category, previous_score, score_delta, trigger_event, factors_json, explanation, is_demo, recorded_at)
        VALUES (?, 36, 'Medium Risk', 12, 24, 'Midwest Cold-Chain Telemetry Rollout Overdue', '[{"label":"Delayed Projects","impact":14,"detail":"1 active project past deadline","severity":"medium"},{"label":"Overdue Milestones","impact":10,"detail":"2 incomplete milestones past due date","severity":"medium"}]', 'Schedule overrun and 2 overdue milestones elevated score to Medium Risk.', 1, datetime('now', '-5 days'))
      `).run(v2.id);
      const current2 = db.prepare(`SELECT risk_score, risk_category, factors_json, explanation FROM vendor_risk_assessments WHERE vendor_id = ?`).get(v2.id) as
        | { risk_score: number; risk_category: string; factors_json: string; explanation: string }
        | undefined;
      if (current2) {
        db.prepare(`
          INSERT INTO vendor_risk_history (vendor_id, risk_score, risk_category, previous_score, score_delta, trigger_event, factors_json, explanation, is_demo, recorded_at)
          VALUES (?, ?, ?, 36, ?, 'High-Severity Telemetry Outage Incident Logged', ?, ?, 1, datetime('now', '-2 days'))
        `).run(v2.id, current2.risk_score, current2.risk_category, current2.risk_score - 36, current2.factors_json, current2.explanation);
      }
    }

    if (v3) {
      db.prepare(`
        INSERT INTO vendor_risk_history (vendor_id, risk_score, risk_category, previous_score, score_delta, trigger_event, factors_json, explanation, is_demo, recorded_at)
        VALUES (?, 0, 'Low Risk', NULL, 0, 'Initial Onboarding Baseline', '[]', 'ISO 9001 certified manufacturing supplier with clean baseline.', 1, datetime('now', '-60 days'))
      `).run(v3.id);
      db.prepare(`
        INSERT INTO vendor_risk_history (vendor_id, risk_score, risk_category, previous_score, score_delta, trigger_event, factors_json, explanation, is_demo, recorded_at)
        VALUES (?, 0, 'Low Risk', 0, 0, 'Plant Floor PLC Modernization Completed (5/5)', '[{"label":"Strong Performance Track Record","impact":-5,"detail":"Verified average rating of 5.0 / 5.0","severity":"positive"}]', 'Completed delivery ahead of SLA with 5.0/5.0 company rating.', 1, datetime('now', '-25 days'))
      `).run(v3.id);
    }
  }

  const existingActions = (db.prepare(`SELECT COUNT(*) AS c FROM corrective_actions`).get() as { c: number }).c;
  if (existingActions === 0 && demoVendors[1]) {
    const v1 = demoVendors[0];
    const v2 = demoVendors[1];

    const ca1 = db.prepare(`
      INSERT INTO corrective_actions (
        company_id, vendor_id, title, description, related_risk_factor, assigned_party,
        due_date, priority, status, vendor_notes, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Critical', 'In Progress', ?, 1)
    `).run(
      demoCompany.id,
      v2.id,
      'Renew Expired DOT Cold-Chain Carrier Safety Permit',
      'Upload renewed state DOT carrier inspection certificate into Compliance Vault and confirm zero active lapse across Corridor Route 7.',
      'Expired Compliance Documents',
      'Elena Rostova (Kestrel Compliance Lead)',
      addDays(4),
      'State inspection completed; awaiting PDF issuance from state portal.'
    );
    db.prepare(`
      INSERT INTO corrective_action_updates (action_id, actor_name, actor_role, status_after, note)
      VALUES (?, 'Claire Vance (Demo)', 'company', 'Pending', 'Corrective action assigned due to expired DOT Carrier Safety Permit.')
    `).run(Number(ca1.lastInsertRowid));
    db.prepare(`
      INSERT INTO corrective_action_updates (action_id, actor_name, actor_role, status_after, note)
      VALUES (?, 'Elena Rostova (Demo)', 'vendor', 'In Progress', 'Inspection passed on Wednesday; uploading official certificate upon portal issuance.')
    `).run(Number(ca1.lastInsertRowid));

    const ca2 = db.prepare(`
      INSERT INTO corrective_actions (
        company_id, vendor_id, title, description, related_risk_factor, assigned_party,
        due_date, priority, status, vendor_notes, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'High', 'Submitted for Review', ?, 1)
    `).run(
      demoCompany.id,
      v2.id,
      'Submit Failover SIM Root-Cause Report & Recovery Schedule',
      'Provide cellular SIM failover remediation documentation for Route 7 gateway outage and revised calibration milestone dates.',
      'Unresolved Incidents',
      'Kestrel Fleet Telemetry Engineering',
      addDays(2),
      'Dual-SIM firmware patch deployed on 14 of 18 vehicles; full test log attached for review.'
    );
    db.prepare(`
      INSERT INTO corrective_action_updates (action_id, actor_name, actor_role, status_after, note)
      VALUES (?, 'Elena Rostova (Demo)', 'vendor', 'Submitted for Review', 'Completed dual-SIM failover patch verification; requesting company review.')
    `).run(Number(ca2.lastInsertRowid));

    if (v1) {
      const ca3 = db.prepare(`
        INSERT INTO corrective_actions (
          company_id, vendor_id, title, description, related_risk_factor, assigned_party,
          due_date, priority, status, vendor_notes, is_demo
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Medium', 'Pending', '', 1)
      `).run(
        demoCompany.id,
        v1.id,
        'Upload Renewed $5M Cyber Liability Insurance Certificate',
        'Policy renewal window is within 11 days. Upload updated binder before expiration to prevent compliance penalty.',
        'Compliance Expiring Soon',
        'Marcus Sterling (Vanguard Security Ops)',
        addDays(9)
      );
      db.prepare(`
        INSERT INTO corrective_action_updates (action_id, actor_name, actor_role, status_after, note)
        VALUES (?, 'Claire Vance (Demo)', 'company', 'Pending', 'Preventive renewal tracking action created prior to 11-day expiry window.')
      `).run(Number(ca3.lastInsertRowid));
    }
  }

  const existingAudits = (db.prepare(`SELECT COUNT(*) AS c FROM audit_logs`).get() as { c: number }).c;
  if (existingAudits === 0) {
    recordAuditLog({
      actorUserId: demoCompany.user_id,
      actorEmail: demoCompany.email,
      actorRole: 'company',
      organizationCompanyId: demoCompany.id,
      actionType: 'SYSTEM_BASELINE_INITIALIZED',
      entityType: 'company',
      entityId: demoCompany.id,
      description: 'Demonstration workspace baseline initialized with append-only trigger-protected audit logging enabled.',
      ipAddress: '127.0.0.1',
      metadata: { is_demo: true },
    });
  }

  // Enrich demo records for upgraded columns only if blank/default
  db.prepare(`
    UPDATE compliance_documents
    SET review_status = 'Verified',
        reviewed_by_company_id = ?,
        review_notes = 'Verified against CPA attestation & quality audit certificate.',
        reviewed_at = datetime('now', '-10 days')
    WHERE is_demo = 1 AND review_status = 'Pending Review' AND expiry_date > date('now', '+14 days')
  `).run(demoCompany.id);

  db.prepare(`
    UPDATE incidents
    SET root_cause = 'Single-SIM cellular carrier drop along rural corridor Mile 42–68 without automatic fallback.',
        resolution_evidence = 'Dual-SIM failover firmware patch log submitted for 14/18 fleet vehicles.'
    WHERE is_demo = 1 AND severity = 'High' AND root_cause = ''
  `).run();

  db.prepare(`
    UPDATE incidents
    SET root_cause = 'Manual IAM Terraform variable override during staging bucket migration.',
        resolution_evidence = 'PR #418 Terraform policy guardrail rollback & drift check pass log.'
    WHERE is_demo = 1 AND severity = 'Low' AND root_cause = ''
  `).run();

  db.prepare(`
    UPDATE projects
    SET delay_reason = 'Waiting on 18 refrigerated fleet sensor calibrations and Route 7 cellular failover testing.'
    WHERE is_demo = 1 AND status = 'Delayed' AND delay_reason = ''
  `).run();

  db.prepare(`
    UPDATE project_milestones
    SET completion_evidence = 'Signed IAM boundary matrix & automated cloud config audit pass report.'
    WHERE is_completed = 1 AND completion_evidence = ''
      AND project_id IN (SELECT id FROM projects WHERE is_demo = 1)
  `).run();

  db.prepare(`
    UPDATE project_milestones
    SET delay_reason = 'Carrier telemetry hardware calibration slot rescheduled pending failover patch.'
    WHERE is_completed = 0 AND due_date < date('now') AND delay_reason = ''
      AND project_id IN (SELECT id FROM projects WHERE is_demo = 1)
  `).run();

  db.prepare(`
    UPDATE contracts
    SET upcoming_obligations = 'Final SOC2 evidence packet sign-off & remaining $25,500 milestone tranche release.'
    WHERE is_demo = 1 AND contract_code = 'VP-CON-2026-001' AND upcoming_obligations = ''
  `).run();

  db.prepare(`
    UPDATE contracts
    SET upcoming_obligations = 'Renew expired DOT permit and close Route 7 failover remediation before contract extension.'
    WHERE is_demo = 1 AND contract_code = 'VP-CON-2026-002' AND upcoming_obligations = ''
  `).run();

  db.prepare(`
    UPDATE notifications
    SET category = CASE
      WHEN event_type LIKE 'contract%' THEN 'contract_expiry'
      WHEN event_type LIKE 'compliance%' THEN 'compliance_expiry'
      WHEN event_type LIKE 'incident%' THEN 'incidents'
      WHEN event_type LIKE 'corrective%' THEN 'corrective_actions'
      WHEN event_type LIKE 'review%' OR event_type = 'new_review' THEN 'reviews'
      WHEN event_type LIKE 'project%' OR event_type LIKE 'application%' THEN 'projects'
      ELSE 'system'
    END
    WHERE category = 'system'
  `).run();
}


