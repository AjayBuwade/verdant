"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  FileText,
  Info,
} from "lucide-react";
import Card from "@/components/ui/Card";
import StatusBadge, { SupplierRequestStatusBadge } from "@/components/ui/StatusBadge";
import { DEMO_SUPPLIER_ID, getDemoSupplierRequests } from "@/lib/supplier/demo-store";
import type { PortalRequestSummary, PortalReviewComment } from "@/lib/supplier/portal-types";
import { formatDisplayDate } from "@/lib/utils";

export function SupplierRequestDetailClient({
  configured,
  initialRequest,
  comments,
}: {
  configured: boolean;
  initialRequest: PortalRequestSummary;
  comments: PortalReviewComment[];
}) {
  const [request, setRequest] = useState<PortalRequestSummary>(initialRequest);

  useEffect(() => {
    if (configured) return;
    const updated = getDemoSupplierRequests(DEMO_SUPPLIER_ID).find(
      (r) => r.requestId === initialRequest.requestId,
    );
    if (updated) setRequest(updated);
  }, [configured, initialRequest.requestId]);

  const status = request.submissionStatus;
  const hasDraft = status === "draft";
  const isChangesRequested = status === "changes_requested";
  const isSubmittedOrApproved =
    status === "submitted" || status === "under_review" || status === "approved";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/supplier/dashboard"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink"
          >
            <ArrowLeft size={14} /> Back to Supplier Dashboard
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold text-ink">{request.title}</h1>
            <SupplierRequestStatusBadge status={request.supplierRequestStatus} />
            {status && <StatusBadge status={status} />}
          </div>
          <p className="mt-1 text-sm text-muted">
            Requested by <span className="font-medium text-ink">{request.enterpriseName}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!status && (
            <Link
              href={`/supplier/requests/${request.requestId}/submit`}
              className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-btn"
            >
              Start Submission <ArrowRight size={15} />
            </Link>
          )}
          {hasDraft && (
            <Link
              href={`/supplier/requests/${request.requestId}/submit`}
              className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-btn"
            >
              Continue Draft <ArrowRight size={15} />
            </Link>
          )}
          {isChangesRequested && request.submissionId && (
            <Link
              href={`/supplier/submissions/${request.submissionId}/edit`}
              className="inline-flex items-center gap-2 rounded-lg bg-amber px-4 py-2.5 text-sm font-medium text-white hover:opacity-90"
            >
              Edit & Resubmit <ArrowRight size={15} />
            </Link>
          )}
          {request.submissionId && isSubmittedOrApproved && (
            <Link
              href={`/supplier/submissions/${request.submissionId}`}
              className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-btn"
            >
              View Submitted Data <ArrowRight size={15} />
            </Link>
          )}
        </div>
      </div>

      {isChangesRequested && (
        <div className="rounded-2xl border border-amber/40 bg-tint-amber/40 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold text-ink">Reviewer requested corrections</p>
              <p className="text-muted">
                Please review the comments below and update your submitted values or supporting
                documents before resubmitting.
              </p>
              {comments
                .filter((c) => c.commentType === "correction_request")
                .slice(0, 2)
                .map((c) => (
                  <p key={c.id} className="rounded-lg bg-card/80 px-3 py-2 text-xs text-ink">
                    {c.body}
                  </p>
                ))}
            </div>
          </div>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <Card title="Request Instructions">
            <div className="space-y-4 text-sm">
              {request.description && <p className="text-ink">{request.description}</p>}
              <div className="rounded-xl border border-line bg-surface p-4">
                <div className="flex items-start gap-2.5">
                  <Info size={16} className="mt-0.5 shrink-0 text-accent" />
                  <p className="text-sm text-ink">
                    {request.instructions ||
                      "Please report accurate facility-level activity figures for the selected reporting period and upload supporting invoices, meter logs, or bills."}
                  </p>
                </div>
              </div>
            </div>
          </Card>

          <Card title="Required & Optional Metrics">
            {request.metrics.length === 0 ? (
              <p className="text-sm text-muted">No metrics configured for this request.</p>
            ) : (
              <div className="space-y-3">
                {request.metrics.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-line p-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-ink">{m.name}</p>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                            m.isRequired
                              ? "bg-tint-green text-accent"
                              : "bg-surface text-muted"
                          }`}
                        >
                          {m.isRequired ? "Required" : "Optional"}
                        </span>
                      </div>
                      {m.description && (
                        <p className="mt-1 text-xs text-muted">{m.description}</p>
                      )}
                    </div>
                    <div className="text-right text-xs">
                      <span className="rounded-lg bg-surface px-2.5 py-1 font-medium text-ink">
                        Unit: {m.allowedUnits.join(" / ")}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          <Card title="Request Summary">
            <dl className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-1.5 text-muted">
                  <Building2 size={14} /> Enterprise
                </dt>
                <dd className="font-medium text-ink">{request.enterpriseName}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-1.5 text-muted">
                  <Calendar size={14} /> Reporting Period
                </dt>
                <dd className="font-medium text-ink">{request.reportingPeriod}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-1.5 text-muted">
                  <Calendar size={14} /> Due Date
                </dt>
                <dd className="font-medium text-ink">{formatDisplayDate(request.dueDate)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
                <dt className="flex items-center gap-1.5 text-muted">
                  <FileText size={14} /> Submission Status
                </dt>
                <dd>{status ? <StatusBadge status={status} /> : <span className="text-xs text-muted">Not started</span>}</dd>
              </div>
            </dl>
          </Card>

          <Card title="Before You Submit">
            <ul className="space-y-2.5 text-xs text-muted">
              <li className="flex items-start gap-2">
                <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-accent" />
                <span>Complete every metric marked as Required.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-accent" />
                <span>Attach supporting PDF, JPG, JPEG, or PNG utility bills or receipts.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-accent" />
                <span>Verify any document-extracted suggestions before final submission.</span>
              </li>
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
