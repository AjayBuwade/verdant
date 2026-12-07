export type UserRole = "enterprise_admin" | "enterprise_reviewer" | "supplier";
export type RequestStatus = "draft" | "active" | "completed" | "archived";
export type SupplierRequestStatus = "pending" | "in_progress" | "submitted" | "overdue" | "completed";
export type SubmissionStatus = "draft" | "submitted" | "under_review" | "changes_requested" | "approved";
export type InvitationStatus = "pending" | "accepted" | "expired" | "revoked";
export type VerificationStatus = "pending" | "unverified" | "verified" | "flagged";
export type EntryMethod = "manual" | "extracted";
export type SubmissionEventType = "created" | "submitted" | "under_review" | "approved" | "correction" | "reminded";

export interface NotificationPreferences {
  submissions: boolean;
  reviews: boolean;
  corrections: boolean;
  due_reminders: boolean;
}

export interface OrganizationRow {
  id: string;
  name: string;
  industry: string | null;
  country: string | null;
  company_size: string | null;
  address: string | null;
  website: string | null;
  logo_url: string | null;
  onboarding_completed: boolean;
  onboarding_step: number;
  created_at: string;
  updated_at: string;
}

export interface ProfileRow {
  id: string;
  organization_id: string | null;
  supplier_id: string | null;
  full_name: string;
  email: string;
  role: UserRole;
  avatar_url: string | null;
  notification_preferences: NotificationPreferences;
  last_active_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TeamInvitationRow {
  id: string;
  organization_id: string;
  email: string;
  role: UserRole;
  supplier_id: string | null;
  status: InvitationStatus;
  invited_by: string | null;
  accepted_at: string | null;
  created_at: string;
}

export interface SupplierRow {
  id: string;
  organization_id: string;
  name: string;
  code: string;
  industry: string | null;
  country: string | null;
  city: string | null;
  contact_person: string | null;
  contact_email: string | null;
  phone: string | null;
  status: "active" | "inactive" | "invited";
  assigned_reviewer_id: string | null;
  invited_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MetricRow {
  id: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  allowed_units: string[];
  description: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface DataRequestRow {
  id: string;
  organization_id: string;
  title: string;
  description: string | null;
  reporting_period: string;
  start_date: string | null;
  due_date: string;
  instructions: string | null;
  status: RequestStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface RequestMetricRow {
  id: string;
  request_id: string;
  metric_id: string;
  is_required: boolean;
  sort_order: number;
}

export interface RequestSupplierRow {
  id: string;
  request_id: string;
  supplier_id: string;
  status: SupplierRequestStatus;
  last_reminded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubmissionRow {
  id: string;
  organization_id: string;
  request_id: string;
  supplier_id: string;
  status: SubmissionStatus;
  reviewer_id: string | null;
  submitted_by: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  approved_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubmissionValueRow {
  id: string;
  submission_id: string;
  metric_id: string;
  value: number | null;
  unit: string;
  extracted_value?: number | null;
  extracted_unit?: string | null;
  entry_method?: EntryMethod;
  confidence?: number | null;
  confirmed_by_supplier?: boolean;
  notes: string | null;
  verification_status: VerificationStatus;
  created_at: string;
  updated_at: string;
}

export interface DocumentRow {
  id: string;
  organization_id: string;
  supplier_id: string;
  submission_id: string | null;
  request_id: string | null;
  metric_id?: string | null;
  is_current?: boolean;
  name: string;
  document_type: string;
  reporting_period: string | null;
  storage_path: string;
  mime_type: string | null;
  file_size: number | null;
  uploaded_by: string | null;
  created_at: string;
}

export interface DocumentExtractionRow {
  id: string;
  document_id: string;
  submission_id: string | null;
  extracted_data: Record<string, unknown>;
  raw_response?: Record<string, unknown> | null;
  error_message?: string | null;
  confidence: number | null;
  status: string;
  completed_at?: string | null;
  created_at: string;
}

export interface ReviewCommentRow {
  id: string;
  submission_id: string;
  author_id: string;
  body: string;
  comment_type: "comment" | "correction_request" | "approval";
  created_at: string;
}

export interface SubmissionEventRow {
  id: string;
  organization_id: string;
  request_id: string | null;
  supplier_id: string | null;
  submission_id: string | null;
  actor_id: string | null;
  event_type: SubmissionEventType;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface NotificationRow {
  id: string;
  organization_id: string;
  user_id: string;
  title: string;
  message: string | null;
  type: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
}
