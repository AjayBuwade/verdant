import Link from "next/link";
import Card from "@/components/ui/Card";
import type { getDashboard } from "@/lib/calculations/dashboard";

const SERIES = [
  { key: "submitted", label: "Submitted", color: "#14804f" },
  { key: "pending", label: "Pending", color: "#a9bfb8" },
  { key: "overdue", label: "Overdue", color: "#d08a1e" },
] as const;

export default function SubmissionProgress({ data }: { data: ReturnType<typeof getDashboard> }) {
  const { breakdown, total, byRequest, totals } = data;
  let offset = 0;
  return (
    <Card title="Submission Progress">
      {total === 0 ? <p className="py-8 text-center text-sm text-muted">No supplier assignments in this period.</p> : (
        <div className="grid items-center gap-6 md:grid-cols-[auto_1fr]">
          <div className="flex items-center justify-center gap-6">
            <svg viewBox="0 0 42 42" className="size-36 shrink-0" role="img" aria-label={SERIES.map((s) => `${s.label} ${breakdown[s.key]}`).join(", ")}>
              {SERIES.map((s) => {
                const pct = (breakdown[s.key] / total) * 100;
                const seg = <circle key={s.key} cx="21" cy="21" r="15.915" fill="none" stroke={s.color} strokeWidth="5" strokeDasharray={`${pct} ${100 - pct}`} strokeDashoffset={25 - offset} />;
                offset += pct;
                return pct ? seg : null;
              })}
              <text x="21" y="22" textAnchor="middle" fontSize="7" fontWeight="600" fill="#071d1a">{totals.completionRate}%</text>
              <text x="21" y="27" textAnchor="middle" fontSize="3" fill="#5f6d6a">complete</text>
            </svg>
            <ul className="space-y-2 text-sm">
              {SERIES.map((s) => (
                <li key={s.key} className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: s.color }} />
                  <span className="w-20 text-muted">{s.label}</span><b className="tabular-nums">{breakdown[s.key]}</b>
                </li>
              ))}
            </ul>
          </div>
          <ul className="space-y-4">
            {byRequest.map((r) => (
              <li key={r.request.id}>
                <Link href={`/requests/${r.request.id}`} className="block">
                  <div className="mb-1.5 flex justify-between gap-3 text-xs">
                    <span className="font-medium">{r.request.title}</span>
                    <span className="whitespace-nowrap text-muted">{r.submitted}/{r.total} submitted</span>
                  </div>
                  <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-surface">
                    {SERIES.map((s) => r[s.key] > 0 && <span key={s.key} style={{ flexGrow: r[s.key], background: s.color }} />)}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
