import Link from "next/link";
import { Plus } from "lucide-react";
import MetricCards from "@/components/dashboard/MetricCards";
import PendingActions from "@/components/dashboard/PendingActions";
import PeriodSelect from "@/components/dashboard/PeriodSelect";
import RecentActivity from "@/components/dashboard/RecentActivity";
import SubmissionProgress from "@/components/dashboard/SubmissionProgress";
import SupplierOverview from "@/components/dashboard/SupplierOverview";
import { getEnterpriseDashboardData } from "@/lib/calculations/dashboard-server";
import { ORG } from "@/lib/data";
import { getServerAuthContext } from "@/lib/supabase/server";

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const [{ period: raw }, ctx] = await Promise.all([searchParams, getServerAuthContext()]);
  const { period, periods, today, data } = await getEnterpriseDashboardData(ctx, raw);

  const displayName = ctx.configured && ctx.profile?.full_name ? ctx.profile.full_name : ORG.user;
  const isAdmin = !ctx.configured || ctx.profile?.role === "enterprise_admin";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Welcome back, {displayName}</h1>
          <p className="text-sm text-muted">Supplier data collection at a glance.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <PeriodSelect value={period} options={periods} />
          {isAdmin && (
            <Link
              href="/requests/new"
              className="flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-btn"
            >
              <Plus size={16} /> Create Data Request
            </Link>
          )}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <MetricCards
            totals={data.totals}
            submitted={data.breakdown.submitted}
            total={data.total}
            period={period}
          />
          <SubmissionProgress data={data} />
          <SupplierOverview rows={data.recentSuppliers} />
        </div>
        <div className="min-w-0 space-y-5">
          <PendingActions data={data} period={period} today={today} />
          <RecentActivity items={data.activity} />
        </div>
      </div>
    </div>
  );
}
