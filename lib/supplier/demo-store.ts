import { ORG, requests as baseDemoRequests, submissions as baseDemoSubmissions, suppliers as baseDemoSuppliers, TODAY } from "@/lib/data";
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

export const DEMO_SUPPLIER_ID = "s4"; // Kaveri Textiles (has submitted, changes_requested, approved, and pending-like variety)

export const DEMO_METRICS: PortalMetricDef[] = [
  {
    id: "m-electricity",
    code: "electricity",
    name: "Electricity Consumption",
    category: "energy",
    unit: "kWh",
    allowedUnits: ["kWh"],
    description: "Total purchased and grid electricity consumed during the reporting period.",
    isRequired: true,
    sortOrder: 1,
  },
  {
    id: "m-diesel",
    code: "diesel",
    name: "Diesel Consumption",
    category: "fuel",
    unit: "litres",
    allowedUnits: ["litres"],
    description: "Total diesel fuel consumed across stationary and mobile equipment.",
    isRequired: true,
    sortOrder: 2,
  },
  {
    id: "m-petrol",
    code: "petrol",
    name: "Petrol Consumption",
    category: "fuel",
    unit: "litres",
    allowedUnits: ["litres"],
    description: "Total petrol/gasoline fuel consumed across company operations.",
    isRequired: false,
    sortOrder: 3,
  },
  {
    id: "m-lpg",
    code: "lpg",
    name: "LPG Consumption",
    category: "fuel",
    unit: "kg",
    allowedUnits: ["kg"],
    description: "Total liquefied petroleum gas (LPG) consumed in operations.",
    isRequired: false,
    sortOrder: 4,
  },
  {
    id: "m-water",
    code: "water",
    name: "Water Consumption",
    category: "water",
    unit: "m3",
    allowedUnits: ["m3"],
    description: "Total freshwater and municipal water withdrawn/consumed in cubic meters.",
    isRequired: true,
    sortOrder: 5,
  },
  {
    id: "m-waste",
    code: "waste",
    name: "Waste Generated",
    category: "waste",
    unit: "kg",
    allowedUnits: ["kg", "tonnes"],
    description: "Total operational solid and hazardous waste generated.",
    isRequired: true,
    sortOrder: 6,
  },
];

const REQUEST_METRIC_CODES: Record<string, { code: string; required: boolean }[]> = {
  r1: [
    { code: "electricity", required: true },
    { code: "diesel", required: true },
    { code: "petrol", required: false },
    { code: "lpg", required: false },
  ],
  r2: [{ code: "water", required: true }],
  r3: [{ code: "waste", required: true }],
  r4: [
    { code: "electricity", required: true },
    { code: "diesel", required: true },
    { code: "water", required: true },
    { code: "waste", required: false },
  ],
  r5: [{ code: "water", required: true }],
};

export function getDemoMetricsForRequest(requestId: string): PortalMetricDef[] {
  const defs = REQUEST_METRIC_CODES[requestId] ?? [
    { code: "electricity", required: true },
    { code: "water", required: true },
  ];
  return defs
    .map((d) => {
      const m = DEMO_METRICS.find((item) => item.code === d.code);
      return m ? { ...m, isRequired: d.required } : null;
    })
    .filter((m): m is PortalMetricDef => m !== null);
}

const DEMO_EXTRA_REQUESTS = [
  {
    id: "r3",
    title: "Q3 Waste Declaration",
    period: "Q3 2026",
    created: "2026-11-02",
    due: "2026-12-22",
    status: "active" as const,
  },
];

