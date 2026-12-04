import { redirect } from "next/navigation";
import { ReportsOverviewClient } from "@/components/reports/ReportsOverviewClient";
import { getApprovedReportsDataset } from "@/lib/calculations/reports-server";
import { getServerAuthContext } from "@/lib/supabase/server";

export default async function ReportsPage() {
  const ctx = await getServerAuthContext();

  if (ctx.configured && !ctx.userId) {
    redirect("/login");
  }
  if (ctx.configured && ctx.profile?.role === "supplier") {
    redirect("/supplier/dashboard");
  }

  const dataset = await getApprovedReportsDataset(ctx);
  return <ReportsOverviewClient dataset={dataset} />;
}
