"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  FileSearch,
  FileText,
  Loader2,
  MessageSquareWarning,
  PencilLine,
  Save,
  ScanLine,
  Send,
  Sparkles,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FormField, Input, Select, Textarea } from "@/components/ui/FormField";
import StatusBadge, { VerificationStatusBadge } from "@/components/ui/StatusBadge";
import {
  buildEmptyDemoBundleForRequest,
  DEMO_SUPPLIER_ID,
  getDemoSubmissionBundle,
  saveDemoSubmissionBundle,
} from "@/lib/supplier/demo-store";
import type {
  PortalDocument,
  PortalExtractionSuggestion,
  PortalRequestSummary,
  PortalReviewComment,
  PortalSubmissionBundle,
} from "@/lib/supplier/portal-types";
import {
  archiveReplacedDocument,
  removeSupportingDocument,
  runDocumentExtraction,
  saveOrSubmitSupplierData,
  uploadSupportingDocument,
  type DraftMetricInput,
} from "@/lib/supplier/submission-actions";
import { formatDisplayDate } from "@/lib/utils";
import type { VerificationStatus } from "@/types/database";
import { DocumentDropzone } from "./DocumentDropzone";
import { DocumentPreviewModal, formatFileSize } from "./DocumentPreviewModal";

interface FormEntryState {
  metricId: string;
  metricCode: string;
  metricName: string;
  valueText: string;
  unit: string;
  allowedUnits: string[];
  notes: string;
  isRequired: boolean;
  verificationStatus: VerificationStatus;
}

interface ScanConflictItem {
  suggestion: PortalExtractionSuggestion;
  typedValue: string;
  typedUnit: string;
  choice: "keep_typed" | "use_scanned" | null;
}

const ACCEPTED_SCAN_MIME = ["application/pdf", "image/jpeg", "image/jpg", "image/png"];
const ACCEPTED_SCAN_EXT = [".pdf", ".jpg", ".jpeg", ".png"];
const MAX_SCAN_SIZE = 10 * 1024 * 1024;

function isScanFileAllowed(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    ACCEPTED_SCAN_MIME.includes(file.type) ||
    ACCEPTED_SCAN_EXT.some((ext) => lower.endsWith(ext))
  );
}

