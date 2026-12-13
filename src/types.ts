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
  completed_projects?: number;
  active_projects?: number;
  avg_rating?: number;
  review_count?: number;
}

export interface AuthContextData {
  token?: string;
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
  is_demo: number;
  created_at: string;
}

export interface NotificationRecord {
  id: number;
  user_id: number;
  title: string;
  message: string;
  event_type: string;
  link_tab: string;
  is_read: number;
  email_status: 'sent' | 'not_configured' | 'failed' | 'in_app_only';
  is_demo: number;
  created_at: string;
}

export type WorkspaceTab =
  | 'overview'
  | 'vendors'
  | 'opportunities'
  | 'projects'
  | 'contracts'
  | 'payments'
  | 'reviews'
  | 'risk'
  | 'compliance'
  | 'incidents'
  | 'notifications'
  | 'settings';