function buildInitialDemoBundles(): Record<string, PortalSubmissionBundle> {
  const map: Record<string, PortalSubmissionBundle> = {};

  for (const sub of baseDemoSubmissions) {
    const req = baseDemoRequests.find((r) => r.id === sub.requestId);
    const sup = baseDemoSuppliers.find((s) => s.id === sub.supplierId);
    if (!req || !sup) continue;

    const metrics = getDemoMetricsForRequest(req.id);
    const seedOffset = Number(sup.id.replace("s", "")) || 1;

    const values: PortalSubmissionValue[] = metrics.map((m, idx) => {
      const baseVal =
        m.code === "electricity"
          ? 14200 + seedOffset * 1150
          : m.code === "diesel"
            ? 840 + seedOffset * 75
            : m.code === "petrol"
              ? 210 + seedOffset * 15
              : m.code === "lpg"
                ? 160 + seedOffset * 12
                : m.code === "water"
                  ? 520 + seedOffset * 40
                  : 1350 + seedOffset * 90;

      const verificationStatus =
        sub.status === "approved"
          ? "verified"
          : sub.status === "changes_requested" && idx === 0
            ? "flagged"
            : "pending";

      return {
        id: `${sub.id}-${m.code}`,
        metricId: m.id,
        metricCode: m.code,
        metricName: m.name,
        value: sub.status === "draft" && idx > 0 ? null : baseVal,
        unit: m.unit,
        allowedUnits: m.allowedUnits,
        notes: idx === 0 ? "Meter reading verified against monthly utility bill." : null,
        verificationStatus,
        isRequired: m.isRequired,
      };
    });

    const primaryMetric = metrics[0];
    const documents: PortalDocument[] =
      sub.status === "draft"
        ? []
        : [
            {
              id: `doc-${sub.id}-1`,
              submissionId: sub.id,
              requestId: req.id,
              requestTitle: req.title,
              name: `${sup.code.toLowerCase()}-${req.period.toLowerCase().replace(/\s+/g, "-")}-utility-bill.pdf`,
              documentType: primaryMetric?.code ?? "evidence",
              metricId: primaryMetric?.id ?? null,
              metricCode: primaryMetric?.code ?? null,
              metricName: primaryMetric?.name ?? null,
              reportingPeriod: req.period,
              storagePath: `demo/${sup.id}/${sub.id}/utility-bill.pdf`,
              mimeType: "application/pdf",
              fileSize: 248320,
              createdAt: `${sub.updated}T10:15:00Z`,
              previewUrl: null,
            },
          ];

    const extractions: PortalExtractionSuggestion[] =
      documents.length > 0 && primaryMetric
        ? [
            {
              id: `ext-${sub.id}-1`,
              documentId: documents[0].id,
              documentName: documents[0].name,
              submissionId: sub.id,
              metricId: primaryMetric.id,
              metricCode: primaryMetric.code,
              metricName: primaryMetric.name,
              suggestedValue: values[0]?.value ?? 15400,
              suggestedUnit: primaryMetric.unit,
              sourceReference: "Page 1 · Total metered consumption summary",
              confidence: 0.94,
              status: sub.status === "approved" ? "confirmed" : "pending",
              createdAt: `${sub.updated}T10:16:00Z`,
            },
          ]
        : [];

    const comments: PortalReviewComment[] = [];
    if (sub.status === "changes_requested") {
      comments.push({
        id: `cmt-${sub.id}-1`,
        submissionId: sub.id,
        authorId: "demo-reviewer",
        authorName: "Priya Nair",
        body: "[Electricity Consumption] The billed kWh figure on page 1 does not match the entered value (off by ~1,200 kWh). Please re-check your September meter invoice and upload the complete bill.",
        commentType: "correction_request",
        metricCode: "electricity",
        metricName: "Electricity Consumption",
        createdAt: `${sub.updated}T14:20:00Z`,
      });
    } else if (sub.status === "approved") {
      comments.push({
        id: `cmt-${sub.id}-1`,
        submissionId: sub.id,
        authorId: "demo-reviewer",
        authorName: "Priya Nair",
        body: "All submitted values match the attached utility evidence. Approved for Q3 reporting.",
        commentType: "approval",
        createdAt: `${sub.updated}T16:40:00Z`,
      });
    }

    const timeline: PortalTimelineEvent[] = [
      {
        id: `evt-${sub.id}-created`,
        eventType: "created",
        actorName: sup.name,
        requestId: req.id,
        requestTitle: req.title,
        submissionId: sub.id,
        supplierName: sup.name,
        createdAt: `${req.created}T09:00:00Z`,
        summary: `Draft started for ${req.title}`,
      },
    ];

    if (sub.status !== "draft") {
      timeline.push({
        id: `evt-${sub.id}-sub`,
        eventType: "submitted",
        actorName: sup.name,
        requestId: req.id,
        requestTitle: req.title,
        submissionId: sub.id,
        supplierName: sup.name,
        createdAt: `${sub.updated}T10:30:00Z`,
        summary: `${sup.name} submitted environmental data`,
      });
    }
    if (sub.status === "under_review") {
      timeline.push({
        id: `evt-${sub.id}-rev`,
        eventType: "under_review",
        actorName: "Priya Nair",
        requestId: req.id,
        requestTitle: req.title,
        submissionId: sub.id,
        supplierName: sup.name,
        createdAt: `${sub.updated}T12:00:00Z`,
        summary: "Reviewer opened submission for verification",
      });
    }
    if (sub.status === "changes_requested") {
      timeline.push({
        id: `evt-${sub.id}-cor`,
        eventType: "correction",
        actorName: "Priya Nair",
        requestId: req.id,
        requestTitle: req.title,
        submissionId: sub.id,
        supplierName: sup.name,
        createdAt: `${sub.updated}T14:20:00Z`,
        summary: "Reviewer requested corrections on Electricity Consumption",
      });
    }
    if (sub.status === "approved") {
      timeline.push({
        id: `evt-${sub.id}-app`,
        eventType: "approved",
        actorName: "Priya Nair",
        requestId: req.id,
        requestTitle: req.title,
        submissionId: sub.id,
        supplierName: sup.name,
        createdAt: `${sub.updated}T16:40:00Z`,
        summary: "Submission verified and approved",
      });
    }

    map[sub.id] = {
      submissionId: sub.id,
      organizationId: "demo-org",
      supplierId: sup.id,
      supplierName: sup.name,
      supplierCode: sup.code,
      supplierIndustry: sup.industry,
      supplierLocation: sup.city,
      supplierEmail: `compliance@${sup.code.toLowerCase()}.example.com`,
      requestId: req.id,
      requestTitle: req.title,
      enterpriseName: ORG.name,
      reportingPeriod: req.period,
      dueDate: req.due,
      instructions:
        "Please enter consolidated facility totals for the reporting period and attach supporting utility invoices or fuel purchase receipts (PDF, JPG, or PNG).",
      status: sub.status,
      reviewerId: sub.status === "draft" ? null : "demo-reviewer",
      reviewerName: sub.status === "draft" ? null : "Priya Nair",
      submittedAt: sub.status === "draft" ? null : `${sub.updated}T10:30:00Z`,
      reviewedAt:
        sub.status === "under_review" || sub.status === "changes_requested" || sub.status === "approved"
          ? `${sub.updated}T14:20:00Z`
          : null,
      approvedAt: sub.status === "approved" ? `${sub.updated}T16:40:00Z` : null,
      notes: "Submitted via Verdant Supplier Portal.",
      values,
      documents,
      extractions,
      comments,
      timeline,
    };
  }

  return map;
}