export function SupplierMetricForm({
  mode,
  initialInputMode = "manual",
  configured,
  userId,
  organizationId,
  supplierId,
  request,
  initialBundle,
}: {
  mode: "submit" | "edit";
  initialInputMode?: "manual" | "scan";
  configured: boolean;
  userId: string | null;
  organizationId: string;
  supplierId: string;
  request: PortalRequestSummary;
  initialBundle: PortalSubmissionBundle | null;
}) {
  const router = useRouter();
  const scanFileInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<"manual" | "scan">(initialInputMode);

  const [bundle, setBundle] = useState<PortalSubmissionBundle | null>(() => {
    if (initialBundle) return initialBundle;
    if (!configured) {
      return buildEmptyDemoBundleForRequest(request.requestId, supplierId || DEMO_SUPPLIER_ID);
    }
    return null;
  });

  useEffect(() => {
    if (configured) return;
    const subId =
      initialBundle?.submissionId ?? `${request.requestId}-${supplierId || DEMO_SUPPLIER_ID}`;
    const latest = getDemoSubmissionBundle(subId);
    if (latest) setBundle(latest);
  }, [configured, initialBundle?.submissionId, request.requestId, supplierId]);

  const [entries, setEntries] = useState<FormEntryState[]>(() => {
    const sourceValues = bundle?.values ?? [];
    return request.metrics.map((m) => {
      const existing = sourceValues.find((v) => v.metricId === m.id || v.metricCode === m.code);
      return {
        metricId: m.id,
        metricCode: m.code,
        metricName: m.name,
        valueText:
          existing?.value !== null && existing?.value !== undefined
            ? String(existing.value)
            : "",
        unit: existing?.unit ?? m.unit,
        allowedUnits: m.allowedUnits.length > 0 ? m.allowedUnits : [m.unit],
        notes: existing?.notes ?? "",
        isRequired: m.isRequired,
        verificationStatus: existing?.verificationStatus ?? "pending",
      };
    });
  });

  const [overallNotes, setOverallNotes] = useState(bundle?.notes ?? "");
  const [documents, setDocuments] = useState<PortalDocument[]>(bundle?.documents ?? []);
  const [extractions, setExtractions] = useState<PortalExtractionSuggestion[]>(
    bundle?.extractions ?? [],
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [docError, setDocError] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<PortalDocument | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Scan tab states
  const [scanMetricScope, setScanMetricScope] = useState<string>("all");
  const [scanDragging, setScanDragging] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanStatusError, setScanStatusError] = useState<string | null>(null);
  const [scanNothingFound, setScanNothingFound] = useState(false);
  const [latestScanSuggestions, setLatestScanSuggestions] = useState<
    PortalExtractionSuggestion[]
  >([]);
  const [scanConflicts, setScanConflicts] = useState<ScanConflictItem[]>([]);
  const [latestScannedDoc, setLatestScannedDoc] = useState<PortalDocument | null>(null);

  const comments: PortalReviewComment[] = bundle?.comments ?? [];
  const correctionComments = useMemo(
    () => comments.filter((c) => c.commentType === "correction_request"),
    [comments],
  );

  const isLocked =
    bundle?.status === "submitted" ||
    bundle?.status === "under_review" ||
    bundle?.status === "approved";

  function updateEntry(metricId: string, patch: Partial<FormEntryState>) {
    setEntries((prev) =>
      prev.map((e) => (e.metricId === metricId ? { ...e, ...patch } : e)),
    );
    setFieldErrors((prev) => {
      if (!prev[metricId]) return prev;
      const copy = { ...prev };
      delete copy[metricId];
      return copy;
    });
  }

  function buildDraftInputs(): { valid: boolean; inputs: DraftMetricInput[] } {
    const errors: Record<string, string> = {};
    const inputs: DraftMetricInput[] = [];

    for (const entry of entries) {
      const trimmed = entry.valueText.trim();
      if (trimmed === "") {
        if (entry.isRequired) {
          errors[entry.metricId] = `${entry.metricName} is required.`;
        }
        inputs.push({
          metricId: entry.metricId,
          metricCode: entry.metricCode,
          metricName: entry.metricName,
          value: null,
          unit: entry.unit,
          notes: entry.notes,
          isRequired: entry.isRequired,
          allowedUnits: entry.allowedUnits,
        });
        continue;
      }

      const num = Number(trimmed);
      if (Number.isNaN(num) || !Number.isFinite(num) || num < 0) {
        errors[entry.metricId] = "Enter a valid non-negative number.";
      }

      inputs.push({
        metricId: entry.metricId,
        metricCode: entry.metricCode,
        metricName: entry.metricName,
        value: Number.isNaN(num) ? null : num,
        unit: entry.unit,
        notes: entry.notes,
        isRequired: entry.isRequired,
        allowedUnits: entry.allowedUnits,
      });
    }

    setFieldErrors(errors);
    return { valid: Object.keys(errors).length === 0, inputs };
  }

  function buildPartialDraftInputs(): DraftMetricInput[] {
    return entries.map((entry) => {
      const trimmed = entry.valueText.trim();
      const num = trimmed === "" ? null : Number(trimmed);
      return {
        metricId: entry.metricId,
        metricCode: entry.metricCode,
        metricName: entry.metricName,
        value: num !== null && !Number.isNaN(num) && num >= 0 ? num : null,
        unit: entry.unit,
        notes: entry.notes,
        isRequired: entry.isRequired,
        allowedUnits: entry.allowedUnits,
      };
    });
  }

  async function ensureSubmissionIdForUpload(): Promise<string> {
    if (bundle?.submissionId) return bundle.submissionId;
    const partialInputs = buildPartialDraftInputs();
    const res = await saveOrSubmitSupplierData({
      configured,
      organizationId,
      supplierId,
      requestId: request.requestId,
      requestTitle: request.title,
      userId,
      existingSubmissionId: null,
      targetStatus: mode === "edit" ? "changes_requested" : "draft",
      values: partialInputs,
      notes: overallNotes,
      demoBundleSnapshot: bundle,
    });
    if (!configured) {
      const latest = getDemoSubmissionBundle(res.submissionId);
      if (latest) setBundle(latest);
    } else {
      setBundle((prev) =>
        prev
          ? { ...prev, submissionId: res.submissionId }
          : {
              submissionId: res.submissionId,
              organizationId,
              supplierId,
              supplierName: "",
              supplierCode: "",
              supplierIndustry: null,
              supplierLocation: null,
              supplierEmail: null,
              requestId: request.requestId,
              requestTitle: request.title,
              enterpriseName: request.enterpriseName,
              reportingPeriod: request.reportingPeriod,
              dueDate: request.dueDate,
              instructions: request.instructions,
              status: "draft",
              reviewerId: null,
              reviewerName: null,
              submittedAt: null,
              reviewedAt: null,
              approvedAt: null,
              notes: overallNotes || null,
              values: [],
              documents: [],
              extractions: [],
              comments: [],
              timeline: [],
            },
      );
    }
    return res.submissionId;
  }

  async function handleUploadForMetric(entry: FormEntryState, file: File) {
    const submissionId = await ensureSubmissionIdForUpload();
    const parsed = entry.valueText.trim() ? Number(entry.valueText) : null;
    const { document: newDoc } = await uploadSupportingDocument({
      configured,
      organizationId,
      supplierId,
      requestId: request.requestId,
      requestTitle: request.title,
      reportingPeriod: request.reportingPeriod,
      submissionId,
      userId,
      file,
      metric: {
        id: entry.metricId,
        code: entry.metricCode,
        name: entry.metricName,
        unit: entry.unit,
      },
      currentMetricValue: parsed !== null && !Number.isNaN(parsed) ? parsed : null,
      autoMockExtract: false,
    });

    const nextDocs = [newDoc, ...documents];
    setDocuments(nextDocs);
    setDocError(null);

    if (!configured) {
      const current = getDemoSubmissionBundle(submissionId) ?? bundle;
      if (current) {
        const updated = { ...current, documents: nextDocs };
        saveDemoSubmissionBundle(updated);
        setBundle(updated);
      }
    }

    toast.success(`Uploaded ${file.name}.`);
  }

  async function handleRemoveDocument(doc: PortalDocument) {
    await removeSupportingDocument({ configured, document: doc });
    const nextDocs = documents.filter((d) => d.id !== doc.id);
    const nextExts = extractions.filter((e) => e.documentId !== doc.id);
    setDocuments(nextDocs);
    setExtractions(nextExts);

    if (!configured && bundle) {
      const updated = { ...bundle, documents: nextDocs, extractions: nextExts };
      saveDemoSubmissionBundle(updated);
      setBundle(updated);
    }

    toast.success(`Removed ${doc.name}.`);
  }

  async function handleReplaceDocument(
    entry: FormEntryState,
    oldDoc: PortalDocument,
    file: File,
  ) {
    // Archive old documents row with is_current = false (never delete)
    await archiveReplacedDocument({ configured, oldDocument: oldDoc });
    const remainingDocs = documents.filter((d) => d.id !== oldDoc.id);
    const submissionId = await ensureSubmissionIdForUpload();
    const parsed = entry.valueText.trim() ? Number(entry.valueText) : null;

    const { document: newDoc } = await uploadSupportingDocument({
      configured,
      organizationId,
      supplierId,
      requestId: request.requestId,
      requestTitle: request.title,
      reportingPeriod: request.reportingPeriod,
      submissionId,
      userId,
      file,
      metric: {
        id: entry.metricId,
        code: entry.metricCode,
        name: entry.metricName,
        unit: entry.unit,
      },
      currentMetricValue: parsed !== null && !Number.isNaN(parsed) ? parsed : null,
      autoMockExtract: false,
    });

    const nextDocs = [newDoc, ...remainingDocs];
    setDocuments(nextDocs);

    if (!configured && bundle) {
      const updated = { ...bundle, documents: nextDocs };
      saveDemoSubmissionBundle(updated);
      setBundle(updated);
    }

    toast.success(`Replaced with ${file.name}.`);
  }

  async function handleScanDocument(file: File) {
    if (scanning || isLocked) return;

    if (!isScanFileAllowed(file)) {
      setScanStatusError("Unsupported file type. Please upload a PDF, JPG, JPEG, or PNG.");
      setScanNothingFound(false);
      return;
    }
    if (file.size > MAX_SCAN_SIZE) {
      setScanStatusError("File is larger than 10 MB. Please choose a smaller file or fill manually.");
      setScanNothingFound(false);
      return;
    }

    setScanning(true);
    setScanStatusError(null);
    setScanNothingFound(false);
    setLatestScanSuggestions([]);
    setScanConflicts([]);

    try {
      const submissionId = await ensureSubmissionIdForUpload();
      const targetMetric =
        scanMetricScope === "all"
          ? null
          : request.metrics.find((m) => m.id === scanMetricScope) ?? null;

      const { document: uploadedDoc } = await uploadSupportingDocument({
        configured,
        organizationId,
        supplierId,
        requestId: request.requestId,
        requestTitle: request.title,
        reportingPeriod: request.reportingPeriod,
        submissionId,
        userId,
        file,
        metric: targetMetric,
        currentMetricValue: null,
        autoMockExtract: false,
      });

      const nextDocs = [uploadedDoc, ...documents];
      setDocuments(nextDocs);
      setLatestScannedDoc(uploadedDoc);
      setDocError(null);

      const result = await runDocumentExtraction({
        configured,
        document: uploadedDoc,
        requestId: request.requestId,
        submissionId,
        metrics: request.metrics,
      });

      if (!result.ok) {
        setScanStatusError(
          result.errorMessage ?? "Scanning failed. Please try again or fill values manually.",
        );
        if (!configured) {
          const current = getDemoSubmissionBundle(submissionId) ?? bundle;
          if (current) {
            const updated = { ...current, documents: nextDocs };
            saveDemoSubmissionBundle(updated);
            setBundle(updated);
          }
        }
        return;
      }

      if (result.nothingFound || result.suggestions.length === 0) {
        setScanNothingFound(true);
        if (!configured) {
          const current = getDemoSubmissionBundle(submissionId) ?? bundle;
          if (current) {
            const updated = { ...current, documents: nextDocs };
            saveDemoSubmissionBundle(updated);
            setBundle(updated);
          }
        }
        return;
      }

      const nextExts = [...result.suggestions, ...extractions];
      setExtractions(nextExts);
      setLatestScanSuggestions(result.suggestions);

      // Detect overwrite conflicts against already-typed manual values (NEVER erase typed values!)
      const conflicts: ScanConflictItem[] = [];
      for (const s of result.suggestions) {
        if (s.suggestedValue === null) continue;
        const typedEntry = entries.find((e) => e.metricId === s.metricId);
        if (typedEntry && typedEntry.valueText.trim() !== "") {
          const typedNum = Number(typedEntry.valueText.trim());
          if (typedNum !== s.suggestedValue || typedEntry.unit !== s.suggestedUnit) {
            conflicts.push({
              suggestion: s,
              typedValue: typedEntry.valueText.trim(),
              typedUnit: typedEntry.unit,
              choice: null,
            });
          }
        }
      }
      setScanConflicts(conflicts);

      if (!configured) {
        const current = getDemoSubmissionBundle(submissionId) ?? bundle;
        if (current) {
          const updated = { ...current, documents: nextDocs, extractions: nextExts };
          saveDemoSubmissionBundle(updated);
          setBundle(updated);
        }
      }

      toast.success(
        `Extracted ${result.suggestions.length} metric suggestion(s). Review and confirm before submitting.`,
      );
    } catch (err) {
      setScanStatusError(
        err instanceof Error ? err.message : "Could not scan document. Fill manually instead.",
      );
    } finally {
      setScanning(false);
      if (scanFileInputRef.current) scanFileInputRef.current.value = "";
    }
  }

  function resolveConflictChoice(
    metricId: string,
    choice: "keep_typed" | "use_scanned",
  ) {
    const conflict = scanConflicts.find((c) => c.suggestion.metricId === metricId);
    if (!conflict) return;

    if (choice === "use_scanned" && conflict.suggestion.suggestedValue !== null) {
      updateEntry(metricId, {
        valueText: String(conflict.suggestion.suggestedValue),
        unit: conflict.suggestion.suggestedUnit,
      });
    }

    setScanConflicts((prev) =>
      prev.map((c) =>
        c.suggestion.metricId === metricId ? { ...c, choice } : c,
      ),
    );
  }

  async function handleSaveDraft(navigateToConfirm = false) {
    const syntaxErrors: Record<string, string> = {};
    for (const entry of entries) {
      const t = entry.valueText.trim();
      if (t !== "") {
        const num = Number(t);
        if (Number.isNaN(num) || !Number.isFinite(num) || num < 0) {
          syntaxErrors[entry.metricId] = "Enter a valid non-negative number.";
        }
      }
    }
    if (Object.keys(syntaxErrors).length > 0) {
      setFieldErrors(syntaxErrors);
      toast.error("Please fix invalid numeric inputs before saving.");
      return;
    }

    setSaving(true);
    try {
      const snapshot = bundle ? { ...bundle, documents, extractions } : null;
      const { submissionId } = await saveOrSubmitSupplierData({
        configured,
        organizationId,
        supplierId,
        requestId: request.requestId,
        requestTitle: request.title,
        userId,
        existingSubmissionId: bundle?.submissionId ?? null,
        targetStatus: mode === "edit" ? "changes_requested" : "draft",
        values: buildPartialDraftInputs(),
        notes: overallNotes,
        demoBundleSnapshot: snapshot,
      });

      if (navigateToConfirm) {
        router.push(`/supplier/submissions/${submissionId}/confirm`);
      } else {
        toast.success(mode === "edit" ? "Corrections saved." : "Draft saved.");
        router.refresh();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save draft.");
    } finally {
      setSaving(false);
    }
  }

  function handlePreSubmitCheck() {
    const pendingSuggestions = extractions.filter((e) => e.status === "pending");
    if (pendingSuggestions.length > 0) {
      toast.error(
        `You have ${pendingSuggestions.length} unconfirmed extracted suggestion(s). Please confirm or reject them first.`,
      );
      if (bundle?.submissionId) {
        router.push(`/supplier/submissions/${bundle.submissionId}/confirm`);
      }
      return;
    }

    const { valid } = buildDraftInputs();
    if (!valid) {
      setActiveTab("manual");
      toast.error("Please complete all required metric fields with valid numbers.");
      return;
    }

    if (documents.length === 0) {
      setDocError(
        "Please upload at least one supporting document (PDF, JPG, JPEG, or PNG) before submitting.",
      );
      toast.error("Supporting document required before submission.");
      return;
    }

    setDocError(null);
    setConfirmOpen(true);
  }

  async function handleConfirmSubmit() {
    const { valid, inputs } = buildDraftInputs();
    if (!valid) {
      setConfirmOpen(false);
      return;
    }

    setSubmitting(true);
    try {
      const snapshot = bundle ? { ...bundle, documents, extractions } : null;
      const { submissionId } = await saveOrSubmitSupplierData({
        configured,
        organizationId,
        supplierId,
        requestId: request.requestId,
        requestTitle: request.title,
        userId,
        existingSubmissionId: bundle?.submissionId ?? null,
        targetStatus: "submitted",
        values: inputs,
        notes: overallNotes,
        demoBundleSnapshot: snapshot,
        isResubmission: mode === "edit",
      });

      setConfirmOpen(false);
      toast.success(
        mode === "edit"
          ? "Corrections resubmitted for review!"
          : "Submission sent for enterprise review!",
      );
      router.push(`/supplier/submissions/${submissionId}`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit data.");
    } finally {
      setSubmitting(false);
    }
  }

  const pendingExtractionsCount = extractions.filter((e) => e.status === "pending").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href={
              mode === "edit" && bundle
                ? `/supplier/submissions/${bundle.submissionId}`
                : `/supplier/requests/${request.requestId}`
            }
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink"
          >
            <ArrowLeft size={14} />{" "}
            {mode === "edit" ? "Back to Submission Status" : "Back to Request Details"}
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold text-ink">
              {mode === "edit" ? "Correct & Resubmit Data" : "Environmental Data Submission"}
            </h1>
            {bundle?.status && <StatusBadge status={bundle.status} />}
          </div>
          <p className="mt-1 text-sm text-muted">
            {request.title} · {request.reportingPeriod} · Due {formatDisplayDate(request.dueDate)}
          </p>
        </div>

        {bundle?.submissionId && extractions.length > 0 && !isLocked && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={saving}
            onClick={() => void handleSaveDraft(true)}
          >
            <FileSearch size={14} /> Review Extracted Values ({extractions.length})
          </Button>
        )}
      </div>

      {/* Mode Switcher Tabs: Fill manually vs Scan from photo */}
      {!isLocked && (
        <div className="inline-flex rounded-xl border border-line bg-card p-1">
          <button
            type="button"
            onClick={() => setActiveTab("manual")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === "manual"
                ? "bg-brand text-white"
                : "text-muted hover:text-ink"
            }`}
          >
            <PencilLine size={15} /> Fill manually
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("scan")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === "scan"
                ? "bg-brand text-white"
                : "text-muted hover:text-ink"
            }`}
          >
            <ScanLine size={15} /> Scan from photo
            {pendingExtractionsCount > 0 && (
              <span className="rounded-full bg-tint-amber px-2 py-0.5 text-[11px] font-semibold text-amber">
                {pendingExtractionsCount}
              </span>
            )}
          </button>
        </div>
      )}

      {isLocked && bundle && (
        <div className="rounded-2xl border border-line bg-tint-blue/40 p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={17} className="text-blue" />
              <span>
                This submission is currently <strong>{bundle.status.replace("_", " ")}</strong> and
                cannot be edited unless corrections are requested.
              </span>
            </div>
            <Link
              href={`/supplier/submissions/${bundle.submissionId}`}
              className="rounded-lg bg-brand px-3.5 py-2 text-xs font-medium text-white hover:bg-brand-btn"
            >
              View Submission Status
            </Link>
          </div>
        </div>
      )}

      {mode === "edit" && correctionComments.length > 0 && (
        <Card title="Reviewer Correction Requests">
          <div className="space-y-2.5">
            {correctionComments.map((c) => (
              <div
                key={c.id}
                className="flex items-start gap-2.5 rounded-xl border border-amber/40 bg-tint-amber/30 p-3 text-xs"
              >
                <MessageSquareWarning size={15} className="mt-0.5 shrink-0 text-amber" />
                <div>
                  <p className="font-semibold text-ink">
                    {c.authorName} · {formatDisplayDate(c.createdAt)}
                  </p>
                  <p className="mt-0.5 whitespace-pre-wrap text-ink">{c.body}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {docError && (
        <div className="flex items-center gap-2.5 rounded-xl border border-red/30 bg-tint-red px-4 py-3 text-sm text-red">
          <AlertTriangle size={16} className="shrink-0" />
          <span>{docError}</span>
        </div>
      )}

      {/* SCAN FROM PHOTO TAB */}
      {activeTab === "scan" && !isLocked && (
        <div className="space-y-5">
          <Card title="Scan Utility Bill or Sustainability Report">
            <div className="space-y-4">
              <p className="text-sm text-muted">
                Take a photo or upload a PDF/image of your utility bill, fuel invoice, or waste
                manifest. We will extract values for your review—values you already typed will
                never be overwritten without asking.
              </p>

              <div className="max-w-sm">
                <FormField label="Document Scope (optional)" htmlFor="scan-metric-scope">
                  <Select
                    id="scan-metric-scope"
                    disabled={scanning}
                    value={scanMetricScope}
                    onChange={(e) => setScanMetricScope(e.target.value)}
                  >
                    <option value="all">Auto-detect all requested metrics</option>
                    {request.metrics.map((m) => (
                      <option key={m.id} value={m.id}>
                        Focus on: {m.name} ({m.unit})
                      </option>
                    ))}
                  </Select>
                </FormField>
              </div>

              <input
                ref={scanFileInputRef}
                type="file"
                accept="image/*,application/pdf"
                capture="environment"
                disabled={scanning}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleScanDocument(file);
                }}
                className="hidden"
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!scanning) setScanDragging(true);
                }}
                onDragLeave={() => setScanDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setScanDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void handleScanDocument(file);
                }}
                className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
                  scanDragging
                    ? "border-accent bg-mint-soft/70"
                    : "border-line bg-surface/60 hover:border-accent/60"
                }`}
              >
                {scanning ? (
                  <div className="space-y-3">
                    <span className="mx-auto grid size-12 place-items-center rounded-full bg-mint text-accent">
                      <Loader2 size={22} className="animate-spin" />
                    </span>
                    <p className="text-base font-semibold text-ink">Reading your document...</p>
                    <p className="text-xs text-muted">
                      Compressing image, uploading to private storage, and extracting requested
                      metrics.
                    </p>
                  </div>
                ) : (
                  <>
                    <span className="mb-3 grid size-12 place-items-center rounded-xl bg-mint text-accent">
                      <Camera size={22} />
                    </span>
                    <p className="text-sm font-semibold text-ink">
                      Drag & drop a bill/report here, or choose a file
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      Supports PDF, JPG, JPEG, PNG (max 10 MB; photos automatically compressed)
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                      <Button
                        type="button"
                        variant="primary"
                        disabled={scanning}
                        onClick={() => scanFileInputRef.current?.click()}
                      >
                        <Upload size={15} /> Take Photo / Browse File
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={scanning}
                        onClick={() => setActiveTab("manual")}
                      >
                        Fill manually instead
                      </Button>
                    </div>
                  </>
                )}
              </div>

              {scanStatusError && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red/30 bg-tint-red p-4 text-sm text-red">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle size={18} className="mt-0.5 shrink-0" />
                    <div>
                      <p className="font-semibold">Could not extract values</p>
                      <p className="mt-0.5 text-xs">{scanStatusError}</p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setActiveTab("manual")}
                  >
                    Fill manually
                  </Button>
                </div>
              )}

              {scanNothingFound && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber/40 bg-tint-amber/40 p-4 text-sm">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber" />
                    <div>
                      <p className="font-semibold text-ink">Nothing found, fill manually</p>
                      <p className="mt-0.5 text-xs text-muted">
                        No requested metric values were clearly detected in this file. Your document
                        is still saved as evidence, and you can enter figures manually.
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => setActiveTab("manual")}
                  >
                    Fill manually
                  </Button>
                </div>
              )}

              {latestScannedDoc && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-card px-4 py-3 text-xs">
                  <div className="flex items-center gap-2">
                    <FileText size={15} className="text-accent" />
                    <span className="font-medium text-ink">{latestScannedDoc.name}</span>
                    <span className="text-muted">
                      ({formatFileSize(latestScannedDoc.fileSize)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(latestScannedDoc)}
                    className="font-medium text-blue hover:underline"
                  >
                    Preview uploaded file
                  </button>
                </div>
              )}
            </div>
          </Card>

          {/* Overwrite conflict prompt when manually typed values already exist */}
          {scanConflicts.length > 0 && (
            <Card title="Keep Typed Values or Use Scanned Values?">
              <div className="space-y-3">
                <p className="text-xs text-muted">
                  You already typed values manually for the metrics below. Choose which value to
                  keep—nothing is overwritten automatically.
                </p>
                {scanConflicts.map((c) => (
                  <div
                    key={c.suggestion.metricId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber/40 bg-tint-amber/25 p-3.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-ink">{c.suggestion.metricName}</p>
                      <p className="mt-0.5 text-muted">
                        Typed manually:{" "}
                        <strong className="text-ink">
                          {c.typedValue} {c.typedUnit}
                        </strong>{" "}
                        · Scanned:{" "}
                        <strong className="text-accent">
                          {c.suggestion.suggestedValue} {c.suggestion.suggestedUnit}
                        </strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={c.choice === "keep_typed" ? "primary" : "outline"}
                        onClick={() =>
                          resolveConflictChoice(c.suggestion.metricId, "keep_typed")
                        }
                      >
                        <Check size={13} /> Keep typed
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={c.choice === "use_scanned" ? "primary" : "secondary"}
                        onClick={() =>
                          resolveConflictChoice(c.suggestion.metricId, "use_scanned")
                        }
                      >
                        Use scanned
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Latest Scan Results Preview + CTA to Confirm Screen */}
          {latestScanSuggestions.length > 0 && bundle?.submissionId && (
            <Card title="Scanned Suggestions Ready for Confirmation">
              <div className="space-y-3">
                {latestScanSuggestions.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3.5 text-sm"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-ink">{s.metricName}</span>
                        <span className="rounded-md bg-tint-purple px-2 py-0.5 text-[11px] font-medium text-purple">
                          Auto-extracted
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                            s.confidence >= 0.8
                              ? "bg-tint-green text-accent"
                              : s.confidence >= 0.5
                                ? "bg-tint-amber text-amber"
                                : "bg-tint-red text-red"
                          }`}
                        >
                          {Math.round(s.confidence * 100)}% confidence
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted">{s.sourceReference}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-base font-semibold tabular-nums text-ink">
                        {s.suggestedValue !== null
                          ? `${s.suggestedValue.toLocaleString()} ${s.suggestedUnit}`
                          : "—"}
                      </p>
                      {s.unitMismatch && (
                        <p className="text-[11px] font-medium text-red">Unit mismatch</p>
                      )}
                    </div>
                  </div>
                ))}

                <div className="flex flex-wrap justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setActiveTab("manual")}
                  >
                    Back to Manual Form
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    loading={saving}
                    onClick={() => void handleSaveDraft(true)}
                  >
                    <Sparkles size={15} /> Review & Confirm Extracted Values
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* MANUAL ENTRY TAB (always shown when locked) */}
      {(activeTab === "manual" || isLocked) && (
        <>
          <div className="space-y-4">
            {entries.map((entry) => {
              const metricDocs = documents.filter(
                (d) => d.metricId === entry.metricId || d.metricCode === entry.metricCode,
              );
              const metricComments = correctionComments.filter(
                (c) =>
                  c.metricCode === entry.metricCode ||
                  c.body.toLowerCase().includes(entry.metricName.toLowerCase()),
              );
              const needsAttention =
                mode === "edit" &&
                (entry.verificationStatus === "flagged" || metricComments.length > 0);

              return (
                <section
                  key={entry.metricId}
                  className={`rounded-2xl border bg-card p-5 shadow-[0_1px_2px_rgba(7,29,26,0.04)] ${
                    needsAttention ? "border-amber ring-2 ring-amber/20" : "border-line"
                  }`}
                >
                  <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-semibold text-ink">{entry.metricName}</h2>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                            entry.isRequired
                              ? "bg-tint-green text-accent"
                              : "bg-surface text-muted"
                          }`}
                        >
                          {entry.isRequired ? "Required" : "Optional"}
                        </span>
                        {mode === "edit" && (
                          <VerificationStatusBadge status={entry.verificationStatus} />
                        )}
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        Reporting period:{" "}
                        <strong className="text-ink">{request.reportingPeriod}</strong>
                      </p>
                    </div>

                    {needsAttention && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-tint-amber px-2.5 py-1 text-xs font-medium text-amber">
                        <AlertTriangle size={13} /> Needs Correction
                      </span>
                    )}
                  </div>

                  {needsAttention && metricComments.length > 0 && (
                    <div className="mb-4 rounded-xl border border-amber/40 bg-tint-amber/35 p-3 text-xs text-ink">
                      <p className="font-semibold text-amber">Reviewer comment:</p>
                      {metricComments.map((c) => (
                        <p key={c.id} className="mt-1 whitespace-pre-wrap">
                          {c.body}
                        </p>
                      ))}
                    </div>
                  )}

                  <div className="grid gap-5 lg:grid-cols-2">
                    <div className="space-y-4">
                      <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
                        <FormField
                          label="Consumption Value"
                          htmlFor={`val-${entry.metricId}`}
                          required={entry.isRequired}
                          error={fieldErrors[entry.metricId]}
                        >
                          <Input
                            id={`val-${entry.metricId}`}
                            type="number"
                            step="any"
                            min="0"
                            disabled={isLocked}
                            value={entry.valueText}
                            onChange={(e) =>
                              updateEntry(entry.metricId, { valueText: e.target.value })
                            }
                            placeholder="0.00"
                          />
                        </FormField>

                        <FormField label="Unit" htmlFor={`unit-${entry.metricId}`}>
                          {entry.allowedUnits.length > 1 ? (
                            <Select
                              id={`unit-${entry.metricId}`}
                              disabled={isLocked}
                              value={entry.unit}
                              onChange={(e) =>
                                updateEntry(entry.metricId, { unit: e.target.value })
                              }
                            >
                              {entry.allowedUnits.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </Select>
                          ) : (
                            <Input
                              id={`unit-${entry.metricId}`}
                              value={entry.unit}
                              disabled
                              readOnly
                            />
                          )}
                        </FormField>
                      </div>

                      <FormField label="Notes (optional)" htmlFor={`notes-${entry.metricId}`}>
                        <Textarea
                          id={`notes-${entry.metricId}`}
                          rows={3}
                          disabled={isLocked}
                          value={entry.notes}
                          onChange={(e) =>
                            updateEntry(entry.metricId, { notes: e.target.value })
                          }
                          placeholder="Add meter reference, calculation method, or site notes..."
                        />
                      </FormField>
                    </div>

                    <div>
                      <DocumentDropzone
                        label="Supporting Document Upload"
                        documents={metricDocs}
                        disabled={isLocked}
                        enableCameraCapture
                        onUploadFile={(file) => handleUploadForMetric(entry, file)}
                        onRemoveDocument={handleRemoveDocument}
                        onReplaceDocument={(oldDoc, file) =>
                          handleReplaceDocument(entry, oldDoc, file)
                        }
                        onPreviewDocument={setPreviewDoc}
                      />
                    </div>
                  </div>
                </section>
              );
            })}
          </div>

          <Card title="Submission Notes & Declaration">
            <FormField
              label="General Notes for Reviewer (optional)"
              htmlFor="overall-submission-notes"
            >
              <Textarea
                id="overall-submission-notes"
                rows={3}
                disabled={isLocked}
                value={overallNotes}
                onChange={(e) => setOverallNotes(e.target.value)}
                placeholder="Share any facility coverage details or context for the reviewer..."
              />
            </FormField>
          </Card>
        </>
      )}

      {/* Bottom Action Bar */}
      {!isLocked && (
        <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card/95 p-4 shadow-lg backdrop-blur">
          <p className="text-xs text-muted">
            {documents.length} supporting document{documents.length === 1 ? "" : "s"} attached ·{" "}
            {entries.filter((e) => e.isRequired && e.valueText.trim() !== "").length} of{" "}
            {entries.filter((e) => e.isRequired).length} required metrics filled
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              loading={saving}
              disabled={submitting || scanning}
              onClick={() => void handleSaveDraft(false)}
            >
              <Save size={15} /> {mode === "edit" ? "Save Changes" : "Save Draft"}
            </Button>
            {extractions.length > 0 && (
              <Button
                type="button"
                variant="secondary"
                loading={saving}
                disabled={submitting || scanning}
                onClick={() => void handleSaveDraft(true)}
              >
                <FileSearch size={15} /> Review Extracted Values
              </Button>
            )}
            <Button
              type="button"
              variant="primary"
              loading={submitting}
              disabled={saving || scanning}
              onClick={handlePreSubmitCheck}
            >
              <Send size={15} /> {mode === "edit" ? "Resubmit for Review" : "Submit for Review"}
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => void handleConfirmSubmit()}
        title={
          mode === "edit"
            ? "Resubmit Corrected Data?"
            : "Submit Environmental Data for Review?"
        }
        description={
          mode === "edit"
            ? "Your updated values and supporting documents will be sent back to the enterprise reviewer, preserving previous submission history."
            : "Once submitted, your environmental values and supporting documents will be sent to the enterprise team for verification."
        }
        confirmLabel={mode === "edit" ? "Confirm Resubmission" : "Submit for Review"}
        loading={submitting}
      />

      <DocumentPreviewModal document={previewDoc} onClose={() => setPreviewDoc(null)} />
    </div>
  );
}
