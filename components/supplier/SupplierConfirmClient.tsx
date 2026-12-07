"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  ExternalLink,
  FileText,
  Pencil,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input, Select } from "@/components/ui/FormField";
import StatusBadge from "@/components/ui/StatusBadge";
import { getDemoSubmissionBundle } from "@/lib/supplier/demo-store";
import type {
  PortalExtractionSuggestion,
  PortalSubmissionBundle,
} from "@/lib/supplier/portal-types";
import {
  saveOrSubmitSupplierData,
  updateExtractionSuggestionStatus,
} from "@/lib/supplier/submission-actions";
import { DocumentPreviewModal, formatFileSize, triggerDocumentDownload } from "./DocumentPreviewModal";

function getConfidenceDisplay(confidence: number): {
  label: string;
  cls: string;
  tier: "high" | "medium" | "low";
} {
  const pct = Math.round(confidence * 100);
  if (confidence >= 0.8) {
    return {
      label: `High (${pct}%)`,
      cls: "bg-tint-green text-accent",
      tier: "high",
    };
  }
  if (confidence >= 0.5) {
    return {
      label: `Medium (${pct}%)`,
      cls: "bg-tint-amber text-amber",
      tier: "medium",
    };
  }
  return {
    label: `Low (${pct}%)`,
    cls: "bg-tint-red text-red",
    tier: "low",
  };
}

