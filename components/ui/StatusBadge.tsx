import type { RequestStatus, SubmissionStatus, SupplierRequestStatus, UserRole, VerificationStatus } from "@/types/database";

const SUBMISSION_MAP: Record<SubmissionStatus, [string, string]> = {
  draft: ["Draft", "bg-surface text-muted"],
  submitted: ["Submitted", "bg-tint-blue text-blue"],
  under_review: ["Under Review", "bg-tint-purple text-purple"],
  changes_requested: ["Changes Requested", "bg-tint-amber text-amber"],
  approved: ["Approved", "bg-tint-green text-accent"],
};

const REQUEST_MAP: Record<RequestStatus, [string, string]> = {
  draft: ["Draft", "bg-surface text-muted"],
  active: ["Active", "bg-tint-green text-accent"],
  completed: ["Completed", "bg-tint-blue text-blue"],
  archived: ["Archived", "bg-surface text-muted"],
};

const SUPPLIER_REQUEST_MAP: Record<SupplierRequestStatus, [string, string]> = {
  pending: ["Pending", "bg-surface text-muted"],
  in_progress: ["In Progress", "bg-tint-blue text-blue"],
  submitted: ["Submitted", "bg-tint-purple text-purple"],
  overdue: ["Overdue", "bg-tint-red text-red"],
  completed: ["Completed", "bg-tint-green text-accent"],
};

const VERIFICATION_MAP: Record<VerificationStatus, [string, string]> = {
  pending: ["Pending", "bg-tint-amber text-amber"],
  unverified: ["Unverified", "bg-tint-amber text-amber"],
  verified: ["Verified", "bg-tint-green text-accent"],
  flagged: ["Flagged", "bg-tint-red text-red"],
};

const ROLE_MAP: Record<UserRole, [string, string]> = {
  enterprise_admin: ["Enterprise Admin", "bg-tint-green text-accent"],
  enterprise_reviewer: ["Reviewer", "bg-tint-blue text-blue"],
  supplier: ["Supplier", "bg-tint-purple text-purple"],
};

function Pill({ label, cls }: { label: string; cls: string }) {
  return <span className={`inline-block whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium ${cls}`}>{label}</span>;
}

export default function StatusBadge({ status }: { status: SubmissionStatus }) {
  const [label, cls] = SUBMISSION_MAP[status];
  return <Pill label={label} cls={cls} />;
}

export function RequestStatusBadge({ status, overdue = false }: { status: RequestStatus; overdue?: boolean }) {
  if (overdue && status === "active") {
    return <Pill label="Overdue" cls="bg-tint-red text-red" />;
  }
  const [label, cls] = REQUEST_MAP[status];
  return <Pill label={label} cls={cls} />;
}

export function SupplierRequestStatusBadge({ status }: { status: SupplierRequestStatus }) {
  const [label, cls] = SUPPLIER_REQUEST_MAP[status];
  return <Pill label={label} cls={cls} />;
}

export function VerificationStatusBadge({ status }: { status: VerificationStatus }) {
  const [label, cls] = VERIFICATION_MAP[status];
  return <Pill label={label} cls={cls} />;
}

export function RoleBadge({ role }: { role: UserRole }) {
  const [label, cls] = ROLE_MAP[role];
  return <Pill label={label} cls={cls} />;
}
