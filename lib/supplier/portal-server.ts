import { createClient, type ServerAuthContext } from "@/lib/supabase/server";
import type {
  DataRequestRow,
  DocumentExtractionRow,
  DocumentRow,
  MetricRow,
  NotificationRow,
  ProfileRow,
  RequestMetricRow,
  RequestSupplierRow,
  ReviewCommentRow,
  SubmissionEventRow,
  SubmissionRow,
  SubmissionValueRow,
  SupplierRow,
} from "@/types/database";
import {
  DEMO_SUPPLIER_ID,
  getAllDemoSubmissionsForSupplier,
  getDemoMetricsForRequest,
  getDemoSubmissionBundle,
  getDemoSupplierNotifications,
  getDemoSupplierRequests,
} from "./demo-store";
import type {
  PortalDocument,
  PortalExtractionSuggestion,
  PortalMetricDef,
  PortalNotification,
  PortalRequestSummary,
  PortalReviewComment,
  PortalSubmissionBundle,
  PortalSubmissionValue,
  PortalTimelineEvent,
} from "./portal-types";

export interface SupplierDashboardPayload {
  configured: boolean;
  supplierId: string;
  supplierName: string;
  enterpriseName: string;
  today: string;
  requests: PortalRequestSummary[];
  recentActivity: PortalTimelineEvent[];
  notifications: PortalNotification[];
}

function formatEventSummary(
  eventType: SubmissionEventRow["event_type"],
  requestTitle: string,
  actorName: string,
): string {
  switch (eventType) {
    case "created":
      return `Draft started for ${requestTitle}`;
    case "submitted":
      return `${actorName} submitted ${requestTitle} for review`;
    case "under_review":
      return `Reviewer opened ${requestTitle}`;
    case "correction":
      return `Corrections requested on ${requestTitle}`;
    case "approved":
      return `${requestTitle} verified and approved`;
    case "reminded":
      return `Reminder sent for ${requestTitle}`;
  }
}

function parseMetricTag(body: string, metrics: { code: string; name: string }[]): { code: string | null; name: string | null } {
  const match = body.match(/^\[([^\]]+)\]/);
  if (!match) return { code: null, name: null };
  const label = match[1].trim().toLowerCase();
  const found = metrics.find(
    (m) => m.name.toLowerCase() === label || m.code.toLowerCase() === label,
  );
  return found ? { code: found.code, name: found.name } : { code: null, name: match[1].trim() };
}

