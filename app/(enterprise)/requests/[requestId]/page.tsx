import { notFound, redirect } from "next/navigation";
import {
  RequestDetailsClient,
  type RequestMetricItem,
  type RequestSupplierItem,
  type RequestTimelineItem,
} from "@/components/requests/RequestDetailsClient";
import { activity as demoActivity, requests as demoRequests, submissions as demoSubmissions, suppliers as demoSuppliers, TODAY } from "@/lib/data";
import { createClient, getServerAuthContext } from "@/lib/supabase/server";
import type {
  DataRequestRow,
  MetricRow,
  RequestMetricRow,
  RequestSupplierRow,
  SubmissionEventRow,
  SubmissionRow,
  SupplierRequestStatus,
  SupplierRow,
} from "@/types/database";

export default async function RequestDetailsPage({
  params,
}: {
  params: Promise<{ requestId: string }>;
}) {
  const [{ requestId }, ctx] = await Promise.all([params, getServerAuthContext()]);

  if (ctx.configured && !ctx.userId) {
    redirect("/login");
  }
  if (ctx.configured && ctx.profile?.role === "supplier") {
    redirect("/supplier/dashboard");
  }

  const canManage = !ctx.configured || ctx.profile?.role === "enterprise_admin";

  if (!ctx.configured || !ctx.profile?.organization_id) {
    const demoReq = demoRequests.find((r) => r.id === requestId);
    if (!demoReq) notFound();

    const requestRow: DataRequestRow = {
      id: demoReq.id,
      organization_id: "demo-org",
      title: demoReq.title,
      description: "Demo sustainability data collection request.",
      reporting_period: demoReq.period,
      start_date: demoReq.created,
      due_date: demoReq.due,
      instructions: "Upload supporting utility invoices alongside metric figures.",
      status: demoReq.status,
      created_by: null,
      created_at: `${demoReq.created}T00:00:00Z`,
      updated_at: `${demoReq.created}T00:00:00Z`,
    };

    const supplierItems: RequestSupplierItem[] = demoReq.supplierIds
      .map((sid): RequestSupplierItem | null => {
        const sup = demoSuppliers.find((s) => s.id === sid);
        if (!sup) return null;
        const sub = demoSubmissions.find((x) => x.requestId === demoReq.id && x.supplierId === sid);
        const supplierRequestStatus: SupplierRequestStatus =
          sub?.status === "approved"
            ? "completed"
            : sub
              ? "submitted"
              : demoReq.due < TODAY
                ? "overdue"
                : "pending";
        return {
          assignmentId: `${demoReq.id}-${sid}`,
          supplierId: sup.id,
          supplierName: sup.name,
          supplierCode: sup.code,
          contactPerson: "Primary Contact",
          contactEmail: `${sup.code.toLowerCase()}@supplier.example`,
          supplierRequestStatus,
          submissionId: sub?.id ?? null,
          submissionStatus: sub?.status ?? null,
          lastActivity: sub?.updated ?? null,
          lastRemindedAt: null,
        };
      })
      .filter((item): item is RequestSupplierItem => item !== null);

    const timeline: RequestTimelineItem[] = demoActivity
      .filter((a) => a.requestId === demoReq.id)
      .map((a) => ({
        id: a.id,
        eventType: a.type,
        supplierName: demoSuppliers.find((s) => s.id === a.supplierId)?.name ?? null,
        createdAt: `${a.date}T00:00:00Z`,
      }));

    return (
      <RequestDetailsClient
        configured={false}
        userId={null}
        canManage={canManage}
        today={TODAY}
        initialRequest={requestRow}
        initialSuppliers={supplierItems}
        metrics={[]}
        timeline={timeline}
      />
    );
  }

  const supabase = await createClient();
  if (!supabase) notFound();

  const { data: requestRow } = await supabase
    .from("data_requests")
    .select("*")
    .eq("id", requestId)
    .maybeSingle<DataRequestRow>();

  if (!requestRow) {
    notFound();
  }

  const today = new Date().toISOString().slice(0, 10);

  const [rsRes, rmRes, subRes, eventRes] = await Promise.all([
    supabase.from("request_suppliers").select("*").eq("request_id", requestId),
    supabase.from("request_metrics").select("*").eq("request_id", requestId).order("sort_order"),
    supabase.from("submissions").select("*").eq("request_id", requestId),
    supabase
      .from("submission_events")
      .select("*")
      .eq("request_id", requestId)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  const requestSuppliers = (rsRes.data ?? []) as RequestSupplierRow[];
  const requestMetrics = (rmRes.data ?? []) as RequestMetricRow[];
  const submissions = (subRes.data ?? []) as SubmissionRow[];
  const events = (eventRes.data ?? []) as SubmissionEventRow[];

  const supplierIds = Array.from(
    new Set([
      ...requestSuppliers.map((rs) => rs.supplier_id),
      ...events.map((e) => e.supplier_id).filter((id): id is string => Boolean(id)),
    ]),
  );

  const supplierMap = new Map<string, SupplierRow>();
  if (supplierIds.length > 0) {
    const { data: supRows } = await supabase.from("suppliers").select("*").in("id", supplierIds);
    for (const s of (supRows ?? []) as SupplierRow[]) {
      supplierMap.set(s.id, s);
    }
  }

  const metricIds = requestMetrics.map((rm) => rm.metric_id);
  const metricMap = new Map<string, MetricRow>();
  if (metricIds.length > 0) {
    const { data: metricRows } = await supabase.from("metrics").select("*").in("id", metricIds);
    for (const m of (metricRows ?? []) as MetricRow[]) {
      metricMap.set(m.id, m);
    }
  }

  const subBySupplier = new Map(submissions.map((s) => [s.supplier_id, s]));

  const supplierItems: RequestSupplierItem[] = requestSuppliers
    .map((rs): RequestSupplierItem | null => {
      const sup = supplierMap.get(rs.supplier_id);
      if (!sup) return null;
      const sub = subBySupplier.get(sup.id);
      return {
        assignmentId: rs.id,
        supplierId: sup.id,
        supplierName: sup.name,
        supplierCode: sup.code,
        contactPerson: sup.contact_person,
        contactEmail: sup.contact_email,
        supplierRequestStatus: rs.status,
        submissionId: sub?.id ?? null,
        submissionStatus: sub?.status ?? null,
        lastActivity: sub?.updated_at ?? rs.last_reminded_at ?? rs.updated_at,
        lastRemindedAt: rs.last_reminded_at,
      };
    })
    .filter((item): item is RequestSupplierItem => item !== null)
    .sort((a, b) => a.supplierName.localeCompare(b.supplierName));

  const metricItems: RequestMetricItem[] = requestMetrics
    .map((rm) => {
      const m = metricMap.get(rm.metric_id);
      if (!m) return null;
      return {
        id: rm.id,
        name: m.name,
        category: m.category,
        unit: m.allowed_units.length > 1 ? m.allowed_units.join(" / ") : m.unit,
        isRequired: rm.is_required,
      };
    })
    .filter((item): item is RequestMetricItem => item !== null);

  const timeline: RequestTimelineItem[] = events.map((e) => ({
    id: e.id,
    eventType: e.event_type,
    supplierName: e.supplier_id ? supplierMap.get(e.supplier_id)?.name ?? null : null,
    createdAt: e.created_at,
  }));

  return (
    <RequestDetailsClient
      configured={ctx.configured}
      userId={ctx.userId}
      canManage={canManage}
      today={today}
      initialRequest={requestRow}
      initialSuppliers={supplierItems}
      metrics={metricItems}
      timeline={timeline}
    />
  );
}
