import Link from "next/link";
import { AlertTriangle, ArrowRight, Building2, ClipboardList, Clock3, PieChart } from "lucide-react";

type Totals = { suppliers: number; activeRequests: number; completionRate: number; pendingReviews: number; overdue: number };

export default function MetricCards({ totals, submitted, total, period }: { totals: Totals; submitted: number; total: number; period: string }) {
  const p = encodeURIComponent(period);
  const cards = [
    { label: "Total Suppliers", value: totals.suppliers, href: "/suppliers", icon: Building2, tint: "bg-tint-green", ink: "text-accent" },
    { label: "Active Requests", value: totals.activeRequests, href: `/requests?status=active&period=${p}`, icon: ClipboardList, tint: "bg-tint-blue", ink: "text-blue" },
    { label: "Pending Reviews", value: totals.pendingReviews, href: `/submissions?status=awaiting_review&period=${p}`, icon: Clock3, tint: "bg-tint-purple", ink: "text-purple" },
    { label: "Overdue Submissions", value: totals.overdue, href: `/requests?status=overdue&period=${p}`, icon: AlertTriangle, tint: "bg-tint-amber", ink: "text-amber" },
  ];
  return (
    <div className="space-y-4">
      <Link href={`/submissions?period=${p}`} className="flex flex-wrap items-center justify-between gap-5 rounded-2xl bg-linear-to-r from-brand to-brand-2 p-6 text-white">
        <div>
          <p className="flex items-center gap-2 text-sm text-white/75"><PieChart size={15} /> Submission Completion Rate</p>
          <p className="mt-2 text-4xl font-semibold tabular-nums">{totals.completionRate}%</p>
          <p className="mt-2 text-sm text-white/75">{submitted} of {total} supplier submissions received · {period}</p>
        </div>
        <span className="flex items-center gap-2 rounded-xl bg-brand-btn px-4 py-3 text-sm font-medium">View submissions <ArrowRight size={16} /></span>
      </Link>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {cards.map(({ label, value, href, icon: Icon, tint, ink }) => (
          <Link key={label} href={href} className={`group rounded-2xl p-4 transition-shadow hover:shadow-md ${tint}`}>
            <Icon size={20} className={ink} />
            <p className="mt-3 text-2xl font-semibold tabular-nums">{value}</p>
            <p className="text-sm text-muted">{label}</p>
            <ArrowRight size={15} className={`mt-2 transition-transform group-hover:translate-x-1 ${ink}`} />
          </Link>
        ))}
      </div>
    </div>
  );
}