export async function getSupplierDashboardData(
  ctx: ServerAuthContext,
): Promise<SupplierDashboardPayload> {
  const today = new Date().toISOString().slice(0, 10);

  if (!ctx.configured || !ctx.profile?.supplier_id) {
    const requests = getDemoSupplierRequests(DEMO_SUPPLIER_ID);
    const submissions = getAllDemoSubmissionsForSupplier(DEMO_SUPPLIER_ID);
    const recentActivity = submissions
      .flatMap((s) => s.timeline)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 8);

    return {
      configured: false,
      supplierId: DEMO_SUPPLIER_ID,
      supplierName: "Kaveri Textiles",
      enterpriseName: "Northwind Manufacturing",
      today: "2026-12-03",
      requests,
      recentActivity,
      notifications: getDemoSupplierNotifications(),
    };
  }

  const supabase = await createClient();
  const supplierId = ctx.profile.supplier_id;
  if (!supabase) {
    return {
      configured: true,
      supplierId,
      supplierName: "Supplier",
      enterpriseName: ctx.organization?.name ?? "Enterprise",
      today,
      requests: [],
      recentActivity: [],
      notifications: [],
    };
  }

  const [supRes, rsRes, subRes, metricRes, eventRes, notifRes] = await Promise.all([
    supabase.from("suppliers").select("*").eq("id", supplierId).maybeSingle<SupplierRow>(),
    supabase.from("request_suppliers").select("*").eq("supplier_id", supplierId),
    supabase.from("submissions").select("*").eq("supplier_id", supplierId),
    supabase.from("metrics").select("*").eq("is_active", true).order("sort_order"),
    supabase
      .from("submission_events")
      .select("*")
      .eq("supplier_id", supplierId)
      .order("created_at", { ascending: false })
      .limit(10),
    ctx.userId
      ? supabase
          .from("notifications")
          .select("*")
          .eq("user_id", ctx.userId)
          .order("created_at", { ascending: false })
          .limit(8)
      : Promise.resolve({ data: [] }),
  ]);

  const requestSuppliers = (rsRes.data ?? []) as RequestSupplierRow[];
  const submissions = (subRes.data ?? []) as SubmissionRow[];
  const allMetrics = (metricRes.data ?? []) as MetricRow[];
  const metricById = new Map(allMetrics.map((m) => [m.id, m]));

  const requestIds = Array.from(
    new Set([
      ...requestSuppliers.map((rs) => rs.request_id),
      ...submissions.map((s) => s.request_id),
    ]),
  );

  const [reqRes, rmRes] = await Promise.all([
    requestIds.length > 0
      ? supabase.from("data_requests").select("*").in("id", requestIds)
      : Promise.resolve({ data: [] }),
    requestIds.length > 0
      ? supabase.from("request_metrics").select("*").in("request_id", requestIds).order("sort_order")
      : Promise.resolve({ data: [] }),
  ]);

  const reqMap = new Map(((reqRes.data ?? []) as DataRequestRow[]).map((r) => [r.id, r]));
  const subByReq = new Map(submissions.map((s) => [s.request_id, s]));
  const rmByReq = new Map<string, RequestMetricRow[]>();
  for (const rm of (rmRes.data ?? []) as RequestMetricRow[]) {
    const list = rmByReq.get(rm.request_id) ?? [];
    list.push(rm);
    rmByReq.set(rm.request_id, list);
  }

  const enterpriseName = ctx.organization?.name ?? "Enterprise Organization";

  const requests: PortalRequestSummary[] = requestSuppliers
    .map((rs): PortalRequestSummary | null => {
      const req = reqMap.get(rs.request_id);
      if (!req || req.status === "draft" || req.status === "archived") return null;
      const sub = subByReq.get(req.id);
      const reqMetrics = (rmByReq.get(req.id) ?? [])
        .map((rm): PortalMetricDef | null => {
          const m = metricById.get(rm.metric_id);
          if (!m) return null;
          return {
            id: m.id,
            code: m.code,
            name: m.name,
            category: m.category,
            unit: m.unit,
            allowedUnits: m.allowed_units.length > 0 ? m.allowed_units : [m.unit],
            description: m.description,
            isRequired: rm.is_required,
            sortOrder: rm.sort_order,
          };
        })
        .filter((m): m is PortalMetricDef => m !== null);

      return {
        requestId: req.id,
        assignmentId: rs.id,
        title: req.title,
        description: req.description,
        enterpriseName,
        reportingPeriod: req.reporting_period,
        startDate: req.start_date,
        dueDate: req.due_date,
        instructions: req.instructions,
        requestStatus: req.status,
        supplierRequestStatus: rs.status,
        submissionId: sub?.id ?? null,
        submissionStatus: sub?.status ?? null,
        updatedAt: sub?.updated_at ?? rs.updated_at,
        metrics: reqMetrics,
      };
    })
    .filter((r): r is PortalRequestSummary => r !== null)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const events = (eventRes.data ?? []) as SubmissionEventRow[];
  const recentActivity: PortalTimelineEvent[] = events.map((ev) => {
    const req = ev.request_id ? reqMap.get(ev.request_id) : undefined;
    const reqTitle = req?.title ?? "Data Request";
    return {
      id: ev.id,
      eventType: ev.event_type,
      actorName: supRes.data?.name ?? "Team",
      requestId: ev.request_id,
      requestTitle: reqTitle,
      submissionId: ev.submission_id,
      createdAt: ev.created_at,
      summary: formatEventSummary(ev.event_type, reqTitle, supRes.data?.name ?? "Supplier"),
    };
  });

  const notifications: PortalNotification[] = ((notifRes.data ?? []) as NotificationRow[]).map((n) => ({
    id: n.id,
    title: n.title,
    message: n.message,
    type: n.type,
    link: n.link,
    isRead: n.is_read,
    createdAt: n.created_at,
  }));

  return {
    configured: true,
    supplierId,
    supplierName: supRes.data?.name ?? "Supplier Account",
    enterpriseName,
    today,
    requests,
    recentActivity,
    notifications,
  };
}

