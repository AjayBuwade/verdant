"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Flag,
  History,
  MessageSquare,
  Pencil,
  Save,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  DocumentPreviewModal,
  formatFileSize,
  triggerDocumentDownload,
} from "@/components/supplier/DocumentPreviewModal";
import { Button } from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { FormField, Input, Select, Textarea } from "@/components/ui/FormField";
import { Modal } from "@/components/ui/Modal";
import StatusBadge, { VerificationStatusBadge } from "@/components/ui/StatusBadge";
import { getDemoSubmissionBundle } from "@/lib/supplier/demo-store";
import type {
  PortalDocument,
  PortalSubmissionBundle,
  PortalSubmissionValue,
} from "@/lib/supplier/portal-types";
import {
  reviewerApproveSubmission,
  reviewerRequestCorrections,
  reviewerSaveMetricValue,
  reviewerSaveReview,
} from "@/lib/supplier/submission-actions";
import { formatDisplayDate } from "@/lib/utils";
import type { VerificationStatus } from "@/types/database";

export function SubmissionReviewClient({
  configured,
  userId,
  userName,
  canReview,
  initialBundle,
}: {
  configured: boolean;
  userId: string | null;
  userName: string;
  canReview: boolean;
  initialBundle: PortalSubmissionBundle;
}) {
  const router = useRouter();
  const [bundle, setBundle] = useState<PortalSubmissionBundle>(initialBundle);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(
    initialBundle.documents[0]?.id ?? null,
  );
  const [modalPreviewDoc, setModalPreviewDoc] = useState<PortalDocument | null>(null);

  // Inline metric edit state
  const [editingMetricId, setEditingMetricId] = useState<string | null>(null);
  const [editValueText, setEditValueText] = useState("");
  const [editUnit, setEditUnit] = useState("");
  const [savingMetricId, setSavingMetricId] = useState<string | null>(null);

  // Bottom review action states
  const [savingReview, setSavingReview] = useState(false);
  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [correctionMetricId, setCorrectionMetricId] = useState<string>("all");
  const [correctionComment, setCorrectionComment] = useState("");
  const [overallComment, setOverallComment] = useState("");
  const [sendingCorrection, setSendingCorrection] = useState(false);

  const [approveDialogOpen, setApproveDialogOpen] = useState(false);
  const [approvalChecked, setApprovalChecked] = useState(false);
  const [approving, setApproving] = useState(false);

  useEffect(() => {
    if (configured) return;
    const latest = getDemoSubmissionBundle(initialBundle.submissionId);
    if (latest) {
      setBundle(latest);
      if (!selectedDocId && latest.documents[0]) {
        setSelectedDocId(latest.documents[0].id);
      }
    }
  }, [configured, initialBundle.submissionId, selectedDocId]);

  const selectedDoc =
    bundle.documents.find((d) => d.id === selectedDocId) ?? bundle.documents[0] ?? null;

  const isApproved = bundle.status === "approved";

  function startEditingValue(val: PortalSubmissionValue) {
    setEditingMetricId(val.metricId);
    setEditValueText(val.value !== null ? String(val.value) : "");
    setEditUnit(val.unit);
  }

  async function saveMetricEdit(val: PortalSubmissionValue) {
    const trimmed = editValueText.trim();
    const numeric = trimmed === "" ? null : Number(trimmed);
    if (trimmed !== "" && (Number.isNaN(numeric) || (numeric ?? 0) < 0)) {
      toast.error("Please enter a valid non-negative number.");
      return;
    }

    setSavingMetricId(val.metricId);
    try {
      await reviewerSaveMetricValue({
        configured,
        submissionId: bundle.submissionId,
        metricId: val.metricId,
        value: numeric,
        unit: editUnit,
        verificationStatus: val.verificationStatus,
      });

      setBundle((prev) => ({
        ...prev,
        values: prev.values.map((v) =>
          v.metricId === val.metricId ? { ...v, value: numeric, unit: editUnit } : v,
        ),
      }));
      setEditingMetricId(null);
      toast.success(`Updated ${val.metricName}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save metric value.");
    } finally {
      setSavingMetricId(null);
    }
  }

  async function setMetricVerification(
    val: PortalSubmissionValue,
    nextStatus: VerificationStatus,
  ) {
    setSavingMetricId(val.metricId);
    try {
      await reviewerSaveMetricValue({
        configured,
        submissionId: bundle.submissionId,
        metricId: val.metricId,
        value: val.value,
        unit: val.unit,
        verificationStatus: nextStatus,
      });

      setBundle((prev) => ({
        ...prev,
        values: prev.values.map((v) =>
          v.metricId === val.metricId ? { ...v, verificationStatus: nextStatus } : v,
        ),
      }));

      toast.success(
        nextStatus === "flagged"
          ? `${val.metricName} flagged for attention.`
          : nextStatus === "verified"
            ? `${val.metricName} marked verified.`
            : `${val.metricName} set to pending.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update verification status.");
    } finally {
      setSavingMetricId(null);
    }
  }

  async function handleSaveReview() {
    setSavingReview(true);
    try {
      const nextStatus = await reviewerSaveReview({
        configured,
        bundle,
        reviewerId: userId,
        reviewerName: userName,
      });

      if (!configured) {
        const latest = getDemoSubmissionBundle(bundle.submissionId);
        if (latest) setBundle(latest);
      } else {
        setBundle((prev) => ({
          ...prev,
          status: nextStatus,
          reviewerId: userId,
          reviewerName: userName,
          reviewedAt: new Date().toISOString(),
        }));
      }

      toast.success("Review progress saved.");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save review.");
    } finally {
      setSavingReview(false);
    }
  }

  async function handleSendCorrectionRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!correctionComment.trim()) {
      toast.error("Please describe what needs to be corrected.");
      return;
    }

    const chosenMetric = bundle.values.find((v) => v.metricId === correctionMetricId);
    const metricName = chosenMetric ? chosenMetric.metricName : "Overall Submission";

    setSendingCorrection(true);
    try {
      await reviewerRequestCorrections({
        configured,
        bundle,
        reviewerId: userId,
        reviewerName: userName,
        metricId: correctionMetricId,
        metricName,
        correctionComment,
        overallComment,
      });

      if (!configured) {
        const latest = getDemoSubmissionBundle(bundle.submissionId);
        if (latest) setBundle(latest);
      } else {
        setBundle((prev) => ({
          ...prev,
          status: "changes_requested",
          reviewerId: userId,
          reviewerName: userName,
          reviewedAt: new Date().toISOString(),
          values: prev.values.map((v) =>
            correctionMetricId === "all" || v.metricId === correctionMetricId
              ? { ...v, verificationStatus: "flagged" }
              : v,
          ),
        }));
      }

      setCorrectionModalOpen(false);
      setCorrectionComment("");
      setOverallComment("");
      toast.success("Correction request sent to supplier.");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to request corrections.");
    } finally {
      setSendingCorrection(false);
    }
  }

  async function handleApproveSubmission() {
    if (!approvalChecked) {
      toast.error("Please confirm that all required metrics and evidence have been reviewed.");
      return;
    }

    setApproving(true);
    try {
      await reviewerApproveSubmission({
        configured,
        bundle,
        reviewerId: userId,
        reviewerName: userName,
      });

      if (!configured) {
        const latest = getDemoSubmissionBundle(bundle.submissionId);
        if (latest) setBundle(latest);
      } else {
        const now = new Date().toISOString();
        setBundle((prev) => ({
          ...prev,
          status: "approved",
          reviewerId: userId,
          reviewerName: userName,
          reviewedAt: now,
          approvedAt: now,
          values: prev.values.map((v) => ({ ...v, verificationStatus: "verified" })),
        }));
      }

      setApproveDialogOpen(false);
      setApprovalChecked(false);
      toast.success("Submission approved! Dashboard and reports have been updated.");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to approve submission.");
    } finally {
      setApproving(false);
    }
  }

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/submissions"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink"
          >
            <ArrowLeft size={14} /> Back to Submissions
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold text-ink">
              <Link
                href={`/suppliers/${bundle.supplierId}`}
                className="hover:text-accent hover:underline"
              >
                {bundle.supplierName}
              </Link>
            </h1>
            <span className="rounded-md bg-surface px-2 py-0.5 text-xs font-medium text-muted">
              {bundle.supplierCode}
            </span>
            <StatusBadge status={bundle.status} />
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
            <Link
              href={`/requests/${bundle.requestId}`}
              className="font-medium text-blue hover:underline"
            >
              {bundle.requestTitle}
            </Link>
            <span>Reporting Period: {bundle.reportingPeriod}</span>
            <span>
              Submitted Date:{" "}
              {bundle.submittedAt ? formatDisplayDate(bundle.submittedAt) : "Not yet submitted"}
            </span>
          </div>
        </div>

        {bundle.reviewerName && (
          <div className="rounded-xl border border-line bg-card px-3.5 py-2 text-xs">
            <p className="text-muted">Assigned Reviewer</p>
            <p className="font-semibold text-ink">{bundle.reviewerName}</p>
          </div>
        )}
      </div>

      {isApproved && (
        <div className="flex items-center gap-3 rounded-2xl border border-accent/30 bg-tint-green/60 p-4 text-sm">
          <CheckCircle2 size={20} className="shrink-0 text-accent" />
          <div>
            <p className="font-semibold text-ink">Approved & Published to Reports</p>
            <p className="text-xs text-muted">
              Verified on {formatDisplayDate(bundle.approvedAt ?? bundle.reviewedAt)}. Approved
              values are automatically included in{" "}
              <Link href="/reports" className="font-medium text-accent underline">
                Reports
              </Link>{" "}
              and{" "}
              <Link href="/reports/supplier-data" className="font-medium text-accent underline">
                Supplier Data Table
              </Link>
              .
            </p>
          </div>
        </div>
      )}

      {/* Two-Column Interface */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        {/* Left Column: Environmental Data */}
        <div className="min-w-0 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">Environmental Data</h2>
            <span className="text-xs text-muted">
              {bundle.values.filter((v) => v.verificationStatus === "verified").length} of{" "}
              {bundle.values.length} metrics verified
            </span>
          </div>

          {bundle.values.length === 0 ? (
            <Card title="Submitted Metrics">
              <p className="text-sm text-muted">No metric values have been entered yet.</p>
            </Card>
          ) : (
            bundle.values.map((val) => {
              const linkedDocs = bundle.documents.filter(
                (d) => d.metricId === val.metricId || d.metricCode === val.metricCode,
              );
              const isEditing = editingMetricId === val.metricId;

              return (
                <section
                  key={val.metricId}
                  className={`rounded-2xl border bg-card p-5 shadow-[0_1px_2px_rgba(7,29,26,0.04)] ${
                    val.verificationStatus === "flagged"
                      ? "border-amber/60 bg-tint-amber/20"
                      : "border-line"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-ink">{val.metricName}</h3>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                            val.isRequired
                              ? "bg-tint-green text-accent"
                              : "bg-surface text-muted"
                          }`}
                        >
                          {val.isRequired ? "Required" : "Optional"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        Reporting Period: {bundle.reportingPeriod}
                      </p>
                    </div>
                    <VerificationStatusBadge status={val.verificationStatus} />
                  </div>

                  {/* Submitted Value or Inline Editor */}
                  <div className="mt-4 rounded-xl border border-line bg-surface/60 p-3.5">
                    {isEditing ? (
                      <div className="flex flex-wrap items-end gap-2.5">
                        <div className="min-w-[140px] flex-1">
                          <label className="mb-1 block text-xs font-medium text-muted">
                            Value
                          </label>
                          <Input
                            type="number"
                            step="any"
                            min="0"
                            value={editValueText}
                            onChange={(e) => setEditValueText(e.target.value)}
                          />
                        </div>
                        <div className="w-28">
                          <label className="mb-1 block text-xs font-medium text-muted">
                            Unit
                          </label>
                          {val.allowedUnits.length > 1 ? (
                            <Select
                              value={editUnit}
                              onChange={(e) => setEditUnit(e.target.value)}
                            >
                              {val.allowedUnits.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </Select>
                          ) : (
                            <Input value={editUnit} disabled readOnly />
                          )}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          loading={savingMetricId === val.metricId}
                          onClick={() => void saveMetricEdit(val)}
                        >
                          <Check size={14} /> Save
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setEditingMetricId(null)}
                        >
                          <X size={14} /> Cancel
                        </Button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs text-muted">Submitted Value</p>
                          <p className="text-xl font-semibold tabular-nums text-ink">
                            {val.value !== null ? val.value.toLocaleString() : "—"}{" "}
                            <span className="text-sm font-medium text-muted">{val.unit}</span>
                          </p>
                        </div>

                        {canReview && !isApproved && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startEditingValue(val)}
                              className="inline-flex items-center gap-1 rounded-lg border border-line bg-card px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface"
                            >
                              <Pencil size={12} /> Edit Value
                            </button>
                            <button
                              type="button"
                              disabled={savingMetricId === val.metricId}
                              onClick={() =>
                                void setMetricVerification(
                                  val,
                                  val.verificationStatus === "flagged" ? "pending" : "flagged",
                                )
                              }
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                                val.verificationStatus === "flagged"
                                  ? "border-amber bg-tint-amber text-amber"
                                  : "border-line bg-card text-muted hover:text-amber"
                              }`}
                            >
                              <Flag size={12} />{" "}
                              {val.verificationStatus === "flagged" ? "Flagged" : "Flag Issue"}
                            </button>
                            <button
                              type="button"
                              disabled={savingMetricId === val.metricId}
                              onClick={() =>
                                void setMetricVerification(
                                  val,
                                  val.verificationStatus === "verified" ? "pending" : "verified",
                                )
                              }
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                                val.verificationStatus === "verified"
                                  ? "border-accent bg-tint-green text-accent"
                                  : "border-line bg-card text-muted hover:text-accent"
                              }`}
                            >
                              <Check size={12} />{" "}
                              {val.verificationStatus === "verified" ? "Verified" : "Verify"}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {val.notes && (
                    <p className="mt-3 text-xs text-muted">
                      <strong className="text-ink">Supplier note:</strong> {val.notes}
                    </p>
                  )}

                  {/* Source Document Link */}
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs">
                    <span className="text-muted">Source document:</span>
                    {linkedDocs.length === 0 ? (
                      <span className="text-muted">
                        {bundle.documents.length > 0
                          ? "See supporting documents panel"
                          : "No document linked"}
                      </span>
                    ) : (
                      linkedDocs.map((doc) => (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => setSelectedDocId(doc.id)}
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium ${
                            selectedDoc?.id === doc.id
                              ? "bg-mint text-brand"
                              : "bg-surface text-blue hover:bg-tint-blue"
                          }`}
                        >
                          <FileText size={12} /> {doc.name}
                        </button>
                      ))
                    )}
                  </div>
                </section>
              );
            })
          )}
        </div>

        {/* Right Column: Supporting Evidence */}
        <div className="min-w-0 space-y-5">
          <Card title="Supporting Evidence">
            {bundle.documents.length === 0 ? (
              <p className="text-sm text-muted">No supporting documents uploaded.</p>
            ) : (
              <div className="space-y-4">
                <ul className="space-y-2">
                  {bundle.documents.map((doc) => {
                    const active = selectedDoc?.id === doc.id;
                    return (
                      <li
                        key={doc.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border p-3 text-xs transition-colors ${
                          active
                            ? "border-accent bg-mint-soft/45"
                            : "border-line bg-card hover:bg-surface"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedDocId(doc.id)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface text-accent">
                            <FileText size={15} />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-ink">{doc.name}</p>
                            <p className="text-[11px] text-muted">
                              {doc.metricName ?? doc.documentType} ·{" "}
                              {formatDisplayDate(doc.createdAt)} · {formatFileSize(doc.fileSize)}
                            </p>
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setModalPreviewDoc(doc)}
                            title="Open preview modal"
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue hover:bg-tint-blue"
                          >
                            <ExternalLink size={13} /> Open
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerDocumentDownload(doc)}
                            title="Download document"
                            className="grid size-7 place-items-center rounded-md text-muted hover:bg-surface hover:text-ink"
                          >
                            <Download size={13} />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                {/* Inline Document Preview */}
                {selectedDoc && (
                  <div className="rounded-xl border border-line bg-surface/60 p-3">
                    <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-semibold text-ink">
                        Preview: {selectedDoc.name}
                      </span>
                      {selectedDoc.previewUrl && (
                        <a
                          href={selectedDoc.previewUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex shrink-0 items-center gap-1 font-medium text-blue hover:underline"
                        >
                          Open in new tab <ExternalLink size={12} />
                        </a>
                      )}
                    </div>

                    {selectedDoc.previewUrl &&
                    (selectedDoc.mimeType?.startsWith("image/") ||
                      /\.(png|jpe?g)$/i.test(selectedDoc.name)) ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={selectedDoc.previewUrl}
                        alt={selectedDoc.name}
                        className="max-h-72 w-full rounded-lg border border-line bg-card object-contain"
                      />
                    ) : selectedDoc.previewUrl &&
                      (selectedDoc.mimeType === "application/pdf" ||
                        selectedDoc.name.toLowerCase().endsWith(".pdf")) ? (
                      <iframe
                        src={selectedDoc.previewUrl}
                        title={selectedDoc.name}
                        className="h-72 w-full rounded-lg border border-line bg-card"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-line bg-card px-4 py-8 text-center">
                        <FileText size={24} className="mb-2 text-accent" />
                        <p className="text-xs font-medium text-ink">{selectedDoc.name}</p>
                        <p className="mt-1 text-[11px] text-muted">
                          Linked metric: {selectedDoc.metricName ?? selectedDoc.documentType}
                        </p>
                        <button
                          type="button"
                          onClick={() => triggerDocumentDownload(selectedDoc)}
                          className="mt-3 inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface"
                        >
                          <Download size={12} /> Download Copy
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </Card>

          <Card title="Review Comments">
            {bundle.comments.length === 0 ? (
              <div className="flex items-center gap-2 text-sm text-muted">
                <MessageSquare size={15} />
                <span>No review comments recorded yet.</span>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {bundle.comments.map((c) => (
                  <li
                    key={c.id}
                    className={`rounded-xl border p-3 text-xs ${
                      c.commentType === "correction_request"
                        ? "border-amber/40 bg-tint-amber/30"
                        : c.commentType === "approval"
                          ? "border-accent/30 bg-tint-green/35"
                          : "border-line bg-surface/60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{c.authorName}</span>
                      <span className="text-[11px] text-muted">
                        {formatDisplayDate(c.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-ink">{c.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Submission Timeline">
            {bundle.timeline.length === 0 ? (
              <p className="text-sm text-muted">No activity recorded.</p>
            ) : (
              <ol className="space-y-2.5">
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

      {/* Bottom Sticky Review Actions */}
      {canReview && !isApproved && (
        <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card/95 p-4 shadow-lg backdrop-blur">
          <p className="text-xs text-muted">
            Status: <strong className="text-ink">{bundle.status.replace("_", " ")}</strong> ·{" "}
            {bundle.values.filter((v) => v.verificationStatus === "flagged").length} flagged
            metric(s)
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              loading={savingReview}
              onClick={() => void handleSaveReview()}
            >
              <Save size={15} /> Save Review
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                const flagged = bundle.values.find((v) => v.verificationStatus === "flagged");
                setCorrectionMetricId(flagged?.metricId ?? "all");
                setCorrectionModalOpen(true);
              }}
            >
              <AlertTriangle size={15} /> Request Corrections
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => setApproveDialogOpen(true)}
            >
              <CheckCircle2 size={15} /> Approve Submission
            </Button>
          </div>
        </div>
      )}

      {/* Request Corrections Modal */}
      <Modal
        open={correctionModalOpen}
        onClose={() => setCorrectionModalOpen(false)}
        title="Request Corrections"
        description={`Send a correction request to ${bundle.supplierName} and set submission status to Changes Requested.`}
      >
        <form onSubmit={handleSendCorrectionRequest} className="space-y-4">
          <FormField label="Select Metric or Section" htmlFor="correction-metric">
            <Select
              id="correction-metric"
              value={correctionMetricId}
              onChange={(e) => setCorrectionMetricId(e.target.value)}
            >
              <option value="all">Overall Submission</option>
              {bundle.values.map((v) => (
                <option key={v.metricId} value={v.metricId}>
                  {v.metricName} ({v.value !== null ? `${v.value} ${v.unit}` : "Empty"})
                </option>
              ))}
            </Select>
          </FormField>

          <FormField label="Correction Comment" htmlFor="correction-comment" required>
            <Textarea
              id="correction-comment"
              rows={4}
              value={correctionComment}
              onChange={(e) => setCorrectionComment(e.target.value)}
              placeholder="Explain the discrepancy or missing evidence the supplier needs to fix..."
            />
          </FormField>

          <FormField label="Overall Comment (optional)" htmlFor="overall-correction-comment">
            <Textarea
              id="overall-correction-comment"
              rows={2}
              value={overallComment}
              onChange={(e) => setOverallComment(e.target.value)}
              placeholder="Optional summary note for the supplier..."
            />
          </FormField>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCorrectionModalOpen(false)}
              disabled={sendingCorrection}
            >
              Cancel
            </Button>
            <Button type="submit" loading={sendingCorrection}>
              Send Correction Request
            </Button>
          </div>
        </form>
      </Modal>

      {/* Approval Confirmation Modal */}
      <Modal
        open={approveDialogOpen}
        onClose={() => setApproveDialogOpen(false)}
        title="Approve Submission?"
        description="Approving this submission marks all submitted metric values as verified and publishes them to Enterprise Reports."
        className="max-w-md"
      >
        <div className="space-y-4">
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line bg-surface p-3 text-xs text-ink">
            <input
              type="checkbox"
              checked={approvalChecked}
              onChange={(e) => setApprovalChecked(e.target.checked)}
              className="mt-0.5 size-4 accent-accent"
            />
            <span>
              I confirm that all required environmental metrics and supporting evidence have been
              reviewed.
            </span>
          </label>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setApproveDialogOpen(false)}
              disabled={approving}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={approving}
              disabled={!approvalChecked}
              onClick={() => void handleApproveSubmission()}
            >
              Confirm Approval
            </Button>
          </div>
        </div>
      </Modal>

      <DocumentPreviewModal
        document={modalPreviewDoc}
        onClose={() => setModalPreviewDoc(null)}
      />
    </div>
  );
}
