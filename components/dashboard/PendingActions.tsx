import Link from "next/link";
import Card from "@/components/ui/Card";
import { daysBetween, formatDate, type getDashboard } from "@/lib/calculations/dashboard";
import { TODAY } from "@/lib/data";

type Row = { key: string; href: string; title: string; sub: string; tag: string };

function Group({ title, rows, empty, tag, more }: { title: string; rows: Row[]; empty: string; tag: string; more: string }) {
  return (
    <div className="border-t border-line pt-3 first:border-0 first:pt-0">
      <h3 className="mb-1 text-xs font-medium text-muted">{title} ({rows.length})</h3>
      {rows.length === 0 && <p className="py-2 text-sm text-muted">{empty}</p>}
      {rows.slice(0, 3).map((r) => (
        <Link key={r.key} href={r.href} className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-surface">
          <span className="min-w-0"><span className="block truncate text-sm font-medium">{r.title}</span><span className="block truncate text-xs text-muted">{r.sub}</span></span>
          <span className={`whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium ${tag}`}>{r.tag}</span>
        </Link>
      ))}
      {rows.length > 3 && <Link href={more} className="text-xs font-medium text-blue hover:underline">+{rows.length - 3} more</Link>}
    </div>
  );
}

export default function PendingActions({
  data,
  period,
  today = TODAY,
}: {
  data: ReturnType<typeof getDashboard>;
  period: string;
  today?: string;
}) {
  const p = encodeURIComponent(period);
  return (
    <Card title="Pending Actions">
      <div className="space-y-3">
        <Group title="Waiting for review" empty="Nothing to review." tag="bg-tint-blue text-blue" more={`/submissions?status=awaiting_review&period=${p}`}
          rows={data.reviews.map((x) => ({ key: x.submission!.id, href: `/submissions/${x.submission!.id}`, title: x.supplier.name, sub: x.request.title, tag: "Review" }))} />
        <Group title="Overdue" empty="No overdue requests." tag="bg-tint-red text-red" more={`/requests?status=overdue&period=${p}`}
          rows={data.overdue.map((x) => ({ key: `${x.request.id}-${x.supplier.id}`, href: `/requests/${x.request.id}`, title: x.supplier.name, sub: x.request.title, tag: `${daysBetween(x.request.due, today)}d late` }))} />
        <Group title="Due within 7 days" empty="No deadlines this week." tag="bg-tint-amber text-amber" more={`/requests?period=${p}`}
          rows={data.nearing.map((x) => ({ key: x.request.id, href: `/requests/${x.request.id}`, title: x.request.title, sub: `${x.waiting} suppliers yet to submit · due ${formatDate(x.request.due)}`, tag: `${x.daysLeft}d left` }))} />
      </div>
    </Card>
  );
}
