import { redirect } from "next/navigation";
import { RequestsDirectoryClient, type DirectoryRequestRow } from "@/components/requests/RequestsDirectoryClient";
import { requests as demoRequests, submissions as demoSubmissions, TODAY } from "@/lib/data";
import { createClient, getServerAuthContext } from "@/lib/supabase/server";
import type { DataRequestRow, RequestSupplierRow, SubmissionRow, SubmissionStatus } from "@/types/database";

const SUBMITTED_STATES: SubmissionStatus[] = ["submitted", "under_review", "approved"];

export default async function RequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; period?: string }>;
}) {
  const [{ status: initialStatus, period: initialPeriod }, ctx] = await Promise.all([
    searchParams,
    getServerAuthContext(),
  ]);

  if (ctx.configured && !ctx.userId) {
    redirect("/login");
  }
  if (ctx.configured && ctx.profile?.role === "supplier") {
    redirect("/supplier/dashboard");
  }

  const canManage = !ctx.configured || ctx.profile?.role === "enterprise_admin";
  const organizationId = ctx.organization?.id ?? ctx.profile?.organization_id ?? "";

  if (!ctx.configured || !organizationId) {
    const rows: DirectoryRequestRow[] = demoRequests.map((r) => {
      const total = r.supplierIds.length;
      const submitted = r.supplierIds.filter((sid) =>
        demoSubmissions.some(
          (sub) => sub.requestId === r.id && sub.supplierId === sid && SUBMITTED_STATES.includes(sub.status),
        ),
      ).length;
      return {
        id: r.id,
        title: r.title,
        reportingPeriod: r.period,
        createdAt: `${r.created}T00:00:00Z`,
        dueDate: r.due,
        status: r.status,
        supplierCount: total,
        submittedCount: submitted,
        completionRate: total > 0 ? Math.round((submitted / total) * 100) : 0,
        isOverdue: r.status === "active" && r.due < TODAY && submitted < total,
      };
    });

    return (
      <RequestsDirectoryClient
        configured={false}
        canManage={canManage}
        initialRequests={rows}
        initialStatusFilter={initialStatus ?? "all"}
        initialPeriodFilter={initialPeriod ?? "all"}
      />
    );
  }

  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);
  let rows: DirectoryRequestRow[] = [];

  if (supabase) {
    const { data: reqData } = await supabase
      .from("data_requests")
      .select("*")
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false });

    const reqRows = (reqData ?? []) as DataRequestRow[];
    const reqIds = reqRows.map((r) => r.id);

    let rsRows: Pick<RequestSupplierRow, "request_id" | "supplier_id">[] = [];
    let subRows: Pick<SubmissionRow, "request_id" | "supplier_id" | "status">[] = [];

    if (reqIds.length > 0) {
      const [rsRes, subRes] = await Promise.all([
        supabase.from("request_suppliers").select("request_id, supplier_id").in("request_id", reqIds),
        supabase.from("submissions").select("request_id, supplier_id, status").in("request_id", reqIds),
      ]);
      rsRows = (rsRes.data ?? []) as Pick<RequestSupplierRow, "request_id" | "supplier_id">[];
      subRows = (subRes.data ?? []) as Pick<SubmissionRow, "request_id" | "supplier_id" | "status">[];
    }

    rows = reqRows.map((r) => {
      const assigned = rsRows.filter((rs) => rs.request_id === r.id);
      const total = assigned.length;
      const submitted = assigned.filter((rs) =>
        subRows.some(
          (sub) =>
            sub.request_id === r.id &&
            sub.supplier_id === rs.supplier_id &&
            SUBMITTED_STATES.includes(sub.status),
        ),
      ).length;
      const completionRate = total > 0 ? Math.round((submitted / total) * 100) : 0;

      return {
        id: r.id,
        title: r.title,
        reportingPeriod: r.reporting_period,
        createdAt: r.created_at,
        dueDate: r.due_date,
        status: r.status,
        supplierCount: total,
        submittedCount: submitted,
        completionRate,
        isOverdue: r.status === "active" && r.due_date < today && submitted < total,
      };
    });
  }

  return (
    <RequestsDirectoryClient
      configured={ctx.configured}
      canManage={canManage}
      initialRequests={rows}
      initialStatusFilter={initialStatus ?? "all"}
      initialPeriodFilter={initialPeriod ?? "all"}
    />
  );
}