const STORAGE_KEY = "verdant_demo_submissions_v1";

function readClientOverrides(): Record<string, PortalSubmissionBundle> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, PortalSubmissionBundle>;
  } catch {
    return {};
  }
}

export function saveDemoSubmissionBundle(bundle: PortalSubmissionBundle) {
  if (typeof window === "undefined") return;
  const current = readClientOverrides();
  current[bundle.submissionId] = bundle;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage quota errors in demo mode
  }
}

export function getDemoSubmissionBundle(submissionId: string): PortalSubmissionBundle | null {
  const overrides = readClientOverrides();
  if (overrides[submissionId]) return overrides[submissionId];
  const initial = buildInitialDemoBundles();
  return initial[submissionId] ?? null;
}

export function getAllDemoSubmissionsForSupplier(supplierId = DEMO_SUPPLIER_ID): PortalSubmissionBundle[] {
  const initial = buildInitialDemoBundles();
  const overrides = readClientOverrides();
  const merged = { ...initial, ...overrides };
  return Object.values(merged).filter((b) => b.supplierId === supplierId);
}

export function getDemoSupplierRequests(supplierId = DEMO_SUPPLIER_ID): PortalRequestSummary[] {
  const supSubs = getAllDemoSubmissionsForSupplier(supplierId);
  const subByReq = new Map(supSubs.map((s) => [s.requestId, s]));
  const reqs = [
    ...baseDemoRequests.filter((r) => r.supplierIds.includes(supplierId)),
    ...DEMO_EXTRA_REQUESTS.filter((r) => !baseDemoRequests.some((b) => b.id === r.id && b.supplierIds.includes(supplierId))),
  ];

  return reqs.map((req) => {
    const sub = subByReq.get(req.id);
    const supplierRequestStatus =
      sub?.status === "approved"
        ? "completed"
        : sub?.status === "submitted" || sub?.status === "under_review"
          ? "submitted"
          : sub?.status === "draft" || sub?.status === "changes_requested"
            ? "in_progress"
            : req.due < TODAY
              ? "overdue"
              : "pending";

    return {
      requestId: req.id,
      assignmentId: `${req.id}-${supplierId}`,
      title: req.title,
      description: `Environmental sustainability reporting request for ${req.period}.`,
      enterpriseName: ORG.name,
      reportingPeriod: req.period,
      startDate: req.created,
      dueDate: req.due,
      instructions:
        "Enter accurate facility-level activity data for each listed metric and upload supporting utility bills, fuel receipts, or waste manifests.",
      requestStatus: req.status,
      supplierRequestStatus,
      submissionId: sub?.submissionId ?? null,
      submissionStatus: sub?.status ?? null,
      updatedAt: sub?.submittedAt ?? sub?.reviewedAt ?? null,
      metrics: getDemoMetricsForRequest(req.id),
    };
  });
}

