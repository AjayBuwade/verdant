import type {
  EntryMethod,
  RequestStatus,
  SubmissionEventType,
  SubmissionStatus,
  SupplierRequestStatus,
  VerificationStatus,
} from "@/types/database";

export interface PortalMetricDef {
  id: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  allowedUnits: string[];
  description: string | null;
  isRequired: boolean;
  sortOrder: number;
}

export interface PortalSubmissionValue {
  id: string;
  metricId: string;
  metricCode: string;
  metricName: string;
  value: number | null;
  unit: string;
  allowedUnits: string[];
  extractedValue?: number | null;
  extractedUnit?: string | null;
  entryMethod?: EntryMethod;
  confidence?: number | null;
  confirmedBySupplier?: boolean;
  notes: string | null;
  verificationStatus: VerificationStatus;
  isRequired: boolean;
}

export interface PortalDocument {
  id: string;
  submissionId: string | null;
  requestId: string | null;
  requestTitle: string;
  name: string;
  documentType: string;
  metricId: string | null;
  metricCode: string | null;
  metricName: string | null;
  reportingPeriod: string;
  storagePath: string;
  mimeType: string | null;
  fileSize: number | null;
  isCurrent?: boolean;
  createdAt: string;
  previewUrl?: string | null;
}

export interface PortalExtractionSuggestion {
  id: string;
  extractionRowId?: string;
  documentId: string;
  documentName: string;
  submissionId: string | null;
  metricId: string;
  metricCode: string;
  metricName: string;
  suggestedValue: number | null;
  suggestedUnit: string;
  extractedUnit?: string | null;
  sourceReference: string;
  confidence: number;
  confidenceTier?: "high" | "medium" | "low";
  alternatives?: number[];
  unitMismatch?: boolean;
  unitMismatchMessage?: string | null;
  warnings?: string[];
  status: "pending" | "confirmed" | "rejected";
  createdAt: string;
}

export interface PortalReviewComment {
  id: string;
  submissionId: string;
  authorId: string;
  authorName: string;
  body: string;
  commentType: "comment" | "correction_request" | "approval";
  metricCode?: string | null;
  metricName?: string | null;
  createdAt: string;
}

export interface PortalTimelineEvent {
  id: string;
  eventType: SubmissionEventType;
  actorName: string;
  requestId: string | null;
  requestTitle: string;
  submissionId: string | null;
  supplierName?: string | null;
  createdAt: string;
  summary: string;
}

export interface PortalRequestSummary {
  requestId: string;
  assignmentId: string;
  title: string;
  description: string | null;
  enterpriseName: string;
  reportingPeriod: string;
  startDate: string | null;
  dueDate: string;
  instructions: string | null;
  requestStatus: RequestStatus;
  supplierRequestStatus: SupplierRequestStatus;
  submissionId: string | null;
  submissionStatus: SubmissionStatus | null;
  updatedAt: string | null;
  metrics: PortalMetricDef[];
}

export interface PortalNotification {
  id: string;
  title: string;
  message: string | null;
  type: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface PortalSubmissionBundle {
  submissionId: string;
  organizationId: string;
  supplierId: string;
  supplierName: string;
  supplierCode: string;
  supplierIndustry: string | null;
  supplierLocation: string | null;
  supplierEmail: string | null;
  requestId: string;
  requestTitle: string;
  enterpriseName: string;
  reportingPeriod: string;
  dueDate: string;
  instructions: string | null;
  status: SubmissionStatus;
  reviewerId: string | null;
  reviewerName: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  approvedAt: string | null;
  notes: string | null;
  values: PortalSubmissionValue[];
  documents: PortalDocument[];
  extractions: PortalExtractionSuggestion[];
  comments: PortalReviewComment[];
  timeline: PortalTimelineEvent[];
}
