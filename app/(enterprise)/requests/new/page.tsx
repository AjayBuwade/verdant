import { redirect } from "next/navigation";
import { CreateRequestWizard } from "@/components/requests/CreateRequestWizard";
import { createClient, getServerAuthContext } from "@/lib/supabase/server";
import type {
  DataRequestRow,
  MetricRow,
  RequestMetricRow,
  RequestSupplierRow,
  SupplierRow,
} from "@/types/database";

export default async function CreateDataRequestPage({
  searchParams,
}: {
  searchParams: Promise<{ draftId?: string }>;
}) {
  const [{ draftId }, ctx] = await Promise.all([searchParams, getServerAuthContext()]);

  if (ctx.configured && !ctx.userId) {
    redirect("/login");
  }
  if (ctx.configured && ctx.profile?.role === "supplier") {
    redirect("/supplier/dashboard");
  }
  if (ctx.configured && ctx.profile?.role !== "enterprise_admin") {
    redirect("/requests");
  }

  const organizationId = ctx.organization?.id ?? ctx.profile?.organization_id ?? "";
  let suppliers: SupplierRow[] = [];
  let metrics: MetricRow[] = [];
  let draftRequest: DataRequestRow | null = null;
  let draftMetrics: RequestMetricRow[] = [];
  let draftSupplierIds: string[] = [];

  if (ctx.configured && organizationId) {
    const supabase = await createClient();
    if (supabase) {
      const [supRes, metricRes] = await Promise.all([
        supabase
          .from("suppliers")
          .select("*")
          .eq("organization_id", organizationId)
          .neq("status", "inactive")
          .order("name", { ascending: true }),
        supabase
          .from("metrics")
          .select("*")
          .eq("is_active", true)
          .order("sort_order", { ascending: true }),
      ]);

      suppliers = (supRes.data ?? []) as SupplierRow[];
      metrics = (metricRes.data ?? []) as MetricRow[];

      if (draftId) {
        const { data: dr } = await supabase
          .from("data_requests")
          .select("*")
          .eq("id", draftId)
          .eq("organization_id", organizationId)
          .maybeSingle<DataRequestRow>();

        if (dr) {
          draftRequest = dr;
          const [rmRes, rsRes] = await Promise.all([
            supabase.from("request_metrics").select("*").eq("request_id", dr.id),
            supabase.from("request_suppliers").select("supplier_id").eq("request_id", dr.id),
          ]);
          draftMetrics = (rmRes.data ?? []) as RequestMetricRow[];
          draftSupplierIds = ((rsRes.data ?? []) as Pick<RequestSupplierRow, "supplier_id">[]).map(
            (r) => r.supplier_id,
          );
        }
      }
    }
  }

  return (
    <CreateRequestWizard
      configured={ctx.configured}
      organizationId={organizationId}
      userId={ctx.userId}
      suppliers={suppliers}
      metrics={metrics}
      draftRequest={draftRequest}
      draftMetrics={draftMetrics}
      draftSupplierIds={draftSupplierIds}
    />
  );
}