export async function getSupplierRequestDetail(
  ctx: ServerAuthContext,
  requestId: string,
): Promise<{
  configured: boolean;
  supplierId: string;
  supplierName: string;
  organizationId: string;
  request: PortalRequestSummary | null;
  comments: PortalReviewComment[];
}> {
  if (!ctx.configured || !ctx.profile?.supplier_id) {
    const req = getDemoSupplierRequests(DEMO_SUPPLIER_ID).find((r) => r.requestId === requestId) ?? null;
    const sub = req?.submissionId ? getDemoSubmissionBundle(req.submissionId) : null;
    return {
      configured: false,
      supplierId: DEMO_SUPPLIER_ID,
      supplierName: "Kaveri Textiles",
      organizationId: "demo-org",
      request: req,
      comments: sub?.comments ?? [],
    };
  }

  const dashboard = await getSupplierDashboardData(ctx);
  const request = dashboard.requests.find((r) => r.requestId === requestId) ?? null;

  let comments: PortalReviewComment[] = [];
  if (request?.submissionId) {
    const supabase = await createClient();
    if (supabase) {
      const { data: commentRows } = await supabase
        .from("review_comments")
        .select("*")
        .eq("submission_id", request.submissionId)
        .order("created_at", { ascending: false });
      comments = ((commentRows ?? []) as ReviewCommentRow[]).map((c) => {
        const tag = parseMetricTag(c.body, request.metrics);
        return {
          id: c.id,
          submissionId: c.submission_id,
          authorId: c.author_id,
          authorName: "Enterprise Reviewer",
          body: c.body,
          commentType: c.comment_type,
          metricCode: tag.code,
          metricName: tag.name,
          createdAt: c.created_at,
        };
      });
    }
  }

  return {
    configured: true,
    supplierId: dashboard.supplierId,
    supplierName: dashboard.supplierName,
    organizationId: ctx.profile.organization_id ?? "",
    request,
    comments,
  };
}

