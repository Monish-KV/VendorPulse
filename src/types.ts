export type UserRole = 'company' | 'vendor';

export interface EmailConfigStatus {
  configured: boolean;
  host: string | null;
  port: number;
  userMasked: string | null;
  from: string | null;
  instructions: string;
}

export interface EmailDeliveryResult {
  delivered: boolean;
  status: 'sent' | 'not_configured' | 'failed';
  message: string;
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

export interface UserAccount {
  id: number;
  email: string;
  role: UserRole;
  full_name: string;
  email_verified: number;
  is_demo: number;
  created_at: string;
}

export interface CompanyProfile {
  id: number;
  user_id: number;
  company_name: string;
  industry: string;
  website: string;
  phone: string;
  address: string;
  description: string;
  contact_email: string;
  is_demo: number;
}

export interface VendorProfile {
  id: number;
  user_id: number | null;
  created_by_company_id: number | null;
  vendor_name: string;
  business_category: string;
  services_offered: string;
  contact_name: string;
  contact_email: string;
  phone: string;
  location: string;
  years_experience: number;
  description: string;
  is_demo: number;
  risk_score?: number;
  risk_category?: 'Low Risk' | 'Medium Risk' | 'High Risk';
  risk_explanation?: string;
  explanation?: string;
  factors_json?: string;
  recommendations_json?: string;
  risk_updated_at?: string;
  completed_projects?: number;
  active_projects?: number;
  avg_rating?: number;
  review_count?: number;
  data_completeness_percent?: number;
  assessment_confidence?: 'High' | 'Medium' | 'Low';
  missing_info_count?: number;
}

export interface AuthContextData {
  token?: string;
  sessionRef?: string;
  user: UserAccount;
  companyProfile: CompanyProfile | null;
  vendorProfile: VendorProfile | null;
  emailStatus: EmailConfigStatus;
}

export interface RiskFactor {
  label: string;
  impact: number;
  detail: string;
  severity: 'positive' | 'low' | 'medium' | 'high' | 'critical';
}

export interface DataQualitySummary {
  completedProjectsCount: number;
  totalProjectsCount: number;
  reviewsConsideredCount: number;
  complianceDocsCount: number;
  validComplianceDocsCount: number;
  verifiedComplianceDocsCount: number;
  incidentsConsideredCount: number;
  dataCompletenessPercent: number;
  assessmentConfidence: 'High' | 'Medium' | 'Low';
  missingOrOutdatedInfo: string[];
  positiveFactors: RiskFactor[];
  negativeFactors: RiskFactor[];
  lastCalculatedAt: string | null;
}

export interface RiskAssessment {
  vendor_id: number;
  vendor_name: string;
  business_category: string;
  is_demo: number;
  risk_score: number;
  risk_category: 'Low Risk' | 'Medium Risk' | 'High Risk';
  factors: RiskFactor[];
  explanation: string;
  recommendations: string[];
  updated_at: string;
  dataQuality?: DataQualitySummary;
}

export interface RiskHistoryEntry {
  id: number;
  vendor_id: number;
  vendor_name?: string;
  business_category?: string;
  risk_score: number;
  risk_category: 'Low Risk' | 'Medium Risk' | 'High Risk';
  previous_score?: number | null;
  score_delta: number;
  trigger_event: string;
  explanation: string;
  factors: RiskFactor[];
  is_demo: number;
  recorded_at: string;
}

export interface RiskTrendSummary {
  vendor_id: number;
  vendor_name: string;
  business_category: string;
  is_demo: number;
  current_score: number;
  current_category: 'Low Risk' | 'Medium Risk' | 'High Risk';
  initial_score: number;
  latest_delta: number | null;
  latest_trigger: string | null;
  net_change: number;
  trajectory: 'Improving' | 'Deteriorating' | 'Stable';
}

export interface RiskSimulationPayload {
  vendorId: number;
  scenario: {
    additionalDelayedProjects: number;
    additionalOverdueMilestones: number;
    hypotheticalAvgRating: number | null;
    additionalExpiredDocs: number;
    additionalExpiringDocs: number;
    additionalCriticalIncidents: number;
    additionalHighIncidents: number;
    additionalMediumIncidents: number;
    repeatedOperationalFailures: number;
  };
}

export interface RiskSimulationResult {
  vendorName: string;
  isHypothetical: true;
  current: {
    riskScore: number;
    riskCategory: 'Low Risk' | 'Medium Risk' | 'High Risk';
    factors: RiskFactor[];
    explanation: string;
    recommendations: string[];
  };
  simulated: {
    riskScore: number;
    riskCategory: 'Low Risk' | 'Medium Risk' | 'High Risk';
    factors: RiskFactor[];
    explanation: string;
    recommendations: string[];
  };
  scoreDelta: number;
  categoryChanged: boolean;
  addedDrivers: string[];
}

export interface CorrectiveActionUpdate {
  id: number;
  action_id: number;
  actor_user_id: number | null;
  actor_name: string;
  actor_role: UserRole;
  status_after: string;
  note: string;
  evidence_filename: string;
  created_at: string;
}

export interface CorrectiveAction {
  id: number;
  company_id: number;
  vendor_id: number;
  company_name: string;
  vendor_name: string;
  business_category: string;
  risk_score: number;
  risk_category: string;
  title: string;
  description: string;
  related_risk_factor: string;
  assigned_party: string;
  due_date: string;
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  status: 'Pending' | 'In Progress' | 'Submitted for Review' | 'Completed' | 'Overdue';
  vendor_notes: string;
  company_review_notes: string;
  evidence_file_path: string;
  evidence_original_filename: string;
  is_demo: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  updates: CorrectiveActionUpdate[];
}

export interface AuditLogEntry {
  id: number;
  actor_user_id: number | null;
  actor_email: string;
  actor_role: string;
  organization_company_id: number | null;
  action_type: string;
  entity_type: string;
  entity_id: string;
  description: string;
  metadata_json: string;
  metadata: Record<string, unknown>;
  ip_address: string;
  user_agent: string;
  session_ref: string;
  created_at: string;
}

export interface SessionInfo {
  session_ref: string;
  ip_address: string;
  user_agent: string;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  revoked: number;
  revoked_reason: string;
  is_current: boolean;
}

export interface WorkOpportunity {
  id: number;
  company_id: number;
  company_name: string;
  industry: string;
  title: string;
  category: string;
  description: string;
  requirements: string;
  budget: number;
  deadline: string;
  status: 'Open' | 'Closed';
  application_count: number;
  my_application_status?: 'Pending' | 'Approved' | 'Rejected' | null;
  is_demo: number;
  created_at: string;
}

export interface WorkApplication {
  id: number;
  opportunity_id: number;
  opportunity_title: string;
  category: string;
  budget: number;
  deadline?: string;
  company_name?: string;
  vendor_id: number;
  vendor_name?: string;
  business_category?: string;
  risk_score?: number;
  risk_category?: string;
  proposal: string;
  expected_cost: number;
  estimated_days: number;
  status: 'Pending' | 'Approved' | 'Rejected';
  company_notes: string;
  is_demo: number;
  created_at: string;
}

export interface ProjectMilestone {
  id: number;
  project_id: number;
  title: string;
  description: string;
  due_date: string;
  is_completed: number;
  completed_at: string | null;
  completion_evidence?: string;
  delay_reason?: string;
}

export interface ProjectHistoryItem {
  id: number;
  project_id: number;
  actor_name: string;
  event_summary: string;
  created_at: string;
}

export interface ProjectRecord {
  id: number;
  opportunity_id: number | null;
  application_id: number | null;
  company_id: number;
  vendor_id: number;
  company_name: string;
  vendor_name: string;
  business_category: string;
  title: string;
  description: string;
  start_date: string;
  deadline: string;
  status: 'Not Started' | 'In Progress' | 'Completed' | 'Delayed';
  progress_percent: number;
  delay_reason?: string;
  has_my_review: number;
  milestones: ProjectMilestone[];
  history: ProjectHistoryItem[];
  is_demo: number;
}

export interface ContractRecord {
  id: number;
  contract_code: string;
  project_id: number;
  project_title: string;
  company_id: number;
  company_name: string;
  vendor_id: number;
  vendor_name: string;
  title: string;
  description: string;
  start_date: string;
  end_date: string;
  total_amount: number;
  total_paid: number;
  outstanding_amount: number;
  days_remaining: number;
  is_expiring_within_7_days: boolean;
  status: 'Active' | 'Expiring Soon' | 'Expired' | 'Completed';
  payment_status: 'Pending' | 'Partially Paid' | 'Fully Paid' | 'Overdue';
  upcoming_obligations?: string;
  renewal_count?: number;
  is_demo: number;
}

export interface PaymentRecord {
  id: number;
  contract_id: number;
  contract_code: string;
  contract_title: string;
  contract_total: number;
  company_name: string;
  vendor_name: string;
  amount: number;
  payment_date: string;
  payment_method: string;
  reference_no: string;
  description: string;
  is_demo: number;
}

export interface ReviewRecord {
  id: number;
  project_id: number;
  project_title: string;
  reviewer_user_id: number;
  reviewer_role: UserRole;
  reviewer_name: string;
  company_id: number;
  company_name: string;
  vendor_id: number;
  vendor_name: string;
  rating: number;
  feedback: string;
  is_demo: number;
  created_at: string;
}

export interface ComplianceDocument {
  id: number;
  vendor_id: number;
  vendor_name: string;
  business_category?: string;
  document_name: string;
  category: string;
  file_path: string;
  original_filename: string;
  mime_type: string;
  file_size: number;
  upload_date: string;
  expiry_date: string;
  status: 'Valid' | 'Expiring Soon' | 'Expired';
  review_status?: 'Pending Review' | 'Verified' | 'Rejected';
  reviewed_by_company_id?: number | null;
  review_notes?: string;
  reviewed_at?: string | null;
  notes: string;
  is_demo: number;
}

export interface IncidentRecord {
  id: number;
  company_id: number;
  company_name: string;
  vendor_id: number;
  vendor_name: string;
  project_id: number | null;
  project_title: string | null;
  title: string;
  description: string;
  incident_date: string;
  severity: 'Low' | 'Medium' | 'High' | 'Critical';
  status: 'Open' | 'Under Investigation' | 'Resolved';
  resolution_details: string;
  root_cause?: string;
  resolution_evidence?: string;
  is_demo: number;
  created_at: string;
}

export interface NotificationRecord {
  id: number;
  user_id: number;
  title: string;
  message: string;
  event_type: string;
  category?: string;
  link_tab: string;
  is_read: number;
  email_status: 'sent' | 'not_configured' | 'failed' | 'in_app_only';
  is_demo: number;
  created_at: string;
}

export interface VendorIntelligencePayload {
  vendor: VendorProfile & {
    factors: RiskFactor[];
    recommendations: string[];
  };
  dataQuality: DataQualitySummary;
  riskHistory: RiskHistoryEntry[];
  compliance: ComplianceDocument[];
  projects: ProjectRecord[];
  incidents: IncidentRecord[];
  contracts: ContractRecord[];
  payments: PaymentRecord[];
  reviews: ReviewRecord[];
  correctiveActions: CorrectiveAction[];
}

export interface VendorComparisonItem {
  vendorId: number;
  vendorName: string;
  businessCategory: string;
  location: string;
  yearsExperience: number;
  riskScore: number;
  riskCategory: 'Low Risk' | 'Medium Risk' | 'High Risk';
  riskExplanation: string;
  factors: RiskFactor[];
  lastCalculatedAt: string | null;
  riskTrend: {
    initialScore: number;
    currentScore: number;
    netChange: number;
    trajectory: 'Improving' | 'Deteriorating' | 'Stable';
    points: Array<{ recorded_at: string; risk_score: number }>;
  };
  dataQuality: DataQualitySummary;
  complianceMetrics: {
    total: number;
    valid: number;
    verified: number;
    expiringSoon: number;
    expired: number;
    statusLabel: string;
  };
  projectMetrics: {
    total: number;
    completed: number;
    delayed: number;
    completionRatePercent: number | null;
    overdueMilestones: number;
  };
  reviewMetrics: {
    avgRating: number;
    reviewCount: number;
  };
  incidentMetrics: {
    total: number;
    open: number;
    criticalOrHighOpen: number;
  };
  correctiveActionMetrics: {
    total: number;
    active: number;
    overdue: number;
    completed: number;
  };
  contractMetrics: {
    totalContracts: number;
    activeContracts: number;
    expiringContracts: number;
    totalContractValue: number;
    totalPaid: number;
  };
}

export interface VendorComparisonResponse {
  companyId: number;
  comparedAt: string;
  vendors: VendorComparisonItem[];
  note: string;
}

export type WorkspaceTab =
  | 'overview'
  | 'vendors'
  | 'intelligence'
  | 'compare'
  | 'opportunities'
  | 'projects'
  | 'contracts'
  | 'payments'
  | 'reviews'
  | 'risk'
  | 'corrective'
  | 'compliance'
  | 'incidents'
  | 'audit_logs'
  | 'notifications'
  | 'settings';
