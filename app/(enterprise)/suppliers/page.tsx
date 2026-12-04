import { redirect } from "next/navigation";
import { SuppliersDirectoryClient, type DirectorySupplier } from "@/components/suppliers/SuppliersDirectoryClient";
import { requests as demoRequests, submissions as demoSubmissions, suppliers as demoSuppliers } from "@/lib/data";
import { createClient, getServerAuthContext } from "@/lib/supabase/server";
import type { DataRequestRow, RequestSupplierRow, SubmissionRow, SupplierRow } from "@/types/database";

export default async function SuppliersPage() {
  const ctx = await getServerAuthContext();

  if (ctx.configured && !ctx.userId) {
    redirect("/login");
  }
  if (ctx.configured && ctx.profile?.role === "supplier") {
    redirect("/supplier/dashboard");
  }

  const canManage = !ctx.configured || ctx.profile?.role === "enterprise_admin";
  const organizationId = ctx.organization?.id ?? ctx.profile?.organization_id ?? "";

  if (!ctx.configured || !organizationId) {
    // Seeded preview fallback when Supabase env is not yet configured
    const rows: DirectorySupplier[] = demoSuppliers.map((s) => {
      const assigned = demoRequests.filter((r) => r.supplierIds.includes(s.id));
      const activeRequests = assigned.filter((r) => r.status === "active").length;
      const approvedCount = assigned.filter((r) =>
        demoSubmissions.some(
          (sub) => sub.requestId === r.id && sub.supplierId === s.id && sub.status === "approved",
        ),
      ).length;

      return {
        id: s.id,
        organization_id: "demo-org",
        name: s.name,
        code: s.code,
        industry: s.industry,
        country: "India",
        city: s.city,
        contact_person: null,
        contact_email: `${s.code.toLowerCase()}@supplier.example`,
        phone: null,
        status: "active",
        assigned_reviewer_id: null,
        invited_at: null,
        created_by: null,
        created_at: "2026-10-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
        activeRequestsCount: activeRequests,
        totalAssignedCount: assigned.length,
        approvedCount,
      };
    });

    return (
      <SuppliersDirectoryClient
        configured={false}
        organizationId=""
        userId={null}
        canManage={canManage}
        initialSuppliers={rows}
      />
    );
  }

  const supabase = await createClient();
  let rows: DirectorySupplier[] = [];

  if (supabase) {
    const [supRes, reqRes, subRes] = await Promise.all([
      supabase
        .from("suppliers")
        .select("*")
        .eq("organization_id", organizationId)
        .order("created_at", { ascending: false }),
      supabase
        .from("data_requests")
        .select("id, status")
        .eq("organization_id", organizationId),
      supabase
        .from("submissions")
        .select("supplier_id, request_id, status")
        .eq("organization_id", organizationId),
    ]);

    const suppliers = (supRes.data ?? []) as SupplierRow[];
    const requests = (reqRes.data ?? []) as Pick<DataRequestRow, "id" | "status">[];
    const submissions = (subRes.data ?? []) as Pick<SubmissionRow, "supplier_id" | "request_id" | "status">[];

    const requestIds = requests.map((r) => r.id);
    const activeRequestIds = new Set(requests.filter((r) => r.status === "active").map((r) => r.id));

    let reqSuppliers: Pick<RequestSupplierRow, "request_id" | "supplier_id">[] = [];
    if (requestIds.length > 0) {
      const rsRes = await supabase
        .from("request_suppliers")
        .select("request_id, supplier_id")
        .in("request_id", requestIds);
      reqSuppliers = (rsRes.data ?? []) as Pick<RequestSupplierRow, "request_id" | "supplier_id">[];
    }

    rows = suppliers.map((s) => {
      const assigned = reqSuppliers.filter((rs) => rs.supplier_id === s.id);
      const activeRequestsCount = assigned.filter((rs) => activeRequestIds.has(rs.request_id)).length;
      const approvedCount = submissions.filter(
        (sub) => sub.supplier_id === s.id && sub.status === "approved",
      ).length;

      return {
        ...s,
        activeRequestsCount,
        totalAssignedCount: assigned.length,
        approvedCount,
      };
    });
  }

  return (
    <SuppliersDirectoryClient
      configured={ctx.configured}
      organizationId={organizationId}
      userId={ctx.userId}
      canManage={canManage}
      initialSuppliers={rows}
    />
  );
}
