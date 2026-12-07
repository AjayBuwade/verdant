import { SupplierDashboardClient } from "@/components/supplier/SupplierDashboardClient";
import { getServerAuthContext } from "@/lib/supabase/server";
import { getSupplierDashboardData } from "@/lib/supplier/portal-server";

export default async function SupplierDashboardPage() {
  const ctx = await getServerAuthContext();
  const data = await getSupplierDashboardData(ctx);

  return (
    <SupplierDashboardClient
      configured={data.configured}
      supplierName={data.supplierName}
      enterpriseName={data.enterpriseName}
      today={data.today}
      initialRequests={data.requests}
      initialActivity={data.recentActivity}
      initialNotifications={data.notifications}
    />
  );
}
