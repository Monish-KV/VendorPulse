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

export interface RiskEngineInputs {
  delayedProjects: number;
  overdueMilestones: number;
  reviewCount: number;
  avgRating: number | null;
  expiredDocs: number;
  expiringSoonDocs: number;
  openIncidents: Array<{ severity: string }>;
  resolvedIncidents: Array<{ severity: string }>;
  repeatedDelayOverride?: boolean;
}

export interface RiskSimulationScenario {
  additionalDelayedProjects?: number;
  additionalOverdueMilestones?: number;
  hypotheticalAvgRating?: number | null;
  additionalExpiredDocs?: number;
  additionalCriticalIncidents?: number;
  additionalHighIncidents?: number;
  additionalMediumIncidents?: number;
  repeatedOperationalFailures?: boolean;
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

export function syncOverdueCorrectiveActions(): void {
  const today = new Date().toISOString().slice(0, 10);
  db.prepare(`
    UPDATE corrective_actions
    SET status = 'Overdue', updated_at = datetime('now')
    WHERE status IN ('Pending', 'In Progress')
      AND due_date < ?
  `).run(today);
}

export function computeRiskAssessmentFromInputs(
  vendorId: number,
  inputs: RiskEngineInputs
): RiskAssessmentResult {
  const factors: RiskFactor[] = [];
  const recommendations: string[] = [];
  let score = 0;

  const delayedCount = Math.max(0, inputs.delayedProjects);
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

  if (delayedCount >= 2 || inputs.repeatedDelayOverride) {
    score += 10;
    factors.push({
      label: 'Repeated Project Delays',
      impact: 10,
      detail: 'Pattern of multiple schedule overruns or repeated operational failures detected',
      severity: 'high',
    });
    recommendations.push('Place vendor on weekly milestone delivery cadence before new awards.');
  }

  const overdueMsCount = Math.max(0, inputs.overdueMilestones);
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

  if (inputs.reviewCount > 0 && inputs.avgRating !== null) {
    if (inputs.avgRating < 3.5) {
      const ratingPenalty = Math.min(25, Math.round((3.5 - inputs.avgRating) * 10));
      score += ratingPenalty;
      factors.push({
        label: 'Low Performance Rating',
        impact: ratingPenalty,
        detail: `Average company review rating is ${inputs.avgRating.toFixed(1)} / 5.0 across ${inputs.reviewCount} review${inputs.reviewCount > 1 ? 's' : ''}`,
        severity: inputs.avgRating < 2.5 ? 'high' : 'medium',
      });
      recommendations.push('Schedule executive performance review and address qualitative feedback gaps.');
    } else if (inputs.avgRating >= 4.3) {
      score = Math.max(0, score - 5);
      factors.push({
        label: 'Strong Performance Track Record',
        impact: -5,
        detail: `Verified average rating of ${inputs.avgRating.toFixed(1)} / 5.0 across ${inputs.reviewCount} review${inputs.reviewCount > 1 ? 's' : ''}`,
        severity: 'positive',
      });
    }
  }

  if (inputs.expiredDocs > 0) {
    const docPoints = Math.min(24, inputs.expiredDocs * 12);
    score += docPoints;
    factors.push({
      label: 'Expired Compliance Documents',
      impact: docPoints,
      detail: `${inputs.expiredDocs} compliance document${inputs.expiredDocs > 1 ? 's have' : ' has'} passed expiry date`,
      severity: 'critical',
    });
    recommendations.push('Suspend new contract renewals until updated compliance certificates are uploaded.');
  }

  if (inputs.expiringSoonDocs > 0) {
    const soonPoints = Math.min(8, inputs.expiringSoonDocs * 4);
    score += soonPoints;
    factors.push({
      label: 'Compliance Expiring Soon',
      impact: soonPoints,
      detail: `${inputs.expiringSoonDocs} document${inputs.expiringSoonDocs > 1 ? 's expire' : ' expires'} within 14 days`,
      severity: 'low',
    });
    recommendations.push('Remind vendor to upload renewed compliance documentation prior to expiry.');
  }

  let openIncidentImpact = 0;
  for (const inc of inputs.openIncidents) {
    if (inc.severity === 'Critical') openIncidentImpact += 22;
    else if (inc.severity === 'High') openIncidentImpact += 14;
    else if (inc.severity === 'Medium') openIncidentImpact += 8;
    else openIncidentImpact += 4;
  }

  if (inputs.openIncidents.length > 0) {
    const cappedOpen = Math.min(35, openIncidentImpact);
    score += cappedOpen;
    factors.push({
      label: 'Unresolved Incidents',
      impact: cappedOpen,
      detail: `${inputs.openIncidents.length} open or under-investigation incident${inputs.openIncidents.length > 1 ? 's' : ''}`,
      severity: cappedOpen >= 18 ? 'critical' : 'high',
    });
    recommendations.push('Complete root-cause investigation and verify remediation steps on open incidents.');
  }

  let resolvedHistoryImpact = 0;
  for (const inc of inputs.resolvedIncidents) {
    if (inc.severity === 'Critical' || inc.severity === 'High') resolvedHistoryImpact += 3;
    else if (inc.severity === 'Medium') resolvedHistoryImpact += 1;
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

  return {
    vendorId,
    riskScore: finalScore,
    riskCategory,
    factors,
    explanation,
    recommendations,
  };
}

function gatherVendorInputs(vendorId: number): RiskEngineInputs {
  syncOverdueProjects();
  const today = new Date().toISOString().slice(0, 10);
  const soonDate = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

  const projectStats = db.prepare(`
    SELECT
      SUM(CASE WHEN status = 'Delayed' THEN 1 ELSE 0 END) AS delayed_projects
    FROM projects
    WHERE vendor_id = ?
  `).get(vendorId) as { delayed_projects: number | null };

  const overdueMilestones = db.prepare(`
    SELECT COUNT(*) AS count
    FROM project_milestones pm
    JOIN projects p ON p.id = pm.project_id
    WHERE p.vendor_id = ?
      AND pm.is_completed = 0
      AND pm.due_date < ?
      AND p.status != 'Completed'
  `).get(vendorId, today) as { count: number };

  const reviewStats = db.prepare(`
    SELECT COUNT(*) AS count, AVG(rating) AS avg_rating
    FROM reviews
    WHERE vendor_id = ? AND reviewer_role = 'company'
  `).get(vendorId) as { count: number; avg_rating: number | null };

  const docStats = db.prepare(`
    SELECT
      SUM(CASE WHEN expiry_date < ? THEN 1 ELSE 0 END) AS expired_count,
      SUM(CASE WHEN expiry_date >= ? AND expiry_date <= ? THEN 1 ELSE 0 END) AS expiring_soon_count
    FROM compliance_documents
    WHERE vendor_id = ?
  `).get(today, today, soonDate, vendorId) as { expired_count: number | null; expiring_soon_count: number | null };

  const incidentRows = db.prepare(`
    SELECT severity, status
    FROM incidents
    WHERE vendor_id = ?
  `).all(vendorId) as Array<{ severity: string; status: string }>;

  return {
    delayedProjects: projectStats?.delayed_projects || 0,
    overdueMilestones: overdueMilestones?.count || 0,
    reviewCount: reviewStats?.count || 0,
    avgRating: reviewStats?.avg_rating ?? null,
    expiredDocs: docStats?.expired_count || 0,
    expiringSoonDocs: docStats?.expiring_soon_count || 0,
    openIncidents: incidentRows.filter((i) => i.status === 'Open' || i.status === 'Under Investigation'),
    resolvedIncidents: incidentRows.filter((i) => i.status === 'Resolved'),
  };
}

export function recalculateVendorRisk(
  vendorId: number,
  options?: { triggerEvent?: string; forceRecordHistory?: boolean }
): RiskAssessmentResult & { changed: boolean; previousScore: number | null } {
  const existing = db.prepare(`
    SELECT risk_score, risk_category, factors_json
    FROM vendor_risk_assessments
    WHERE vendor_id = ?
  `).get(vendorId) as { risk_score: number; risk_category: string; factors_json: string } | undefined;

  const inputs = gatherVendorInputs(vendorId);
  const result = computeRiskAssessmentFromInputs(vendorId, inputs);

  const vendorRow = db.prepare('SELECT is_demo FROM vendors WHERE id = ?').get(vendorId) as { is_demo: number } | undefined;
  const isDemo = vendorRow?.is_demo ?? 0;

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
    result.riskScore,
    result.riskCategory,
    JSON.stringify(result.factors),
    result.explanation,
    JSON.stringify(result.recommendations)
  );

  const previousScore = existing ? existing.risk_score : null;
  const changed = !existing || existing.risk_score !== result.riskScore || existing.risk_category !== result.riskCategory;
  const hasHistory = (db.prepare('SELECT COUNT(*) AS c FROM vendor_risk_history WHERE vendor_id = ?').get(vendorId) as { c: number }).c > 0;

  if (changed || !hasHistory || options?.forceRecordHistory) {
    const scoreDelta = previousScore !== null ? result.riskScore - previousScore : 0;
    const triggerEvent =
      options?.triggerEvent ||
      (!existing ? 'Initial Risk Baseline Computed' : `Risk Score Re-evaluated (${scoreDelta >= 0 ? `+${scoreDelta}` : scoreDelta})`);
    db.prepare(`
      INSERT INTO vendor_risk_history (
        vendor_id, risk_score, risk_category, previous_score, score_delta,
        trigger_event, factors_json, explanation, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      vendorId,
      result.riskScore,
      result.riskCategory,
      previousScore,
      scoreDelta,
      triggerEvent,
      JSON.stringify(result.factors),
      result.explanation,
      isDemo
    );
  }

  return {
    ...result,
    changed,
    previousScore,
  };
}

export function simulateVendorRisk(
  vendorId: number,
  scenario: RiskSimulationScenario
): {
  isHypothetical: true;
  current: RiskAssessmentResult;
  simulated: RiskAssessmentResult;
  scoreDelta: number;
  categoryChanged: boolean;
  addedDrivers: string[];
} {
  const baseInputs = gatherVendorInputs(vendorId);
  const current = computeRiskAssessmentFromInputs(vendorId, baseInputs);

  const simOpenIncidents = [...baseInputs.openIncidents];
  for (let i = 0; i < Math.max(0, Number(scenario.additionalCriticalIncidents || 0)); i++) {
    simOpenIncidents.push({ severity: 'Critical' });
  }
  for (let i = 0; i < Math.max(0, Number(scenario.additionalHighIncidents || 0)); i++) {
    simOpenIncidents.push({ severity: 'High' });
  }
  for (let i = 0; i < Math.max(0, Number(scenario.additionalMediumIncidents || 0)); i++) {
    simOpenIncidents.push({ severity: 'Medium' });
  }

  const useHypoRating =
    scenario.hypotheticalAvgRating !== undefined &&
    scenario.hypotheticalAvgRating !== null &&
    Number.isFinite(Number(scenario.hypotheticalAvgRating));

  const simInputs: RiskEngineInputs = {
    delayedProjects: baseInputs.delayedProjects + Math.max(0, Number(scenario.additionalDelayedProjects || 0)),
    overdueMilestones: baseInputs.overdueMilestones + Math.max(0, Number(scenario.additionalOverdueMilestones || 0)),
    reviewCount: useHypoRating ? Math.max(1, baseInputs.reviewCount) : baseInputs.reviewCount,
    avgRating: useHypoRating ? Math.max(1, Math.min(5, Number(scenario.hypotheticalAvgRating))) : baseInputs.avgRating,
    expiredDocs: baseInputs.expiredDocs + Math.max(0, Number(scenario.additionalExpiredDocs || 0)),
    expiringSoonDocs: baseInputs.expiringSoonDocs,
    openIncidents: simOpenIncidents,
    resolvedIncidents: baseInputs.resolvedIncidents,
    repeatedDelayOverride: Boolean(scenario.repeatedOperationalFailures),
  };

  const simulated = computeRiskAssessmentFromInputs(vendorId, simInputs);
  const currentLabels = new Set(current.factors.map((f) => `${f.label}:${f.impact}`));
  const addedDrivers = simulated.factors
    .filter((f) => f.impact > 0 && !currentLabels.has(`${f.label}:${f.impact}`))
    .map((f) => `${f.label} (+${f.impact} pts): ${f.detail}`);

  return {
    isHypothetical: true,
    current,
    simulated,
    scoreDelta: simulated.riskScore - current.riskScore,
    categoryChanged: current.riskCategory !== simulated.riskCategory,
    addedDrivers,
  };
}

export function recalculateAllVendorRisks(): void {
  const vendors = db.prepare('SELECT id FROM vendors').all() as Array<{ id: number }>;
  for (const v of vendors) {
    recalculateVendorRisk(v.id);
  }
}
