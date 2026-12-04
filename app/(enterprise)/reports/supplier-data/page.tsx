import { redirect } from "next/navigation";
import { SupplierDataReportClient } from "@/components/reports/SupplierDataReportClient";
import { getApprovedReportsDataset } from "@/lib/calculations/reports-server";
import { getServerAuthContext } from "@/lib/supabase/server";

export default async function SupplierDataReportPage() {
  const ctx = await getServerAuthContext();

  if (ctx.configured && !ctx.userId) {
    redirect("/login");
  }
  if (ctx.configured && ctx.profile?.role === "supplier") {
    redirect("/supplier/dashboard");
  }

  const dataset = await getApprovedReportsDataset(ctx);
  return <SupplierDataReportClient dataset={dataset} />;
}