async function buildBundleFromSupabase(
  submissionId: string,
  scope: "supplier" | "enterprise",
): Promise<PortalSubmissionBundle | null> {
  const supabase = await createClient();
  if (!supabase) return null;

  const { data: submission } = await supabase
    .from("submissions")
    .select("*")
    .eq("id", submissionId)
    .maybeSingle<SubmissionRow>();

  if (!submission) return null;

  const [supRes, reqRes, orgRes, rmRes, metricRes, valRes, docRes, commentRes, eventRes] =
    await Promise.all([
      supabase.from("suppliers").select("*").eq("id", submission.supplier_id).maybeSingle<SupplierRow>(),
      supabase.from("data_requests").select("*").eq("id", submission.request_id).maybeSingle<DataRequestRow>(),
      supabase
        .from("organizations")
        .select("id, name")
        .eq("id", submission.organization_id)
        .maybeSingle<{ id: string; name: string }>(),
      supabase
        .from("request_metrics")
        .select("*")
        .eq("request_id", submission.request_id)
        .order("sort_order"),
      supabase.from("metrics").select("*").eq("is_active", true).order("sort_order"),
      supabase.from("submission_values").select("*").eq("submission_id", submission.id),
      supabase
        .from("documents")
        .select("*")
        .eq("submission_id", submission.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("review_comments")
        .select("*")
        .eq("submission_id", submission.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("submission_events")
        .select("*")
        .eq("submission_id", submission.id)
        .order("created_at", { ascending: true }),
    ]);

  const supplier = supRes.data;
  const request = reqRes.data;
  if (!supplier || !request) return null;

  const allMetrics = (metricRes.data ?? []) as MetricRow[];
  const metricById = new Map(allMetrics.map((m) => [m.id, m]));
  const metricByCode = new Map(allMetrics.map((m) => [m.code, m]));

  const reqMetrics = (rmRes.data ?? []) as RequestMetricRow[];
  const reqMetricMap = new Map(reqMetrics.map((rm) => [rm.metric_id, rm]));

  const existingValues = (valRes.data ?? []) as SubmissionValueRow[];
  const valByMetricId = new Map(existingValues.map((v) => [v.metric_id, v]));

  // Ensure every request metric appears in order, plus any extra values saved on submission
  const orderedMetricIds = [
    ...reqMetrics.map((rm) => rm.metric_id),
    ...existingValues
      .map((v) => v.metric_id)
      .filter((mid) => !reqMetricMap.has(mid)),
  ];

  const values: PortalSubmissionValue[] = orderedMetricIds
    .map((metricId): PortalSubmissionValue | null => {
      const m = metricById.get(metricId);
      if (!m) return null;
      const existing = valByMetricId.get(metricId);
      const rm = reqMetricMap.get(metricId);
      return {
        id: existing?.id ?? `${submission.id}-${metricId}`,
        metricId: m.id,
        metricCode: m.code,
        metricName: m.name,
        value: existing?.value !== null && existing?.value !== undefined ? Number(existing.value) : null,
        unit: existing?.unit ?? m.unit,
        allowedUnits: m.allowed_units.length > 0 ? m.allowed_units : [m.unit],
        extractedValue:
          existing?.extracted_value !== null && existing?.extracted_value !== undefined
            ? Number(existing.extracted_value)
            : null,
        extractedUnit: existing?.extracted_unit ?? null,
        entryMethod: existing?.entry_method ?? "manual",
        confidence:
          existing?.confidence !== null && existing?.confidence !== undefined
            ? Number(existing.confidence)
            : null,
        confirmedBySupplier: existing?.confirmed_by_supplier ?? false,
        notes: existing?.notes ?? null,
        verificationStatus: existing?.verification_status ?? "pending",
        isRequired: rm?.is_required ?? true,
      };
    })
    .filter((v): v is PortalSubmissionValue => v !== null);

  const rawDocs = ((docRes.data ?? []) as DocumentRow[]).filter(
    (d) => d.is_current !== false,
  );

  // Generate signed URLs for preview where Supabase Storage bucket exists
  const signedUrls = new Map<string, string>();
  await Promise.all(
    rawDocs.map(async (doc) => {
      try {
        const { data } = await supabase.storage
          .from("submission-documents")
          .createSignedUrl(doc.storage_path, 3600);
        if (data?.signedUrl) {
          signedUrls.set(doc.id, data.signedUrl);
        }
      } catch {
        // Ignore if bucket not provisioned yet
      }
    }),
  );

  const documents: PortalDocument[] = rawDocs.map((d) => {
    const linkedMetric =
      (d.metric_id ? metricById.get(d.metric_id) : undefined) ??
      metricByCode.get(d.document_type);
    return {
      id: d.id,
      submissionId: d.submission_id,
      requestId: d.request_id,
      requestTitle: request.title,
      name: d.name,
      documentType: d.document_type,
      metricId: linkedMetric?.id ?? d.metric_id ?? null,
      metricCode: linkedMetric?.code ?? null,
      metricName: linkedMetric?.name ?? null,
      reportingPeriod: d.reporting_period ?? request.reporting_period,
      storagePath: d.storage_path,
      mimeType: d.mime_type,
      fileSize: d.file_size,
      createdAt: d.created_at,
      previewUrl: signedUrls.get(d.id) ?? null,
    };
  });

  const docIds = rawDocs.map((d) => d.id);
  let extractions: PortalExtractionSuggestion[] = [];
  if (docIds.length > 0) {
    const { data: extRows } = await supabase
      .from("document_extractions")
      .select("*")
      .in("document_id", docIds)
      .order("created_at", { ascending: false });

    const docMap = new Map(documents.map((d) => [d.id, d]));
    const mapped: PortalExtractionSuggestion[] = [];

    for (const ext of (extRows ?? []) as DocumentExtractionRow[]) {
      const data = ext.extracted_data ?? {};
      const doc = docMap.get(ext.document_id);

      // Multi-metric AI extraction payload from /api/extract
      if (Array.isArray(data.extractions)) {
        const items = data.extractions as Array<Record<string, unknown>>;
        for (const item of items) {
          const metricId =
            typeof item.metric_id === "string"
              ? item.metric_id
              : typeof item.metric_key === "string"
                ? metricByCode.get(item.metric_key)?.id ?? ""
                : "";
          const m = metricById.get(metricId);
          if (!m) continue;

          const itemStatus =
            item.decision === "confirmed" || item.decision === "rejected"
              ? item.decision
              : ext.status === "confirmed" || ext.status === "rejected"
                ? ext.status
                : "pending";
          const conf =
            typeof item.confidence === "number"
              ? item.confidence
              : ext.confidence !== null
                ? Number(ext.confidence)
                : 0.5;
          const valRaw = item.value;
          const numericVal =
            typeof valRaw === "number" && Number.isFinite(valRaw)
              ? valRaw
              : typeof valRaw === "string" && valRaw !== "" && !Number.isNaN(Number(valRaw))
                ? Number(valRaw)
                : null;

          mapped.push({
            id: `${ext.id}:${m.id}`,
            extractionRowId: ext.id,
            documentId: ext.document_id,
            documentName: doc?.name ?? "Uploaded Document",
            submissionId: ext.submission_id,
            metricId: m.id,
            metricCode: m.code,
            metricName: m.name,
            suggestedValue: numericVal,
            suggestedUnit:
              typeof item.suggested_unit === "string" ? item.suggested_unit : m.unit,
            extractedUnit:
              typeof item.extracted_unit === "string" ? item.extracted_unit : null,
            sourceReference:
              typeof item.source_note === "string" && item.source_note
                ? item.source_note
                : "Extracted from uploaded document",
            confidence: conf,
            confidenceTier:
              conf >= 0.8 ? "high" : conf >= 0.5 ? "medium" : "low",
            alternatives: Array.isArray(item.alternatives)
              ? item.alternatives.filter((a): a is number => typeof a === "number")
              : [],
            unitMismatch: Boolean(item.unit_mismatch),
            unitMismatchMessage:
              typeof item.unit_mismatch_message === "string"
                ? item.unit_mismatch_message
                : null,
            warnings: Array.isArray(item.warnings)
              ? item.warnings.filter((w): w is string => typeof w === "string")
              : [],
            status: itemStatus,
            createdAt: ext.created_at,
          });
        }
        continue;
      }

      // Legacy single-metric extraction row fallback
      const metricId =
        typeof data.metric_id === "string"
          ? data.metric_id
          : doc?.metricId ?? values[0]?.metricId ?? "";
      const m = metricById.get(metricId);
      if (!m) continue;
      const conf = ext.confidence !== null ? Number(ext.confidence) : 0.9;
      mapped.push({
        id: ext.id,
        extractionRowId: ext.id,
        documentId: ext.document_id,
        documentName: doc?.name ?? "Uploaded Document",
        submissionId: ext.submission_id,
        metricId: m.id,
        metricCode: m.code,
        metricName: m.name,
        suggestedValue: Number(data.suggested_value ?? 0),
        suggestedUnit:
          typeof data.suggested_unit === "string" ? data.suggested_unit : m.unit,
        extractedUnit:
          typeof data.suggested_unit === "string" ? data.suggested_unit : null,
        sourceReference:
          typeof data.source_reference === "string"
            ? data.source_reference
            : "Page 1 · Extracted summary",
        confidence: conf,
        confidenceTier: conf >= 0.8 ? "high" : conf >= 0.5 ? "medium" : "low",
        alternatives: [],
        unitMismatch: false,
        unitMismatchMessage: null,
        warnings: [],
        status:
          ext.status === "confirmed" || ext.status === "rejected"
            ? ext.status
            : "pending",
        createdAt: ext.created_at,
      });
    }

    extractions = mapped;
  }

  const rawComments = (commentRes.data ?? []) as ReviewCommentRow[];
  const authorIds = Array.from(
    new Set([
      ...rawComments.map((c) => c.author_id),
      ...(submission.reviewer_id ? [submission.reviewer_id] : []),
    ]),
  );

  const profileNameMap = new Map<string, string>();
  if (scope === "enterprise" && authorIds.length > 0) {
    const { data: profRows } = await supabase
      .from("profiles")
      .select("id, full_name, email")
      .in("id", authorIds);
    for (const p of (profRows ?? []) as Pick<ProfileRow, "id" | "full_name" | "email">[]) {
      profileNameMap.set(p.id, p.full_name || p.email);
    }
  }

  const comments: PortalReviewComment[] = rawComments.map((c) => {
    const tag = parseMetricTag(c.body, allMetrics);
    return {
      id: c.id,
      submissionId: c.submission_id,
      authorId: c.author_id,
      authorName: profileNameMap.get(c.author_id) ?? "Enterprise Reviewer",
      body: c.body,
      commentType: c.comment_type,
      metricCode: tag.code,
      metricName: tag.name,
      createdAt: c.created_at,
    };
  });

  const timeline: PortalTimelineEvent[] = ((eventRes.data ?? []) as SubmissionEventRow[]).map((ev) => ({
    id: ev.id,
    eventType: ev.event_type,
    actorName:
      ev.actor_id && profileNameMap.get(ev.actor_id)
        ? profileNameMap.get(ev.actor_id)!
        : ev.event_type === "submitted" || ev.event_type === "created"
          ? supplier.name
          : "Enterprise Reviewer",
    requestId: ev.request_id,
    requestTitle: request.title,
    submissionId: ev.submission_id,
    supplierName: supplier.name,
    createdAt: ev.created_at,
    summary: formatEventSummary(ev.event_type, request.title, supplier.name),
  }));

  return {
    submissionId: submission.id,
    organizationId: submission.organization_id,
    supplierId: supplier.id,
    supplierName: supplier.name,
    supplierCode: supplier.code,
    supplierIndustry: supplier.industry,
    supplierLocation: [supplier.city, supplier.country].filter(Boolean).join(", ") || null,
    supplierEmail: supplier.contact_email,
    requestId: request.id,
    requestTitle: request.title,
    enterpriseName: orgRes.data?.name ?? "Enterprise Organization",
    reportingPeriod: request.reporting_period,
    dueDate: request.due_date,
    instructions: request.instructions,
    status: submission.status,
    reviewerId: submission.reviewer_id,
    reviewerName: submission.reviewer_id
      ? profileNameMap.get(submission.reviewer_id) ?? "Enterprise Reviewer"
      : null,
    submittedAt: submission.submitted_at,
    reviewedAt: submission.reviewed_at,
    approvedAt: submission.approved_at,
    notes: submission.notes,
    values,
    documents,
    extractions,
    comments,
    timeline,
  };
}

export async function getSupplierSubmissionBundle(
  ctx: ServerAuthContext,
  submissionId: string,
): Promise<{
  configured: boolean;
  userId: string | null;
  bundle: PortalSubmissionBundle | null;
}> {
  if (!ctx.configured || !ctx.profile?.supplier_id) {
    return {
      configured: false,
      userId: null,
      bundle: getDemoSubmissionBundle(submissionId),
    };
  }

  const bundle = await buildBundleFromSupabase(submissionId, "supplier");
  if (bundle && bundle.supplierId !== ctx.profile.supplier_id) {
    return { configured: true, userId: ctx.userId, bundle: null };
  }
  return { configured: true, userId: ctx.userId, bundle };
}

export async function getEnterpriseSubmissionReviewBundle(
  ctx: ServerAuthContext,
  submissionId: string,
): Promise<{
  configured: boolean;
  userId: string | null;
  userName: string;
  canReview: boolean;
  bundle: PortalSubmissionBundle | null;
}> {
  if (!ctx.configured || !ctx.profile?.organization_id) {
    return {
      configured: false,
      userId: null,
      userName: "Priya Nair",
      canReview: true,
      bundle: getDemoSubmissionBundle(submissionId),
    };
  }

  const bundle = await buildBundleFromSupabase(submissionId, "enterprise");
  return {
    configured: true,
    userId: ctx.userId,
    userName: ctx.profile.full_name || ctx.email || "Reviewer",
    canReview:
      ctx.profile.role === "enterprise_admin" ||
      ctx.profile.role === "enterprise_reviewer",
    bundle,
  };
}

export async function getSupplierDocuments(ctx: ServerAuthContext): Promise<{
  configured: boolean;
  documents: PortalDocument[];
}> {
  if (!ctx.configured || !ctx.profile?.supplier_id) {
    const subs = getAllDemoSubmissionsForSupplier(DEMO_SUPPLIER_ID);
    const docs = subs
      .flatMap((s) => s.documents)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { configured: false, documents: docs };
  }

  const supabase = await createClient();
  if (!supabase) return { configured: true, documents: [] };

  const [docRes, reqRes, metricRes] = await Promise.all([
    supabase
      .from("documents")
      .select("*")
      .eq("supplier_id", ctx.profile.supplier_id)
      .order("created_at", { ascending: false }),
    supabase
      .from("data_requests")
      .select("id, title, reporting_period"),
    supabase.from("metrics").select("id, code, name"),
  ]);

  const rawDocs = ((docRes.data ?? []) as DocumentRow[]).filter(
    (d) => d.is_current !== false,
  );
  const reqMap = new Map(
    ((reqRes.data ?? []) as Pick<DataRequestRow, "id" | "title" | "reporting_period">[]).map((r) => [
      r.id,
      r,
    ]),
  );
  const metrics = (metricRes.data ?? []) as Pick<MetricRow, "id" | "code" | "name">[];
  const metricById = new Map(metrics.map((m) => [m.id, m]));
  const metricByCode = new Map(metrics.map((m) => [m.code, m]));

  const signedUrls = new Map<string, string>();
  await Promise.all(
    rawDocs.map(async (doc) => {
      try {
        const { data } = await supabase.storage
          .from("submission-documents")
          .createSignedUrl(doc.storage_path, 3600);
        if (data?.signedUrl) signedUrls.set(doc.id, data.signedUrl);
      } catch {
        // Ignore if bucket not yet configured
      }
    }),
  );

  const documents: PortalDocument[] = rawDocs.map((d) => {
    const req = d.request_id ? reqMap.get(d.request_id) : undefined;
    const metric =
      (d.metric_id ? metricById.get(d.metric_id) : undefined) ??
      metricByCode.get(d.document_type);
    return {
      id: d.id,
      submissionId: d.submission_id,
      requestId: d.request_id,
      requestTitle: req?.title ?? "Assigned Request",
      name: d.name,
      documentType: d.document_type,
      metricId: metric?.id ?? d.metric_id ?? null,
      metricCode: metric?.code ?? null,
      metricName: metric?.name ?? null,
      reportingPeriod: d.reporting_period ?? req?.reporting_period ?? "—",
      storagePath: d.storage_path,
      mimeType: d.mime_type,
      fileSize: d.file_size,
      createdAt: d.created_at,
      previewUrl: signedUrls.get(d.id) ?? null,
    };
  });

  return { configured: true, documents };
}

export async function loadInitialSubmissionForRequest(
  ctx: ServerAuthContext,
  requestId: string,
): Promise<{
  configured: boolean;
  userId: string | null;
  organizationId: string;
  supplierId: string;
  request: PortalRequestSummary | null;
  existingBundle: PortalSubmissionBundle | null;
}> {
  const detail = await getSupplierRequestDetail(ctx, requestId);
  if (!detail.request) {
    return {
      configured: detail.configured,
      userId: ctx.userId,
      organizationId: detail.organizationId,
      supplierId: detail.supplierId,
      request: null,
      existingBundle: null,
    };
  }

  let existingBundle: PortalSubmissionBundle | null = null;
  if (detail.request.submissionId) {
    const res = await getSupplierSubmissionBundle(ctx, detail.request.submissionId);
    existingBundle = res.bundle;
  }

  return {
    configured: detail.configured,
    userId: ctx.userId,
    organizationId: detail.organizationId,
    supplierId: detail.supplierId,
    request: detail.request,
    existingBundle,
  };
}

export function getDemoMetricsList(): PortalMetricDef[] {
  return getDemoMetricsForRequest("r1");
}
