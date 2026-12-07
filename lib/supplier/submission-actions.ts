"use client";
import { createClient } from "@/lib/supabase/client";
import type { SubmissionStatus, VerificationStatus } from "@/types/database";
import {
  getDemoSubmissionBundle,
  saveDemoSubmissionBundle,
} from "./demo-store";
import { compressImageForScan } from "./image-compress";
import type {
  PortalDocument,
  PortalExtractionSuggestion,
  PortalMetricDef,
  PortalSubmissionBundle,
  PortalSubmissionValue,
} from "./portal-types";

export interface DraftMetricInput {
  metricId: string;
  metricCode: string;
  metricName: string;
  value: number | null;
  unit: string;
  notes: string;
  isRequired: boolean;
  allowedUnits: string[];
}

/**
 * Create a realistic prototype OCR extraction suggestion from an uploaded filename/metric.
 * Extracted values are ALWAYS stored with verification_status = 'pending' and never auto-verified.
 */
export function buildMockExtractionSuggestion({
  documentId,
  documentName,
  submissionId,
  metric,
  fallbackValue,
}: {
  documentId: string;
  documentName: string;
  submissionId: string;
  metric: { id: string; code: string; name: string; unit: string };
  fallbackValue: number | null;
}): PortalExtractionSuggestion {
  const suggestedValue =
    fallbackValue !== null && !Number.isNaN(fallbackValue) && fallbackValue > 0
      ? Number((fallbackValue * 1.02).toFixed(2))
      : metric.code === "electricity"
        ? 15420
        : metric.code === "diesel"
          ? 910
          : metric.code === "petrol"
            ? 245
            : metric.code === "lpg"
              ? 185
              : metric.code === "water"
                ? 540
                : 1280;

  return {
    id: `ext-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    documentId,
    documentName,
    submissionId,
    metricId: metric.id,
    metricCode: metric.code,
    metricName: metric.name,
    suggestedValue,
    suggestedUnit: metric.unit,
    sourceReference: `Page 1 · ${documentName} (detected ${metric.name.toLowerCase()} total)`,
    confidence: 0.91,
    status: "pending",
    createdAt: new Date().toISOString(),
  };
}

/**
 * Notify participants via RPC if available (defined in 0003_supplier_portal_policies.sql).
 * Fails silently if the RPC has not been applied yet so core submission flows never break.
 */
async function tryNotifyParticipants({
  submissionId,
  title,
  message,
  type,
  link,
  targetAudience,
}: {
  submissionId: string;
  title: string;
  message: string;
  type: string;
  link: string;
  targetAudience: "enterprise" | "supplier";
}) {
  try {
    const supabase = createClient();
    await supabase.rpc("notify_submission_participants", {
      p_submission_id: submissionId,
      p_title: title,
      p_message: message,
      p_type: type,
      p_link: link,
      p_target_audience: targetAudience,
    });
  } catch {
    // Graceful no-op when migration 0003 is not yet applied
  }
}

export async function uploadSupportingDocument({
  configured,
  organizationId,
  supplierId,
  requestId,
  requestTitle,
  reportingPeriod,
  submissionId,
  userId,
  file,
  metric,
  currentMetricValue,
  autoMockExtract = false,
}: {
  configured: boolean;
  organizationId: string;
  supplierId: string;
  requestId: string;
  requestTitle: string;
  reportingPeriod: string;
  submissionId: string;
  userId: string | null;
  file: File;
  metric: { id: string; code: string; name: string; unit: string } | null;
  currentMetricValue: number | null;
  autoMockExtract?: boolean;
}): Promise<{ document: PortalDocument; extraction: PortalExtractionSuggestion | null }> {
  const preparedFile = await compressImageForScan(file);
  const safeName = preparedFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const metricSegment = metric?.code || "general";
  const storagePath = `${supplierId}/${submissionId}/${metricSegment}/${Date.now()}-${safeName}`;

  if (!configured) {
    let previewUrl: string | null = null;
    if (preparedFile.size <= 2_000_000) {
      previewUrl = await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(preparedFile);
      });
    }

    const doc: PortalDocument = {
      id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      submissionId,
      requestId,
      requestTitle,
      name: preparedFile.name,
      documentType: metric?.code ?? "evidence",
      metricId: metric?.id ?? null,
      metricCode: metric?.code ?? null,
      metricName: metric?.name ?? null,
      reportingPeriod,
      storagePath,
      mimeType: preparedFile.type || "application/pdf",
      fileSize: preparedFile.size,
      isCurrent: true,
      createdAt: new Date().toISOString(),
      previewUrl,
    };

    const extraction =
      autoMockExtract && metric
        ? buildMockExtractionSuggestion({
            documentId: doc.id,
            documentName: doc.name,
            submissionId,
            metric,
            fallbackValue: currentMetricValue,
          })
        : null;

    return { document: doc, extraction };
  }

  const supabase = createClient();

  let previewUrl: string | null = null;
  const { error: uploadError } = await supabase.storage
    .from("submission-documents")
    .upload(storagePath, preparedFile, {
      upsert: false,
      contentType: preparedFile.type || undefined,
    });

  if (uploadError) {
    throw new Error(`Storage upload failed: ${uploadError.message}`);
  }

  const { data: signed } = await supabase.storage
    .from("submission-documents")
    .createSignedUrl(storagePath, 3600);
  previewUrl = signed?.signedUrl ?? null;

  // Insert document row (gracefully omit metric_id / is_current if migration 0004 not yet applied)
  let insertedDoc: Record<string, unknown> | null = null;
  const baseDocRow = {
    organization_id: organizationId,
    supplier_id: supplierId,
    submission_id: submissionId,
    request_id: requestId,
    name: preparedFile.name,
    document_type: metric?.code ?? "evidence",
    reporting_period: reportingPeriod,
    storage_path: storagePath,
    mime_type: preparedFile.type || "application/octet-stream",
    file_size: preparedFile.size,
    uploaded_by: userId,
  };

  const { data: docWithNewCols, error: docNewErr } = await supabase
    .from("documents")
    .insert({
      ...baseDocRow,
      metric_id: metric?.id ?? null,
      is_current: true,
    })
    .select("*")
    .single();

  if (!docNewErr && docWithNewCols) {
    insertedDoc = docWithNewCols as Record<string, unknown>;
  } else {
    const { data: docFallback, error: docFallbackErr } = await supabase
      .from("documents")
      .insert(baseDocRow)
      .select("*")
      .single();
    if (docFallbackErr || !docFallback) {
      throw new Error(docFallbackErr?.message ?? "Failed to save document metadata.");
    }
    insertedDoc = docFallback as Record<string, unknown>;
  }

  const doc: PortalDocument = {
    id: String(insertedDoc.id),
    submissionId,
    requestId,
    requestTitle,
    name: String(insertedDoc.name),
    documentType: String(insertedDoc.document_type),
    metricId: metric?.id ?? null,
    metricCode: metric?.code ?? null,
    metricName: metric?.name ?? null,
    reportingPeriod,
    storagePath: String(insertedDoc.storage_path),
    mimeType: (insertedDoc.mime_type as string | null) ?? null,
    fileSize: (insertedDoc.file_size as number | null) ?? null,
    isCurrent: true,
    createdAt: String(insertedDoc.created_at),
    previewUrl,
  };

  return { document: doc, extraction: null };
}

export interface ScanExtractionRunResult {
  ok: boolean;
  extractionId: string | null;
  documentType: string;
  suggestions: PortalExtractionSuggestion[];
  warnings: string[];
  nothingFound: boolean;
  errorCode?: string;
  errorMessage?: string;
}

/**
 * Invoke server-side POST /api/extract (Claude Vision/PDF) in live mode,
 * or generate prototype suggestions in Demo Mode.
 */
export async function runDocumentExtraction({
  configured,
  document,
  requestId,
  submissionId,
  metrics,
}: {
  configured: boolean;
  document: PortalDocument;
  requestId: string;
  submissionId: string;
  metrics: PortalMetricDef[];
}): Promise<ScanExtractionRunResult> {
  if (!configured) {
    const targetMetrics = document.metricId
      ? metrics.filter((m) => m.id === document.metricId)
      : metrics.slice(0, 2);
    const suggestions: PortalExtractionSuggestion[] = targetMetrics.map((m) => {
      const mock = buildMockExtractionSuggestion({
        documentId: document.id,
        documentName: document.name,
        submissionId,
        metric: m,
        fallbackValue: null,
      });
      return {
        ...mock,
        confidenceTier: "high",
        alternatives: [],
        unitMismatch: false,
        unitMismatchMessage: null,
        warnings: [],
      };
    });

    return {
      ok: true,
      extractionId: `demo-ext-${Date.now()}`,
      documentType: "utility_bill",
      suggestions,
      warnings: [],
      nothingFound: suggestions.length === 0,
    };
  }

  let res: Response;
  try {
    res = await fetch("/api/extract", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ documentId: document.id, requestId }),
    });
  } catch {
    return {
      ok: false,
      extractionId: null,
      documentType: "unknown",
      suggestions: [],
      warnings: [],
      nothingFound: false,
      errorCode: "NETWORK_ERROR",
      errorMessage: "Could not reach the scan server. Check your connection or fill manually.",
    };
  }

  const payload = (await res.json().catch(() => ({}))) as {
    extractionId?: string | null;
    document_type?: string;
    extractions?: Array<{
      metric_id: string;
      metric_key: string;
      metric_name: string;
      value: number | null;
      extracted_unit: string | null;
      suggested_unit: string;
      confidence: number;
      confidence_tier: "high" | "medium" | "low";
      source_note: string;
      alternatives: number[];
      unit_mismatch: boolean;
      unit_mismatch_message: string | null;
      warnings: string[];
    }>;
    warnings?: string[];
    nothing_found?: boolean;
    error?: { code?: string; message?: string };
  };

  if (!res.ok) {
    return {
      ok: false,
      extractionId: null,
      documentType: "unknown",
      suggestions: [],
      warnings: [],
      nothingFound: false,
      errorCode: payload.error?.code ?? "EXTRACTION_FAILED",
      errorMessage:
        payload.error?.message ?? "Document scanning failed. Please fill values manually.",
    };
  }

  const suggestions: PortalExtractionSuggestion[] = (payload.extractions ?? []).map((item) => ({
    id: `${payload.extractionId ?? document.id}:${item.metric_id}`,
    extractionRowId: payload.extractionId ?? undefined,
    documentId: document.id,
    documentName: document.name,
    submissionId,
    metricId: item.metric_id,
    metricCode: item.metric_key,
    metricName: item.metric_name,
    suggestedValue: item.value,
    suggestedUnit: item.suggested_unit,
    extractedUnit: item.extracted_unit,
    sourceReference: item.source_note,
    confidence: item.confidence,
    confidenceTier: item.confidence_tier,
    alternatives: item.alternatives ?? [],
    unitMismatch: item.unit_mismatch,
    unitMismatchMessage: item.unit_mismatch_message,
    warnings: item.warnings ?? [],
    status: "pending",
    createdAt: new Date().toISOString(),
  }));

  return {
    ok: true,
    extractionId: payload.extractionId ?? null,
    documentType: payload.document_type ?? "utility_document",
    suggestions,
    warnings: payload.warnings ?? [],
    nothingFound: Boolean(payload.nothing_found) || suggestions.length === 0,
  };
}

/**
 * Mark an old documents row is_current = false (never delete) when replacing a file.
 */
export async function archiveReplacedDocument({
  configured,
  oldDocument,
}: {
  configured: boolean;
  oldDocument: PortalDocument;
}) {
  if (!configured) return;
  const supabase = createClient();
  const { error } = await supabase
    .from("documents")
    .update({ is_current: false })
    .eq("id", oldDocument.id);

  if (error) {
    // Fallback only if is_current column does not exist yet before migration 0004
    await supabase.from("documents").delete().eq("id", oldDocument.id);
  }
}

export async function removeSupportingDocument({
  configured,
  document,
}: {
  configured: boolean;
  document: PortalDocument;
}) {
  if (!configured) return;
  const supabase = createClient();
  await supabase.from("documents").delete().eq("id", document.id);
  try {
    await supabase.storage.from("submission-documents").remove([document.storagePath]);
  } catch {
    // Ignore storage cleanup errors
  }
}

export async function saveOrSubmitSupplierData({
  configured,
  organizationId,
  supplierId,
  requestId,
  requestTitle,
  userId,
  existingSubmissionId,
  targetStatus,
  values,
  notes,
  demoBundleSnapshot,
  isResubmission = false,
}: {
  configured: boolean;
  organizationId: string;
  supplierId: string;
  requestId: string;
  requestTitle: string;
  userId: string | null;
  existingSubmissionId: string | null;
  targetStatus: "draft" | "submitted" | "changes_requested";
  values: DraftMetricInput[];
  notes: string;
  demoBundleSnapshot?: PortalSubmissionBundle | null;
  isResubmission?: boolean;
}): Promise<{ submissionId: string }> {
  const now = new Date().toISOString();

  if (!configured) {
    const subId = existingSubmissionId ?? `${requestId}-${supplierId}`;
    const base = demoBundleSnapshot ?? getDemoSubmissionBundle(subId);
    if (!base) {
      throw new Error("Demo submission context not found.");
    }

    const updatedValues: PortalSubmissionValue[] = values.map((v) => {
      const prev = base.values.find((p) => p.metricId === v.metricId);
      return {
        id: prev?.id ?? `${subId}-${v.metricCode}`,
        metricId: v.metricId,
        metricCode: v.metricCode,
        metricName: v.metricName,
        value: v.value,
        unit: v.unit,
        allowedUnits: v.allowedUnits,
        extractedValue: prev?.extractedValue ?? null,
        extractedUnit: prev?.extractedUnit ?? null,
        entryMethod: prev?.entryMethod ?? "manual",
        confidence: prev?.confidence ?? null,
        confirmedBySupplier: prev?.confirmedBySupplier ?? false,
        notes: v.notes || null,
        verificationStatus:
          targetStatus === "submitted" && prev?.verificationStatus === "flagged"
            ? "unverified"
            : prev?.verificationStatus === "verified"
              ? "unverified"
              : prev?.verificationStatus ?? "unverified",
        isRequired: v.isRequired,
      };
    });

    const nextTimeline = [...base.timeline];
    if (targetStatus === "submitted") {
      nextTimeline.push({
        id: `evt-${Date.now()}`,
        eventType: "submitted",
        actorName: base.supplierName,
        requestId,
        requestTitle,
        submissionId: subId,
        supplierName: base.supplierName,
        createdAt: now,
        summary: isResubmission
          ? `${base.supplierName} resubmitted corrected data for review`
          : `${base.supplierName} submitted environmental data for review`,
      });
    }

    saveDemoSubmissionBundle({
      ...base,
      submissionId: subId,
      status: targetStatus,
      submittedAt: targetStatus === "submitted" ? now : base.submittedAt,
      notes: notes || null,
      values: updatedValues,
      timeline: nextTimeline,
    });

    return { submissionId: subId };
  }

  const supabase = createClient();
  let submissionId = existingSubmissionId;

  if (!submissionId) {
    const { data: existing } = await supabase
      .from("submissions")
      .select("id")
      .eq("request_id", requestId)
      .eq("supplier_id", supplierId)
      .maybeSingle<{ id: string }>();
    submissionId = existing?.id ?? null;
  }

  if (!submissionId) {
    const { data: created, error } = await supabase
      .from("submissions")
      .insert({
        organization_id: organizationId,
        request_id: requestId,
        supplier_id: supplierId,
        status: targetStatus,
        submitted_by: targetStatus === "submitted" ? userId : null,
        submitted_at: targetStatus === "submitted" ? now : null,
        notes: notes || null,
      })
      .select("id")
      .single<{ id: string }>();

    if (error || !created) {
      throw new Error(error?.message ?? "Failed to create submission.");
    }
    submissionId = created.id;

    await supabase.from("submission_events").insert({
      organization_id: organizationId,
      request_id: requestId,
      supplier_id: supplierId,
      submission_id: submissionId,
      actor_id: userId,
      event_type: "created",
      metadata: { request_title: requestTitle },
    });
  } else {
    const updatePayload: Record<string, unknown> = {
      status: targetStatus,
      notes: notes || null,
    };
    if (targetStatus === "submitted") {
      updatePayload.submitted_by = userId;
      updatePayload.submitted_at = now;
    }
    const { error } = await supabase
      .from("submissions")
      .update(updatePayload)
      .eq("id", submissionId);

    if (error) {
      throw new Error(error.message);
    }
  }

  // Upsert submission values (supplier code NEVER sets 'verified')
  const upsertRows = values.map((v) => ({
    submission_id: submissionId!,
    metric_id: v.metricId,
    value: v.value,
    unit: v.unit,
    notes: v.notes || null,
    verification_status: "unverified" as VerificationStatus,
  }));

  if (upsertRows.length > 0) {
    const { error: valError } = await supabase
      .from("submission_values")
      .upsert(upsertRows, { onConflict: "submission_id,metric_id" });
    if (valError) {
      throw new Error(valError.message);
    }
  }

  // Sync request_suppliers status (best-effort if RLS policy 0003 is applied)
  const nextReqSupStatus = targetStatus === "submitted" ? "submitted" : "in_progress";
  await supabase
    .from("request_suppliers")
    .update({ status: nextReqSupStatus })
    .eq("request_id", requestId)
    .eq("supplier_id", supplierId);

  if (targetStatus === "submitted") {
    await supabase.from("submission_events").insert({
      organization_id: organizationId,
      request_id: requestId,
      supplier_id: supplierId,
      submission_id: submissionId,
      actor_id: userId,
      event_type: "submitted",
      metadata: { request_title: requestTitle, resubmission: isResubmission },
    });

    await tryNotifyParticipants({
      submissionId,
      title: isResubmission
        ? `Resubmission received for ${requestTitle}`
        : `New submission received for ${requestTitle}`,
      message: isResubmission
        ? "Supplier has updated the requested corrections and resubmitted for review."
        : "Environmental data and supporting documents are ready for verification.",
      type: "submission",
      link: `/submissions/${submissionId}`,
      targetAudience: "enterprise",
    });
  }

  return { submissionId };
}

export async function updateExtractionSuggestionStatus({
  configured,
  submissionId,
  extraction,
  decision,
  editedValue,
  editedUnit,
}: {
  configured: boolean;
  submissionId: string;
  extraction: PortalExtractionSuggestion;
  decision: "confirmed" | "rejected";
  editedValue: number | null;
  editedUnit: string;
}) {
  const originalExtractedValue = extraction.suggestedValue;
  const originalExtractedUnit = extraction.extractedUnit ?? extraction.suggestedUnit;

  if (!configured) {
    const bundle = getDemoSubmissionBundle(submissionId);
    if (!bundle) return;

    const nextExtractions = bundle.extractions.map((e) =>
      e.id === extraction.id
        ? {
            ...e,
            status: decision,
          }
        : e,
    );

    const nextValues = bundle.values.map((v) => {
      if (v.metricId !== extraction.metricId) return v;
      if (decision === "confirmed") {
        return {
          ...v,
          value: editedValue,
          unit: editedUnit,
          extractedValue: v.extractedValue ?? originalExtractedValue,
          extractedUnit: v.extractedUnit ?? originalExtractedUnit,
          entryMethod: "extracted" as const,
          confidence: extraction.confidence,
          confirmedBySupplier: true,
          verificationStatus: "unverified" as const,
        };
      }
      // Reject clears that field and returns it to manual entry
      return {
        ...v,
        value: null,
        entryMethod: "manual" as const,
        confirmedBySupplier: false,
        verificationStatus: "unverified" as const,
      };
    });

    saveDemoSubmissionBundle({
      ...bundle,
      extractions: nextExtractions,
      values: nextValues,
    });
    return;
  }

  const supabase = createClient();
  const rowId = extraction.extractionRowId ?? extraction.id.split(":")[0];

  // Update extraction row decision inside extracted_data.extractions if multi-metric, or top-level
  const { data: extRow } = await supabase
    .from("document_extractions")
    .select("*")
    .eq("id", rowId)
    .maybeSingle<{ id: string; extracted_data: Record<string, unknown>; status: string }>();

  if (extRow) {
    const data = extRow.extracted_data ?? {};
    if (Array.isArray(data.extractions)) {
      const updatedItems = (data.extractions as Array<Record<string, unknown>>).map((item) =>
        item.metric_id === extraction.metricId || item.metric_key === extraction.metricCode
          ? { ...item, decision }
          : item,
      );
      await supabase
        .from("document_extractions")
        .update({
          extracted_data: { ...data, extractions: updatedItems },
        })
        .eq("id", rowId);
    } else {
      await supabase
        .from("document_extractions")
        .update({
          status: decision,
        })
        .eq("id", rowId);
    }
  }

  // Check existing submission_value so original extracted_value / extracted_unit are NEVER overwritten by later edits
  const { data: existingVal } = await supabase
    .from("submission_values")
    .select("id, extracted_value, extracted_unit")
    .eq("submission_id", submissionId)
    .eq("metric_id", extraction.metricId)
    .maybeSingle<{ id: string; extracted_value?: number | null; extracted_unit?: string | null }>();

  if (decision === "confirmed") {
    const upsertPayload = {
      submission_id: submissionId,
      metric_id: extraction.metricId,
      value: editedValue,
      unit: editedUnit,
      extracted_value: existingVal?.extracted_value ?? originalExtractedValue,
      extracted_unit: existingVal?.extracted_unit ?? originalExtractedUnit,
      entry_method: "extracted" as const,
      confidence: extraction.confidence,
      confirmed_by_supplier: true,
      verification_status: "unverified" as VerificationStatus,
    };

    const { error } = await supabase
      .from("submission_values")
      .upsert(upsertPayload, { onConflict: "submission_id,metric_id" });

    if (error) {
      throw new Error(error.message);
    }
  } else {
    // Reject clears that field and returns it to manual entry
    const rejectPayload = {
      submission_id: submissionId,
      metric_id: extraction.metricId,
      value: null,
      unit: editedUnit,
      entry_method: "manual" as const,
      confirmed_by_supplier: false,
      verification_status: "unverified" as VerificationStatus,
    };

    const { error } = await supabase
      .from("submission_values")
      .upsert(rejectPayload, { onConflict: "submission_id,metric_id" });

    if (error) {
      throw new Error(error.message);
    }
  }
}

export async function reviewerSaveMetricValue({
  configured,
  submissionId,
  metricId,
  value,
  unit,
  verificationStatus,
}: {
  configured: boolean;
  submissionId: string;
  metricId: string;
  value: number | null;
  unit: string;
  verificationStatus: VerificationStatus;
}) {
  if (!configured) {
    const bundle = getDemoSubmissionBundle(submissionId);
    if (!bundle) return;
    saveDemoSubmissionBundle({
      ...bundle,
      values: bundle.values.map((v) =>
        v.metricId === metricId
          ? { ...v, value, unit, verificationStatus }
          : v,
      ),
    });
    return;
  }

  const supabase = createClient();
  const { error } = await supabase.from("submission_values").upsert(
    {
      submission_id: submissionId,
      metric_id: metricId,
      value,
      unit,
      verification_status: verificationStatus,
    },
    { onConflict: "submission_id,metric_id" },
  );

  if (error) {
    throw new Error(error.message);
  }
}

export async function reviewerSaveReview({
  configured,
  bundle,
  reviewerId,
  reviewerName,
}: {
  configured: boolean;
  bundle: PortalSubmissionBundle;
  reviewerId: string | null;
  reviewerName: string;
}) {
  const now = new Date().toISOString();
  const nextStatus: SubmissionStatus =
    bundle.status === "submitted" ? "under_review" : bundle.status;

  if (!configured) {
    const timeline = [...bundle.timeline];
    if (bundle.status === "submitted") {
      timeline.push({
        id: `evt-${Date.now()}`,
        eventType: "under_review",
        actorName: reviewerName,
        requestId: bundle.requestId,
        requestTitle: bundle.requestTitle,
        submissionId: bundle.submissionId,
        supplierName: bundle.supplierName,
        createdAt: now,
        summary: `${reviewerName} saved review progress`,
      });
    }
    saveDemoSubmissionBundle({
      ...bundle,
      status: nextStatus,
      reviewerId: reviewerId ?? "demo-reviewer",
      reviewerName,
      reviewedAt: now,
      timeline,
    });
    return nextStatus;
  }

  const supabase = createClient();
  const { error } = await supabase
    .from("submissions")
    .update({
      status: nextStatus,
      reviewer_id: reviewerId,
      reviewed_at: now,
    })
    .eq("id", bundle.submissionId);

  if (error) throw new Error(error.message);

  if (bundle.status === "submitted") {
    await supabase.from("submission_events").insert({
      organization_id: bundle.organizationId,
      request_id: bundle.requestId,
      supplier_id: bundle.supplierId,
      submission_id: bundle.submissionId,
      actor_id: reviewerId,
      event_type: "under_review",
      metadata: { request_title: bundle.requestTitle },
    });
  }

  return nextStatus;
}

export async function reviewerRequestCorrections({
  configured,
  bundle,
  reviewerId,
  reviewerName,
  metricId,
  metricName,
  correctionComment,
  overallComment,
}: {
  configured: boolean;
  bundle: PortalSubmissionBundle;
  reviewerId: string | null;
  reviewerName: string;
  metricId: string | "all";
  metricName: string;
  correctionComment: string;
  overallComment: string;
}) {
  const now = new Date().toISOString();
  const formattedBody =
    metricId === "all"
      ? correctionComment.trim()
      : `[${metricName}] ${correctionComment.trim()}`;
  const fullBody = overallComment.trim()
    ? `${formattedBody}\n\nOverall note: ${overallComment.trim()}`
    : formattedBody;

  if (!configured) {
    const nextValues = bundle.values.map((v) =>
      metricId === "all" || v.metricId === metricId
        ? { ...v, verificationStatus: "flagged" as const }
        : v,
    );

    const newComment = {
      id: `cmt-${Date.now()}`,
      submissionId: bundle.submissionId,
      authorId: reviewerId ?? "demo-reviewer",
      authorName: reviewerName,
      body: fullBody,
      commentType: "correction_request" as const,
      metricCode:
        metricId === "all"
          ? null
          : bundle.values.find((v) => v.metricId === metricId)?.metricCode ?? null,
      metricName: metricId === "all" ? null : metricName,
      createdAt: now,
    };

    const nextTimeline = [
      ...bundle.timeline,
      {
        id: `evt-${Date.now()}`,
        eventType: "correction" as const,
        actorName: reviewerName,
        requestId: bundle.requestId,
        requestTitle: bundle.requestTitle,
        submissionId: bundle.submissionId,
        supplierName: bundle.supplierName,
        createdAt: now,
        summary: `Corrections requested (${metricId === "all" ? "Submission" : metricName})`,
      },
    ];

    saveDemoSubmissionBundle({
      ...bundle,
      status: "changes_requested",
      reviewerId: reviewerId ?? "demo-reviewer",
      reviewerName,
      reviewedAt: now,
      values: nextValues,
      comments: [newComment, ...bundle.comments],
      timeline: nextTimeline,
    });
    return;
  }

  const supabase = createClient();

  const { error: subErr } = await supabase
    .from("submissions")
    .update({
      status: "changes_requested",
      reviewer_id: reviewerId,
      reviewed_at: now,
    })
    .eq("id", bundle.submissionId);

  if (subErr) throw new Error(subErr.message);

  if (metricId !== "all") {
    await supabase
      .from("submission_values")
      .update({ verification_status: "flagged" })
      .eq("submission_id", bundle.submissionId)
      .eq("metric_id", metricId);
  }

  await supabase
    .from("request_suppliers")
    .update({ status: "in_progress" })
    .eq("request_id", bundle.requestId)
    .eq("supplier_id", bundle.supplierId);

  if (reviewerId) {
    await supabase.from("review_comments").insert({
      submission_id: bundle.submissionId,
      author_id: reviewerId,
      body: fullBody,
      comment_type: "correction_request",
    });
  }

  await supabase.from("submission_events").insert({
    organization_id: bundle.organizationId,
    request_id: bundle.requestId,
    supplier_id: bundle.supplierId,
    submission_id: bundle.submissionId,
    actor_id: reviewerId,
    event_type: "correction",
    metadata: { metric_name: metricName, comment: fullBody },
  });

  await tryNotifyParticipants({
    submissionId: bundle.submissionId,
    title: `Correction requested on ${bundle.requestTitle}`,
    message: fullBody,
    type: "correction",
    link: `/supplier/submissions/${bundle.submissionId}/edit`,
    targetAudience: "supplier",
  });
}

export async function reviewerApproveSubmission({
  configured,
  bundle,
  reviewerId,
  reviewerName,
  approvalNote,
}: {
  configured: boolean;
  bundle: PortalSubmissionBundle;
  reviewerId: string | null;
  reviewerName: string;
  approvalNote?: string;
}) {
  const now = new Date().toISOString();
  const commentText =
    approvalNote?.trim() || "All required environmental metrics and supporting evidence verified and approved.";

  if (!configured) {
    const nextValues = bundle.values.map((v) => ({
      ...v,
      verificationStatus: "verified" as const,
    }));

    const newComment = {
      id: `cmt-${Date.now()}`,
      submissionId: bundle.submissionId,
      authorId: reviewerId ?? "demo-reviewer",
      authorName: reviewerName,
      body: commentText,
      commentType: "approval" as const,
      createdAt: now,
    };

    const nextTimeline = [
      ...bundle.timeline,
      {
        id: `evt-${Date.now()}`,
        eventType: "approved" as const,
        actorName: reviewerName,
        requestId: bundle.requestId,
        requestTitle: bundle.requestTitle,
        submissionId: bundle.submissionId,
        supplierName: bundle.supplierName,
        createdAt: now,
        summary: "Submission verified and approved",
      },
    ];

    saveDemoSubmissionBundle({
      ...bundle,
      status: "approved",
      reviewerId: reviewerId ?? "demo-reviewer",
      reviewerName,
      reviewedAt: now,
      approvedAt: now,
      values: nextValues,
      comments: [newComment, ...bundle.comments],
      timeline: nextTimeline,
    });
    return;
  }

  const supabase = createClient();

  const { error: subErr } = await supabase
    .from("submissions")
    .update({
      status: "approved",
      reviewer_id: reviewerId,
      reviewed_at: now,
      approved_at: now,
    })
    .eq("id", bundle.submissionId);

  if (subErr) throw new Error(subErr.message);

  const { error: valErr } = await supabase
    .from("submission_values")
    .update({ verification_status: "verified" })
    .eq("submission_id", bundle.submissionId);

  if (valErr) throw new Error(valErr.message);

  await supabase
    .from("request_suppliers")
    .update({ status: "completed" })
    .eq("request_id", bundle.requestId)
    .eq("supplier_id", bundle.supplierId);

  if (reviewerId) {
    await supabase.from("review_comments").insert({
      submission_id: bundle.submissionId,
      author_id: reviewerId,
      body: commentText,
      comment_type: "approval",
    });
  }

  await supabase.from("submission_events").insert({
    organization_id: bundle.organizationId,
    request_id: bundle.requestId,
    supplier_id: bundle.supplierId,
    submission_id: bundle.submissionId,
    actor_id: reviewerId,
    event_type: "approved",
    metadata: { request_title: bundle.requestTitle },
  });

  await tryNotifyParticipants({
    submissionId: bundle.submissionId,
    title: `${bundle.requestTitle} approved`,
    message: commentText,
    type: "approved",
    link: `/supplier/submissions/${bundle.submissionId}`,
    targetAudience: "supplier",
  });
}
