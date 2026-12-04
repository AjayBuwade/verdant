export type RequestStatus = "draft" | "active" | "completed" | "archived";
export type SupplierRequestStatus = "pending" | "in_progress" | "submitted" | "overdue" | "completed";
export type SubmissionStatus = "draft" | "submitted" | "under_review" | "changes_requested" | "approved";

export interface Supplier { id: string; name: string; code: string; industry: string; city: string }
export interface DataRequest {
  id: string; title: string; period: string; created: string; due: string;
  status: RequestStatus; supplierIds: string[];
}
export interface Submission {
  id: string; requestId: string; supplierId: string; status: SubmissionStatus; updated: string;
}
export type ActivityType = "submitted" | "created" | "approved" | "correction";
export interface Activity { id: string; type: ActivityType; requestId: string; supplierId?: string; date: string }
