import { getDashboard, type Bucket, daysBetween } from "@/lib/calculations/dashboard";
import { PERIODS, TODAY } from "@/lib/data";
import { createClient, type ServerAuthContext } from "@/lib/supabase/server";
import type { ActivityType, DataRequest, Submission, SubmissionStatus, Supplier } from "@/types";
import type {
  DataRequestRow,
  RequestSupplierRow,
  SubmissionEventRow,
  SubmissionRow,
  SupplierRow,
} from "@/types/database";

export type DashboardData = ReturnType<typeof getDashboard>;

const DONE_STATUSES: SubmissionStatus[] = ["submitted", "under_review", "approved"];
const REVIEWABLE_STATUSES: SubmissionStatus[] = ["submitted", "under_review"];

function toDateOnly(iso: string | null | undefined): string {
  if (!iso) return new Date().toISOString().slice(0, 10);
  return iso.slice(0, 10);
}

function mapEventType(eventType: string): ActivityType | null {
  if (eventType === "submitted" || eventType === "created" || eventType === "approved" || eventType === "correction") {
    return eventType;
  }
  return null;
}

export async function getEnterpriseDashboardData(
  ctx: ServerAuthContext,
  requestedPeriod?: string,
): Promise<{
  period: string;
  periods: string[];
  today: string;
  data: DashboardData;
}> {
  if (!ctx.configured || !ctx.profile?.organization_id) {
    const period = PERIODS.find((p) => p === requestedPeriod) ?? PERIODS[0];
    return {
      period,
      periods: [...PERIODS],
      today: TODAY,
      data: getDashboard(period),
    };
  }

  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);

  if (!supabase) {
    return {
      period: "All Periods",
      periods: ["All Periods"],
      today,
      data: {
        totals: { suppliers: 0, activeRequests: 0, completionRate: 0, pendingReviews: 0, overdue: 0 },
        breakdown: { submitted: 0, pending: 0, overdue: 0 },
        total: 0,
        byRequest: [],
        reviews: [],
        overdue: [],
        nearing: [],
        activity: [],
        recentSuppliers: [],
      },
    };
  }

  const orgId = ctx.profile.organization_id;

  const [suppliersRes, requestsRes, eventsRes] = await Promise.all([
    supabase
      .from("suppliers")
      .select("id, name, code, industry, city")
      .eq("organization_id", orgId),
    supabase
      .from("data_requests")
      .select("*")
      .eq("organization_id", orgId)
      .neq("status", "draft")
      .neq("status", "archived")
      .order("created_at", { ascending: false }),
    supabase
      .from("submission_events")
      .select("*")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const supplierRows = (suppliersRes.data ?? []) as Pick<SupplierRow, "id" | "name" | "code" | "industry" | "city">[];
  const allRequestRows = (requestsRes.data ?? []) as DataRequestRow[];
  const eventRows = (eventsRes.data ?? []) as SubmissionEventRow[];

  const distinctPeriods = Array.from(
    new Set(allRequestRows.map((r) => r.reporting_period).filter(Boolean)),
  );
  const periods = ["All Periods", ...distinctPeriods];
  const period =
    requestedPeriod && periods.includes(requestedPeriod)
      ? requestedPeriod
      : distinctPeriods[0] ?? "All Periods";

  const filteredRequests =
    period === "All Periods"
      ? allRequestRows
      : allRequestRows.filter((r) => r.reporting_period === period);

  const requestIds = filteredRequests.map((r) => r.id);

  let reqSuppliers: RequestSupplierRow[] = [];
  let submissionRows: SubmissionRow[] = [];

  if (requestIds.length > 0) {
    const [rsRes, subRes] = await Promise.all([
      supabase.from("request_suppliers").select("*").in("request_id", requestIds),
      supabase.from("submissions").select("*").in("request_id", requestIds),
    ]);
    reqSuppliers = (rsRes.data ?? []) as RequestSupplierRow[];
    submissionRows = (subRes.data ?? []) as SubmissionRow[];
  }

  const supplierMap = new Map<string, Supplier>(
    supplierRows.map((s) => [
      s.id,
      {
        id: s.id,
        name: s.name,
        code: s.code,
        industry: s.industry ?? "—",
        city: s.city ?? "—",
      },
    ]),
  );

  const reqSupplierIdsMap = new Map<string, string[]>();
  for (const rs of reqSuppliers) {
    if (!supplierMap.has(rs.supplier_id)) continue;
    const list = reqSupplierIdsMap.get(rs.request_id) ?? [];
    list.push(rs.supplier_id);
    reqSupplierIdsMap.set(rs.request_id, list);
  }

  const mappedRequests: DataRequest[] = filteredRequests.map((r) => ({
    id: r.id,
    title: r.title,
    period: r.reporting_period,
    created: toDateOnly(r.created_at),
    due: r.due_date,
    status: r.status,
    supplierIds: reqSupplierIdsMap.get(r.id) ?? [],
  }));

  const reqById = new Map(mappedRequests.map((r) => [r.id, r]));

  const submissionMap = new Map<string, Submission>();
  for (const s of submissionRows) {
    submissionMap.set(`${s.request_id}:${s.supplier_id}`, {
      id: s.id,
      requestId: s.request_id,
      supplierId: s.supplier_id,
      status: s.status,
      updated: toDateOnly(s.updated_at),
    });
  }

  const assignments = mappedRequests.flatMap((request) =>
    request.supplierIds
      .map((supplierId) => {
        const supplier = supplierMap.get(supplierId);
        if (!supplier) return null;
        const submission = submissionMap.get(`${request.id}:${supplierId}`);
        const done = Boolean(submission && DONE_STATUSES.includes(submission.status));
        const bucket: Bucket = done ? "submitted" : request.due < today ? "overdue" : "pending";
        return { request, supplier, submission, bucket };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null),
  );

  const count = (b: Bucket) => assignments.filter((x) => x.bucket === b).length;
  const breakdown = {
    submitted: count("submitted"),
    pending: count("pending"),
    overdue: count("overdue"),
  };
  const total = assignments.length;

  const reviews = assignments
    .filter((x) => x.submission && REVIEWABLE_STATUSES.includes(x.submission.status))
    .sort((a, b) => a.submission!.updated.localeCompare(b.submission!.updated));

  const overdue = assignments
    .filter((x) => x.bucket === "overdue")
    .sort((a, b) => a.request.due.localeCompare(b.request.due));

  const nearing = mappedRequests
    .map((request) => ({
      request,
      daysLeft: daysBetween(today, request.due),
      waiting: assignments.filter((x) => x.request.id === request.id && x.bucket === "pending").length,
    }))
    .filter((x) => x.daysLeft >= 0 && x.daysLeft <= 7 && x.waiting > 0);

  const latestBySupplier = new Map<string, (typeof assignments)[number]>();
  for (const x of [...assignments].sort((a, b) =>
    (b.submission?.updated ?? "").localeCompare(a.submission?.updated ?? ""),
  )) {
    if (x.submission && !latestBySupplier.has(x.supplier.id)) {
      latestBySupplier.set(x.supplier.id, x);
    }
  }

  const activity = eventRows
    .map((e) => {
      const mappedType = mapEventType(e.event_type);
      const req = e.request_id ? reqById.get(e.request_id) : undefined;
      if (!mappedType || !req) return null;
      return {
        id: e.id,
        type: mappedType,
        requestId: req.id,
        supplierId: e.supplier_id ?? undefined,
        date: toDateOnly(e.created_at),
        request: req,
        supplier: e.supplier_id ? supplierMap.get(e.supplier_id) : undefined,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .slice(0, 6);

  return {
    period,
    periods,
    today,
    data: {
      totals: {
        suppliers: supplierRows.length,
        activeRequests: mappedRequests.filter((r) => r.status === "active").length,
        completionRate: total ? Math.round((breakdown.submitted / total) * 100) : 0,
        pendingReviews: reviews.length,
        overdue: breakdown.overdue,
      },
      breakdown,
      total,
      byRequest: mappedRequests.map((request) => {
        const rows = assignments.filter((x) => x.request.id === request.id);
        const n = (b: Bucket) => rows.filter((x) => x.bucket === b).length;
        return {
          request,
          total: rows.length,
          submitted: n("submitted"),
          pending: n("pending"),
          overdue: n("overdue"),
        };
      }),
      reviews,
      overdue,
      nearing,
      activity,
      recentSuppliers: [...latestBySupplier.values()].slice(0, 6),
    },
  };
}