export function SupplierConfirmClient({
  configured,
  userId,
  initialBundle,
}: {
  configured: boolean;
  userId: string | null;
  initialBundle: PortalSubmissionBundle;
}) {
  const router = useRouter();
  const [bundle, setBundle] = useState<PortalSubmissionBundle>(initialBundle);
  const [extractions, setExtractions] = useState<PortalExtractionSuggestion[]>(
    initialBundle.extractions,
  );
  const [edits, setEdits] = useState<Record<string, { value: string; unit: string }>>(() => {
    const map: Record<string, { value: string; unit: string }> = {};
    for (const ext of initialBundle.extractions) {
      map[ext.id] = {
        value: ext.suggestedValue !== null ? String(ext.suggestedValue) : "",
        unit: ext.suggestedUnit,
      };
    }
    return map;
  });
  const [editingIds, setEditingIds] = useState<Record<string, boolean>>({});
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [selectedDocId, setSelectedDocId] = useState<string | null>(
    initialBundle.documents[0]?.id ?? null,
  );
  const [modalDocId, setModalDocId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (configured) return;
    const latest = getDemoSubmissionBundle(initialBundle.submissionId);
    if (latest) {
      setBundle(latest);
      setExtractions(latest.extractions);
      const nextEdits: Record<string, { value: string; unit: string }> = {};
      for (const ext of latest.extractions) {
        nextEdits[ext.id] = {
          value: ext.suggestedValue !== null ? String(ext.suggestedValue) : "",
          unit: ext.suggestedUnit,
        };
      }
      setEdits(nextEdits);
      if (!selectedDocId && latest.documents[0]) {
        setSelectedDocId(latest.documents[0].id);
      }
    }
  }, [configured, initialBundle.submissionId, selectedDocId]);

  const selectedDoc =
    bundle.documents.find((d) => d.id === selectedDocId) ?? bundle.documents[0] ?? null;
  const modalDoc = bundle.documents.find((d) => d.id === modalDocId) ?? null;

  const returnFormHref =
    bundle.status === "changes_requested"
      ? `/supplier/submissions/${bundle.submissionId}/edit`
      : `/supplier/requests/${bundle.requestId}/submit`;

  const pendingSuggestions = useMemo(
    () => extractions.filter((e) => e.status === "pending"),
    [extractions],
  );

  const missingRequiredMetrics = useMemo(
    () =>
      bundle.values.filter(
        (v) => v.isRequired && (v.value === null || Number.isNaN(v.value)),
      ),
    [bundle.values],
  );

  const canSubmit =
    (bundle.status === "draft" || bundle.status === "changes_requested") &&
    pendingSuggestions.length === 0 &&
    missingRequiredMetrics.length === 0 &&
    bundle.documents.length > 0;

  async function handleDecision(
    ext: PortalExtractionSuggestion,
    decision: "confirmed" | "rejected",
    overrideValue?: number,
  ) {
    const edit = edits[ext.id] ?? {
      value: ext.suggestedValue !== null ? String(ext.suggestedValue) : "",
      unit: ext.suggestedUnit,
    };
    const numericVal =
      overrideValue !== undefined
        ? overrideValue
        : edit.value.trim() === ""
          ? NaN
          : Number(edit.value);

    if (decision === "confirmed" && (Number.isNaN(numericVal) || numericVal < 0)) {
      toast.error("Please enter a valid non-negative number before confirming.");
      return;
    }

    setSavingId(ext.id);
    try {
      await updateExtractionSuggestionStatus({
        configured,
        submissionId: bundle.submissionId,
        extraction: ext,
        decision,
        editedValue: decision === "confirmed" ? numericVal : null,
        editedUnit: edit.unit,
      });

      setExtractions((prev) =>
        prev.map((item) =>
          item.id === ext.id
            ? {
                ...item,
                status: decision,
              }
            : item,
        ),
      );

      if (decision === "confirmed") {
        setEdits((prev) => ({
          ...prev,
          [ext.id]: { value: String(numericVal), unit: edit.unit },
        }));
        setEditingIds((prev) => ({ ...prev, [ext.id]: false }));
        setBundle((prev) => ({
          ...prev,
          values: prev.values.map((v) =>
            v.metricId === ext.metricId
              ? {
                  ...v,
                  value: numericVal,
                  unit: edit.unit,
                  extractedValue: v.extractedValue ?? ext.suggestedValue,
                  extractedUnit: v.extractedUnit ?? ext.extractedUnit ?? ext.suggestedUnit,
                  entryMethod: "extracted",
                  confidence: ext.confidence,
                  confirmedBySupplier: true,
                  verificationStatus: "unverified",
                }
              : v,
          ),
        }));
        toast.success(`${ext.metricName} confirmed (unverified until enterprise review).`);
      } else {
        setEdits((prev) => ({
          ...prev,
          [ext.id]: { ...edit, value: "" },
        }));
        setBundle((prev) => ({
          ...prev,
          values: prev.values.map((v) =>
            v.metricId === ext.metricId
              ? {
                  ...v,
                  value: null,
                  entryMethod: "manual",
                  confirmedBySupplier: false,
                  verificationStatus: "unverified",
                }
              : v,
          ),
        }));
        toast.info(`Rejected ${ext.metricName} suggestion and cleared field for manual entry.`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update suggestion.");
    } finally {
      setSavingId(null);
    }
  }

  async function handleSubmitFromConfirm() {
    if (!canSubmit) {
      setConfirmOpen(false);
      return;
    }

    setSubmitting(true);
    try {
      await saveOrSubmitSupplierData({
        configured,
        organizationId: bundle.organizationId,
        supplierId: bundle.supplierId,
        requestId: bundle.requestId,
        requestTitle: bundle.requestTitle,
        userId,
        existingSubmissionId: bundle.submissionId,
        targetStatus: "submitted",
        values: bundle.values.map((v) => ({
          metricId: v.metricId,
          metricCode: v.metricCode,
          metricName: v.metricName,
          value: v.value,
          unit: v.unit,
          notes: v.notes ?? "",
          isRequired: v.isRequired,
          allowedUnits: v.allowedUnits,
        })),
        notes: bundle.notes ?? "",
        demoBundleSnapshot: bundle,
        isResubmission: bundle.status === "changes_requested",
      });

      setConfirmOpen(false);
      toast.success("Submission sent for enterprise review!");
      router.push(`/supplier/submissions/${bundle.submissionId}`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Submission failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href={returnFormHref}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink"
          >
            <ArrowLeft size={14} /> Return to Submission Form
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold text-ink">
              Confirm Extracted Data
            </h1>
            <StatusBadge status={bundle.status} />
          </div>
          <p className="mt-1 text-sm text-muted">
            {bundle.requestTitle} · {bundle.reportingPeriod}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={returnFormHref}
            className="rounded-lg border border-line bg-card px-3.5 py-2 text-sm font-medium text-ink hover:bg-surface"
          >
            Fill manually
          </Link>
          {(bundle.status === "draft" || bundle.status === "changes_requested") && (
            <Button
              type="button"
              variant="primary"
              disabled={!canSubmit}
              onClick={() => setConfirmOpen(true)}
            >
              <Send size={15} /> Submit for Review
            </Button>
          )}
        </div>
      </div>

      {/* Mandatory Unverified Notice */}
      <div className="flex items-start gap-3 rounded-2xl border border-amber/40 bg-tint-amber/40 p-4 text-sm">
        <AlertCircle size={18} className="mt-0.5 shrink-0 text-amber" />
        <div>
          <p className="font-semibold text-ink">
            Auto-extracted values require your confirmation and are saved as Unverified
          </p>
          <p className="mt-0.5 text-xs text-muted">
            Confirm, edit, or reject each suggestion below. Submitting is enabled only after all
            suggestions are resolved and all required metrics have a value.
          </p>
        </div>
      </div>

      {/* Submission Readiness Checklist */}
      {(pendingSuggestions.length > 0 || missingRequiredMetrics.length > 0) && (
        <div className="rounded-xl border border-line bg-card px-4 py-3 text-xs text-muted">
          {pendingSuggestions.length > 0 && (
            <p>
              • <strong className="text-ink">{pendingSuggestions.length}</strong> suggestion(s)
              still pending Confirm or Reject.
            </p>
          )}
          {missingRequiredMetrics.length > 0 && (
            <p className="mt-0.5">
              • Required metrics still missing a value:{" "}
              <strong className="text-ink">
                {missingRequiredMetrics.map((m) => m.metricName).join(", ")}
              </strong>{" "}
              (use{" "}
              <Link href={returnFormHref} className="font-medium text-accent underline">
                Fill manually
              </Link>{" "}
              for metrics not on this document).
            </p>
          )}
        </div>
      )}

      {extractions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-card p-10 text-center">
          <span className="mx-auto mb-3 grid size-11 place-items-center rounded-xl bg-tint-amber text-amber">
            <Sparkles size={20} />
          </span>
          <h2 className="text-base font-semibold text-ink">Nothing found, fill manually</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            No metric suggestions were found in your uploaded documents. Any values you already
            typed remain safely saved.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Link
              href={returnFormHref}
              className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-btn"
            >
              Fill manually
            </Link>
            <Link
              href={`/supplier/requests/${bundle.requestId}/submit?mode=scan`}
              className="inline-flex items-center gap-2 rounded-lg border border-line bg-card px-4 py-2 text-sm font-medium text-ink hover:bg-surface"
            >
              Scan another document
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          {/* Left: Suggestions */}
          <div className="min-w-0 space-y-4">
            {extractions.map((ext) => {
              const metricDef = bundle.values.find((v) => v.metricId === ext.metricId);
              const allowedUnits = metricDef?.allowedUnits ?? [ext.suggestedUnit];
              const edit = edits[ext.id] ?? {
                value: ext.suggestedValue !== null ? String(ext.suggestedValue) : "",
                unit: ext.suggestedUnit,
              };
              const conf = getConfidenceDisplay(ext.confidence);
              const isHighlightedWarning = conf.tier === "low" || Boolean(ext.unitMismatch);
              const isEditing = Boolean(editingIds[ext.id]);
              const typedConflict =
                metricDef &&
                metricDef.value !== null &&
                ext.status === "pending" &&
                ext.suggestedValue !== null &&
                metricDef.value !== ext.suggestedValue;

              return (
                <section
                  key={ext.id}
                  className={`rounded-2xl border bg-card p-5 shadow-[0_1px_2px_rgba(7,29,26,0.04)] ${
                    ext.status === "confirmed"
                      ? "border-accent/40 bg-mint-soft/20"
                      : ext.status === "rejected"
                        ? "border-line opacity-70"
                        : isHighlightedWarning
                          ? "border-red/60 bg-tint-red/20"
                          : "border-line"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-semibold text-ink">{ext.metricName}</h2>
                        <span className="rounded-md bg-tint-purple px-2 py-0.5 text-[11px] font-medium text-purple">
                          Auto-extracted
                        </span>
                        <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${conf.cls}`}>
                          {conf.label}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted">{ext.sourceReference}</p>
                    </div>

                    <span
                      className={`rounded-md px-2 py-1 text-xs font-medium ${
                        ext.status === "confirmed"
                          ? "bg-tint-green text-accent"
                          : ext.status === "rejected"
                            ? "bg-tint-red text-red"
                            : "bg-tint-amber text-amber"
                      }`}
                    >
                      {ext.status === "confirmed"
                        ? "Confirmed (Unverified)"
                        : ext.status === "rejected"
                          ? "Rejected"
                          : "Awaiting Confirmation"}
                    </span>
                  </div>

                  {/* Warning banners for low confidence, unit mismatch, or extra warnings */}
                  {(isHighlightedWarning || (ext.warnings && ext.warnings.length > 0)) && (
                    <div className="mt-3 space-y-1 rounded-xl border border-amber/40 bg-tint-amber/40 p-3 text-xs text-ink">
                      {ext.unitMismatchMessage && (
                        <p className="flex items-start gap-1.5 font-medium text-red">
                          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                          <span>{ext.unitMismatchMessage}</span>
                        </p>
                      )}
                      {conf.tier === "low" && (
                        <p className="flex items-start gap-1.5 font-medium text-red">
                          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                          <span>Low extraction confidence — please check the document carefully.</span>
                        </p>
                      )}
                      {(ext.warnings ?? [])
                        .filter((w) => w !== ext.unitMismatchMessage)
                        .map((w, idx) => (
                          <p key={idx} className="text-muted">
                            • {w}
                          </p>
                        ))}
                    </div>
                  )}

                  {/* Typed manual value protection */}
                  {typedConflict && metricDef && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-xs">
                      <span>
                        Existing typed value:{" "}
                        <strong className="text-ink">
                          {metricDef.value} {metricDef.unit}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleDecision(ext, "confirmed", metricDef.value ?? undefined)
                        }
                        className="font-semibold text-accent hover:underline"
                      >
                        Keep typed value instead
                      </button>
                    </div>
                  )}

                  {/* Alternatives picker */}
                  {ext.alternatives && ext.alternatives.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-muted">Other candidates on document:</span>
                      {ext.alternatives.map((alt) => (
                        <button
                          key={alt}
                          type="button"
                          onClick={() => {
                            setEdits((prev) => ({
                              ...prev,
                              [ext.id]: { ...edit, value: String(alt) },
                            }));
                            setEditingIds((prev) => ({ ...prev, [ext.id]: true }));
                          }}
                          className="rounded-md border border-line bg-surface px-2 py-1 font-medium text-ink hover:border-accent hover:bg-mint-soft"
                        >
                          Use {alt.toLocaleString()}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_140px]">
                    <div>
                      <label
                        htmlFor={`ext-val-${ext.id}`}
                        className="mb-1 block text-xs font-medium text-muted"
                      >
                        Extracted / Confirmed Value
                      </label>
                      <Input
                        ref={(el) => {
                          inputRefs.current[ext.id] = el;
                        }}
                        id={`ext-val-${ext.id}`}
                        type="number"
                        step="any"
                        min="0"
                        readOnly={!isEditing && ext.status === "confirmed"}
                        value={edit.value}
                        onChange={(e) => {
                          setEditingIds((prev) => ({ ...prev, [ext.id]: true }));
                          setEdits((prev) => ({
                            ...prev,
                            [ext.id]: { ...edit, value: e.target.value },
                          }));
                        }}
                        placeholder="Enter value"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`ext-unit-${ext.id}`}
                        className="mb-1 block text-xs font-medium text-muted"
                      >
                        Unit (Allowed)
                      </label>
                      {allowedUnits.length > 1 ? (
                        <Select
                          id={`ext-unit-${ext.id}`}
                          value={edit.unit}
                          onChange={(e) =>
                            setEdits((prev) => ({
                              ...prev,
                              [ext.id]: { ...edit, unit: e.target.value },
                            }))
                          }
                        >
                          {allowedUnits.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <Input id={`ext-unit-${ext.id}`} value={edit.unit} readOnly disabled />
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                    <button
                      type="button"
                      onClick={() => setSelectedDocId(ext.documentId)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-blue hover:underline"
                    >
                      <FileText size={13} /> {ext.documentName}
                    </button>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        loading={savingId === ext.id}
                        onClick={() => void handleDecision(ext, "rejected")}
                      >
                        <X size={14} /> Reject
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setEditingIds((prev) => ({ ...prev, [ext.id]: true }));
                          setTimeout(() => inputRefs.current[ext.id]?.focus(), 20);
                        }}
                      >
                        <Pencil size={13} /> Edit
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        loading={savingId === ext.id}
                        onClick={() => void handleDecision(ext, "confirmed")}
                      >
                        <Check size={14} /> Confirm
                      </Button>
                    </div>
                  </div>
                </section>
              );
            })}
          </div>

          {/* Right: Signed-URL Document Preview */}
          <div className="min-w-0 space-y-4">
            <Card title="Uploaded Document Preview">
              {bundle.documents.length === 0 ? (
                <p className="text-sm text-muted">No documents attached.</p>
              ) : (
                <div className="space-y-3">
                  {bundle.documents.length > 1 && (
                    <Select
                      aria-label="Select document to preview"
                      value={selectedDoc?.id ?? ""}
                      onChange={(e) => setSelectedDocId(e.target.value)}
                    >
                      {bundle.documents.map((doc) => (
                        <option key={doc.id} value={doc.id}>
                          {doc.name} ({formatFileSize(doc.fileSize)})
                        </option>
                      ))}
                    </Select>
                  )}

                  {selectedDoc && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-ink">{selectedDoc.name}</span>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setModalDocId(selectedDoc.id)}
                            className="inline-flex items-center gap-1 font-medium text-blue hover:underline"
                          >
                            <ExternalLink size={12} /> Fullscreen
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerDocumentDownload(selectedDoc)}
                            className="font-medium text-muted hover:text-ink"
                          >
                            Download
                          </button>
                        </div>
                      </div>

                      {selectedDoc.previewUrl &&
                      (selectedDoc.mimeType?.startsWith("image/") ||
                        /\.(png|jpe?g)$/i.test(selectedDoc.name)) ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={selectedDoc.previewUrl}
                          alt={selectedDoc.name}
                          className="max-h-[460px] w-full rounded-xl border border-line bg-surface object-contain"
                        />
                      ) : selectedDoc.previewUrl &&
                        (selectedDoc.mimeType === "application/pdf" ||
                          selectedDoc.name.toLowerCase().endsWith(".pdf")) ? (
                        <iframe
                          src={selectedDoc.previewUrl}
                          title={selectedDoc.name}
                          className="h-[460px] w-full rounded-xl border border-line bg-surface"
                        />
                      ) : (
                        <div className="rounded-xl border border-dashed border-line bg-surface p-8 text-center text-xs text-muted">
                          Preview unavailable in offline mode. Click Download or Fullscreen for
                          details.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => void handleSubmitFromConfirm()}
        title="Submit Confirmed Values for Review?"
        description="Your submission status will change to Submitted and the enterprise team will verify your data and supporting documents."
        confirmLabel="Submit for Review"
        loading={submitting}
      />

      <DocumentPreviewModal document={modalDoc} onClose={() => setModalDocId(null)} />
    </div>
  );
}