export function getDemoSupplierNotifications(): PortalNotification[] {
  return [
    {
      id: "notif-1",
      title: "Correction requested on Q3 Energy & Fuel Data",
      message: "Reviewer Priya Nair requested clarification on Electricity Consumption.",
      type: "correction",
      link: "/supplier/submissions/r1-s4/edit",
      isRead: false,
      createdAt: "2026-12-01T14:20:00Z",
    },
    {
      id: "notif-2",
      title: "New request assigned: Q3 Waste Declaration",
      message: "Northwind Manufacturing requested waste metrics due 22 Dec 2026.",
      type: "request",
      link: "/supplier/requests/r3",
      isRead: false,
      createdAt: "2026-11-02T09:00:00Z",
    },
    {
      id: "notif-3",
      title: "Q2 Environmental Baseline approved",
      message: "Your Q2 submission has been verified and approved.",
      type: "approved",
      link: "/supplier/submissions/r4-s4",
      isRead: true,
      createdAt: "2026-08-12T16:40:00Z",
    },
  ];
}

export function getDemoSupplierName(supplierId = DEMO_SUPPLIER_ID) {
  return baseDemoSuppliers.find((s) => s.id === supplierId)?.name ?? "Kaveri Textiles";
}

export function buildEmptyDemoBundleForRequest(
  requestId: string,
  supplierId = DEMO_SUPPLIER_ID,
): PortalSubmissionBundle | null {
  const req =
    baseDemoRequests.find((r) => r.id === requestId) ??
    DEMO_EXTRA_REQUESTS.find((r) => r.id === requestId);
  const sup = baseDemoSuppliers.find((s) => s.id === supplierId);
  if (!req || !sup) return null;

  const submissionId = `${req.id}-${sup.id}`;
  const existing = getDemoSubmissionBundle(submissionId);
  if (existing) return existing;

  const metrics = getDemoMetricsForRequest(req.id);
  return {
    submissionId,
    organizationId: "demo-org",
    supplierId: sup.id,
    supplierName: sup.name,
    supplierCode: sup.code,
    supplierIndustry: sup.industry,
    supplierLocation: sup.city,
    supplierEmail: `compliance@${sup.code.toLowerCase()}.example.com`,
    requestId: req.id,
    requestTitle: req.title,
    enterpriseName: ORG.name,
    reportingPeriod: req.period,
    dueDate: req.due,
    instructions:
      "Enter accurate facility-level activity data for each listed metric and upload supporting utility bills, fuel receipts, or waste manifests.",
    status: "draft",
    reviewerId: null,
    reviewerName: null,
    submittedAt: null,
    reviewedAt: null,
    approvedAt: null,
    notes: null,
    values: metrics.map((m) => ({
      id: `${submissionId}-${m.code}`,
      metricId: m.id,
      metricCode: m.code,
      metricName: m.name,
      value: null,
      unit: m.unit,
      allowedUnits: m.allowedUnits,
      notes: null,
      verificationStatus: "pending",
      isRequired: m.isRequired,
    })),
    documents: [],
    extractions: [],
    comments: [],
    timeline: [
      {
        id: `evt-${submissionId}-created`,
        eventType: "created",
        actorName: sup.name,
        requestId: req.id,
        requestTitle: req.title,
        submissionId,
        supplierName: sup.name,
        createdAt: new Date().toISOString(),
        summary: `Draft started for ${req.title}`,
      },
    ],
  };
}
