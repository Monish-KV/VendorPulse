import db from './db.ts';

export interface RiskFactor {
  label: string;
  impact: number;
  detail: string;
  severity: 'positive' | 'low' | 'medium' | 'high' | 'critical';
}

export interface RiskAssessmentResult {
  vendorId: number;
  riskScore: number;
  riskCategory: 'Low Risk' | 'Medium Risk' | 'High Risk';
  factors: RiskFactor[];
  explanation: string;
  recommendations: string[];
}

export function syncOverdueProjects(): void {
  const today = new Date().toISOString().slice(0, 10);
  db.prepare(`
    UPDATE projects
    SET status = 'Delayed', updated_at = datetime('now')
    WHERE status IN ('Not Started', 'In Progress')
      AND deadline < ?
  `).run(today);
}

export function recalculateVendorRisk(vendorId: number): RiskAssessmentResult {
  syncOverdueProjects();
  const today = new Date().toISOString().slice(0, 10);
  const soonDate = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

  const factors: RiskFactor[] = [];
  const recommendations: string[] = [];
  let score = 0;

  // 1. Delayed projects & repeated delays
  const projectStats = db.prepare(`
    SELECT
      COUNT(*) AS total_projects,
      SUM(CASE WHEN status = 'Delayed' THEN 1 ELSE 0 END) AS delayed_projects,
      SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed_projects
    FROM projects
    WHERE vendor_id = ?
  `).get(vendorId) as { total_projects: number; delayed_projects: number; completed_projects: number };

  const delayedCount = projectStats?.delayed_projects || 0;
  if (delayedCount > 0) {
    const delayPoints = Math.min(30, delayedCount * 14);
    score += delayPoints;
    factors.push({
      label: 'Delayed Projects',
      impact: delayPoints,
      detail: `${delayedCount} active project${delayedCount > 1 ? 's are' : ' is'} past deadline`,
      severity: delayedCount >= 2 ? 'high' : 'medium',
    });
    recommendations.push('Conduct schedule recovery check-in and revise project milestone dates.');
  }

  if (delayedCount >= 2) {
    score += 10;
    factors.push({
      label: 'Repeated Project Delays',
      impact: 10,
      detail: 'Pattern of multiple concurrent schedule overruns detected',
      severity: 'high',
    });
    recommendations.push('Place vendor on weekly milestone delivery cadence before new awards.');
  }

  // 2. Incomplete overdue milestones
  const overdueMilestones = db.prepare(`
    SELECT COUNT(*) AS count
    FROM project_milestones pm
    JOIN projects p ON p.id = pm.project_id
    WHERE p.vendor_id = ?
      AND pm.is_completed = 0
      AND pm.due_date < ?
      AND p.status != 'Completed'
  `).get(vendorId, today) as { count: number };

  const overdueMsCount = overdueMilestones?.count || 0;
  if (overdueMsCount > 0) {
    const msPoints = Math.min(15, overdueMsCount * 5);
    score += msPoints;
    factors.push({
      label: 'Overdue Milestones',
      impact: msPoints,
      detail: `${overdueMsCount} incomplete milestone${overdueMsCount > 1 ? 's' : ''} past due date`,
      severity: overdueMsCount >= 3 ? 'high' : 'medium',
    });
    recommendations.push('Request corrective delivery plan for all overdue project milestones.');
  }

  // 3. Company performance reviews of this vendor
  const reviewStats = db.prepare(`
    SELECT COUNT(*) AS count, AVG(rating) AS avg_rating
    FROM reviews
    WHERE vendor_id = ? AND reviewer_role = 'company'
  `).get(vendorId) as { count: number; avg_rating: number | null };

  const reviewCount = reviewStats?.count || 0;
  const avgRating = reviewStats?.avg_rating ?? null;

  if (reviewCount > 0 && avgRating !== null) {
    if (avgRating < 3.5) {
      const ratingPenalty = Math.min(25, Math.round((3.5 - avgRating) * 10));
      score += ratingPenalty;
      factors.push({
        label: 'Low Performance Rating',
        impact: ratingPenalty,
        detail: `Average company review rating is ${avgRating.toFixed(1)} / 5.0 across ${reviewCount} review${reviewCount > 1 ? 's' : ''}`,
        severity: avgRating < 2.5 ? 'high' : 'medium',
      });
      recommendations.push('Schedule executive performance review and address qualitative feedback gaps.');
    } else if (avgRating >= 4.3) {
      score = Math.max(0, score - 5);
      factors.push({
        label: 'Strong Performance Track Record',
        impact: -5,
        detail: `Verified average rating of ${avgRating.toFixed(1)} / 5.0 across ${reviewCount} review${reviewCount > 1 ? 's' : ''}`,
        severity: 'positive',
      });
    }
  }

  // 4. Compliance documents (expired or expiring soon)
  const docStats = db.prepare(`
    SELECT
      SUM(CASE WHEN expiry_date < ? THEN 1 ELSE 0 END) AS expired_count,
      SUM(CASE WHEN expiry_date >= ? AND expiry_date <= ? THEN 1 ELSE 0 END) AS expiring_soon_count
    FROM compliance_documents
    WHERE vendor_id = ?
  `).get(today, today, soonDate, vendorId) as { expired_count: number; expiring_soon_count: number };

  const expiredDocs = docStats?.expired_count || 0;
  const expiringSoonDocs = docStats?.expiring_soon_count || 0;

  if (expiredDocs > 0) {
    const docPoints = Math.min(24, expiredDocs * 12);
    score += docPoints;
    factors.push({
      label: 'Expired Compliance Documents',
      impact: docPoints,
      detail: `${expiredDocs} compliance document${expiredDocs > 1 ? 's have' : ' has'} passed expiry date`,
      severity: 'critical',
    });
    recommendations.push('Suspend new contract renewals until updated compliance certificates are uploaded.');
  }

  if (expiringSoonDocs > 0) {
    const soonPoints = Math.min(8, expiringSoonDocs * 4);
    score += soonPoints;
    factors.push({
      label: 'Compliance Expiring Soon',
      impact: soonPoints,
      detail: `${expiringSoonDocs} document${expiringSoonDocs > 1 ? 's expire' : ' expires'} within 14 days`,
      severity: 'low',
    });
    recommendations.push('Remind vendor to upload renewed compliance documentation prior to expiry.');
  }

  // 5. Reported incidents
  const incidentRows = db.prepare(`
    SELECT severity, status
    FROM incidents
    WHERE vendor_id = ?
  `).all(vendorId) as Array<{ severity: string; status: string }>;

  let openIncidentImpact = 0;
  let openIncidentCount = 0;
  let resolvedHistoryImpact = 0;

  for (const inc of incidentRows) {
    if (inc.status === 'Open' || inc.status === 'Under Investigation') {
      openIncidentCount++;
      if (inc.severity === 'Critical') openIncidentImpact += 22;
      else if (inc.severity === 'High') openIncidentImpact += 14;
      else if (inc.severity === 'Medium') openIncidentImpact += 8;
      else openIncidentImpact += 4;
    } else if (inc.status === 'Resolved') {
      if (inc.severity === 'Critical' || inc.severity === 'High') resolvedHistoryImpact += 3;
      else if (inc.severity === 'Medium') resolvedHistoryImpact += 1;
    }
  }

  if (openIncidentCount > 0) {
    const cappedOpen = Math.min(35, openIncidentImpact);
    score += cappedOpen;
    factors.push({
      label: 'Unresolved Incidents',
      impact: cappedOpen,
      detail: `${openIncidentCount} open or under-investigation incident${openIncidentCount > 1 ? 's' : ''}`,
      severity: cappedOpen >= 18 ? 'critical' : 'high',
    });
    recommendations.push('Complete root-cause investigation and verify remediation steps on open incidents.');
  }

  if (resolvedHistoryImpact > 0) {
    const cappedHist = Math.min(8, resolvedHistoryImpact);
    score += cappedHist;
    factors.push({
      label: 'Historical Severity Record',
      impact: cappedHist,
      detail: 'Residual risk weight from past resolved moderate/high incidents',
      severity: 'low',
    });
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(score)));
  const riskCategory: 'Low Risk' | 'Medium Risk' | 'High Risk' =
    finalScore >= 60 ? 'High Risk' : finalScore >= 30 ? 'Medium Risk' : 'Low Risk';

  if (factors.length === 0) {
    factors.push({
      label: 'Clean Operational Baseline',
      impact: 0,
      detail: 'No project delays, expired compliance documents, or unresolved incidents recorded',
      severity: 'positive',
    });
  }

  if (recommendations.length === 0) {
    recommendations.push('Maintain standard quarterly compliance checks and milestone reviews.');
  }

  const positiveFactors = factors.filter((f) => f.impact <= 0).length;
  const riskDrivers = factors.filter((f) => f.impact > 0);
  const explanation =
    riskDrivers.length === 0
      ? `Vendor holds a ${riskCategory} profile (${finalScore}/100) with zero active risk drivers${positiveFactors > 0 ? ' and verified operational standing' : ''}.`
      : `Risk score of ${finalScore}/100 (${riskCategory}) is driven by ${riskDrivers.map((d) => `${d.label.toLowerCase()} (+${d.impact})`).join(', ')}.`;

  db.prepare(`
    INSERT INTO vendor_risk_assessments (vendor_id, risk_score, risk_category, factors_json, explanation, recommendations_json, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(vendor_id) DO UPDATE SET
      risk_score = excluded.risk_score,
      risk_category = excluded.risk_category,
      factors_json = excluded.factors_json,
      explanation = excluded.explanation,
      recommendations_json = excluded.recommendations_json,
      updated_at = datetime('now')
  `).run(
    vendorId,
    finalScore,
    riskCategory,
    JSON.stringify(factors),
    explanation,
    JSON.stringify(recommendations)
  );

  return {
    vendorId,
    riskScore: finalScore,
    riskCategory,
    factors,
    explanation,
    recommendations,
  };
}

export function recalculateAllVendorRisks(): void {
  const vendors = db.prepare('SELECT id FROM vendors').all() as Array<{ id: number }>;
  for (const v of vendors) {
    recalculateVendorRisk(v.id);
  }
}
