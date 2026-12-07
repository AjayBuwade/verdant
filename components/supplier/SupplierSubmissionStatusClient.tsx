"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock3,
  Download,
  Eye,
  FileText,
  History,
  MessageSquare,
  Pencil,
} from "lucide-react";
import Card from "@/components/ui/Card";
import StatusBadge, { VerificationStatusBadge } from "@/components/ui/StatusBadge";
import { getDemoSubmissionBundle } from "@/lib/supplier/demo-store";
import type { PortalDocument, PortalSubmissionBundle } from "@/lib/supplier/portal-types";
import { formatDisplayDate } from "@/lib/utils";
import {
  DocumentPreviewModal,
  formatFileSize,
  triggerDocumentDownload,
} from "./DocumentPreviewModal";

export function SupplierSubmissionStatusClient({
  configured,
  initialBundle,
}: {
  configured: boolean;
  initialBundle: PortalSubmissionBundle;
}) {
  const [bundle, setBundle] = useState<PortalSubmissionBundle>(initialBundle);
  const [previewDoc, setPreviewDoc] = useState<PortalDocument | null>(null);

  useEffect(() => {
    if (configured) return;
    const latest = getDemoSubmissionBundle(initialBundle.submissionId);
    if (latest) setBundle(latest);
  }, [configured, initialBundle.submissionId]);

  const correctionComments = bundle.comments.filter(
    (c) => c.commentType === "correction_request",
  );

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
            <h1 className="text-2xl font-semibold text-ink">{bundle.requestTitle}</h1>
            <StatusBadge status={bundle.status} />
          </div>
          <p className="mt-1 text-sm text-muted">
            {bundle.enterpriseName} · {bundle.reportingPeriod} ·{" "}
            {bundle.submittedAt
              ? `Submitted ${formatDisplayDate(bundle.submittedAt)}`
              : "Draft in progress"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {bundle.status === "draft" && (
            <>
              <Link
                href={`/supplier/requests/${bundle.requestId}/submit`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-btn"
              >
                <Pencil size={14} /> Continue Draft
              </Link>
              {bundle.extractions.length > 0 && (
                <Link
                  href={`/supplier/submissions/${bundle.submissionId}/confirm`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-card px-3.5 py-2 text-sm font-medium text-ink hover:bg-surface"
                >
                  Confirm Extracted Data
                </Link>
              )}
            </>
          )}
          {bundle.status === "changes_requested" && (
            <Link
              href={`/supplier/submissions/${bundle.submissionId}/edit`}
              className="inline-flex items-center gap-2 rounded-lg bg-amber px-4 py-2.5 text-sm font-medium text-white hover:opacity-90"
            >
              <Pencil size={15} /> Edit Submission
            </Link>
          )}
        </div>
      </div>

      {/* Status Banner */}
      {bundle.status === "changes_requested" && (
        <div className="rounded-2xl border border-amber/50 bg-tint-amber/40 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle size={20} className="mt-0.5 shrink-0 text-amber" />
              <div className="space-y-1.5">
                <h2 className="text-base font-semibold text-ink">
                  Corrections Requested by Enterprise Reviewer
                </h2>
                <p className="text-sm text-muted">
                  Review the flagged metrics and reviewer comments below, then update your data and
                  resubmit for verification.
                </p>
                {correctionComments.length > 0 && (
                  <div className="mt-2 space-y-1.5">
                    {correctionComments.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-xl border border-amber/30 bg-card px-3.5 py-2.5 text-xs text-ink"
                      >
                        <span className="font-semibold">{c.authorName}:</span> {c.body}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <Link
              href={`/supplier/submissions/${bundle.submissionId}/edit`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
            >
              Edit Submission <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      )}

      {bundle.status === "approved" && (
        <div className="flex items-center gap-3 rounded-2xl border border-accent/30 bg-tint-green/60 p-4 text-sm">
          <CheckCircle2 size={20} className="shrink-0 text-accent" />
          <div>
            <p className="font-semibold text-ink">Submission Approved</p>
            <p className="text-xs text-muted">
              Verified by {bundle.reviewerName ?? "Enterprise Reviewer"} on{" "}
              {formatDisplayDate(bundle.approvedAt ?? bundle.reviewedAt)}.
            </p>
          </div>
        </div>
      )}

      {(bundle.status === "submitted" || bundle.status === "under_review") && (
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-tint-blue/50 p-4 text-sm">
          <Clock3 size={20} className="shrink-0 text-blue" />
          <div>
            <p className="font-semibold text-ink">
              {bundle.status === "under_review"
                ? "Currently Under Enterprise Review"
                : "Submitted — Awaiting Review"}
            </p>
            <p className="text-xs text-muted">
              You will be notified once the reviewer approves your data or requests any
              corrections.
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* Left column: Data & Evidence */}
        <div className="space-y-5">
          <Card title="Submitted Environmental Data">
            {bundle.values.length === 0 ? (
              <p className="text-sm text-muted">No environmental values entered yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                      <th className="pb-3 font-medium">Metric</th>
                      <th className="pb-3 font-medium">Value</th>
                      <th className="pb-3 font-medium">Period</th>
                      <th className="pb-3 font-medium">Verification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {bundle.values.map((v) => (
                      <tr key={v.id} className={v.verificationStatus === "flagged" ? "bg-tint-amber/20" : ""}>
                        <td className="py-3 pr-3">
                          <p className="font-medium text-ink">{v.metricName}</p>
                          {v.notes && <p className="mt-0.5 text-xs text-muted">{v.notes}</p>}
                        </td>
                        <td className="py-3 pr-3 font-semibold tabular-nums text-ink">
                          {v.value !== null ? `${v.value.toLocaleString()} ${v.unit}` : "—"}
                        </td>
                        <td className="py-3 pr-3 text-xs text-muted">{bundle.reportingPeriod}</td>
                        <td className="py-3">
                          <VerificationStatusBadge status={v.verificationStatus} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="Uploaded Evidence">
            {bundle.documents.length === 0 ? (
              <p className="text-sm text-muted">No supporting documents attached.</p>
            ) : (
              <ul className="space-y-2.5">
                {bundle.documents.map((doc) => (
                  <li
                    key={doc.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface text-accent">
                        <FileText size={16} />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">{doc.name}</p>
                        <p className="text-xs text-muted">
                          {doc.metricName ?? doc.documentType} · {formatFileSize(doc.fileSize)} ·{" "}
                          {formatDisplayDate(doc.createdAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewDoc(doc)}
                        className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface"
                      >
                        <Eye size={13} /> Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => triggerDocumentDownload(doc)}
                        className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface"
                      >
                        <Download size={13} /> Download
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {/* Right column: Timeline & Reviewer Comments */}
        <div className="space-y-5">
          <Card title="Request Details">
            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Request</dt>
                <dd className="text-right font-medium text-ink">
                  <Link
                    href={`/supplier/requests/${bundle.requestId}`}
                    className="text-blue hover:underline"
                  >
                    {bundle.requestTitle}
                  </Link>
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Enterprise</dt>
                <dd className="font-medium text-ink">{bundle.enterpriseName}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Reporting Period</dt>
                <dd className="font-medium text-ink">{bundle.reportingPeriod}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Due Date</dt>
                <dd className="font-medium text-ink">{formatDisplayDate(bundle.dueDate)}</dd>
              </div>
            </dl>
          </Card>

          <Card title="Reviewer Comments">
            {bundle.comments.length === 0 ? (
              <div className="flex items-center gap-2 text-sm text-muted">
                <MessageSquare size={15} />
                <span>No reviewer comments yet.</span>
              </div>
            ) : (
              <ul className="space-y-3">
                {bundle.comments.map((c) => (
                  <li key={c.id} className="rounded-xl border border-line bg-surface/60 p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{c.authorName}</span>
                      <span className="text-[11px] text-muted">
                        {formatDisplayDate(c.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-ink">{c.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Submission Timeline">
            {bundle.timeline.length === 0 ? (
              <p className="text-sm text-muted">No timeline events recorded.</p>
            ) : (
              <ol className="space-y-3">
                {bundle.timeline.map((ev) => (
                  <li key={ev.id} className="flex items-start gap-2.5 text-xs">
                    <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-mint-soft text-accent">
                      <History size={12} />
                    </span>
                    <div>
                      <p className="font-medium text-ink">{ev.summary}</p>
                      <p className="text-[11px] text-muted">
                        {ev.actorName} · {formatDisplayDate(ev.createdAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>

      <DocumentPreviewModal document={previewDoc} onClose={() => setPreviewDoc(null)} />
    </div>
  );
}
