import { redirect } from "next/navigation";
import { SuppliersDirectoryClient, type DirectorySupplier } from "@/components/suppliers/SuppliersDirectoryClient";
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

  const canManage = ctx.profile?.role === "enterprise_admin";
  const organizationId = ctx.organization?.id ?? ctx.profile?.organization_id ?? "";

  if (!ctx.configured || !organizationId) {
    return (
      <SuppliersDirectoryClient
        configured={ctx.configured}
        organizationId=""
        userId={ctx.userId}
        canManage={canManage}
        initialSuppliers={[]}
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
