"use client";
import Link from "next/link";
import { Cell, Pie, PieChart, Tooltip } from "recharts";
import Card from "@/components/ui/Card";
import type { getDashboard } from "@/lib/calculations/dashboard";

const SERIES = [
  { key: "submitted", label: "Submitted", color: "#14804f" },
  { key: "pending", label: "Pending", color: "#a9bfb8" },
  { key: "overdue", label: "Overdue", color: "#d08a1e" },
] as const;

export default function SubmissionProgress({ data }: { data: ReturnType<typeof getDashboard> }) {
  const { breakdown, total, byRequest, totals } = data;
  const chartData = SERIES.map((s) => ({
    name: s.label,
    value: breakdown[s.key],
    color: s.color,
  })).filter((d) => d.value > 0);

  return (
    <Card title="Submission Progress">
      {total === 0 ? (
        <p className="py-8 text-center text-sm text-muted">No supplier assignments in this period.</p>
      ) : (
        <div className="grid items-center gap-6 md:grid-cols-[auto_1fr]">
          <div className="flex items-center justify-center gap-6">
            <div className="relative flex size-36 shrink-0 items-center justify-center">
              <PieChart width={144} height={144}>
                <Pie
                  data={chartData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={44}
                  outerRadius={62}
                  paddingAngle={chartData.length > 1 ? 2 : 0}
                  strokeWidth={0}
                  isAnimationActive={false}
                >
                  {chartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value) => [`${value} assignments`, ""]}
                  contentStyle={{
                    borderRadius: "10px",
                    borderColor: "#e8eae8",
                    fontSize: "12px",
                  }}
                />
              </PieChart>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-xl font-semibold tabular-nums text-ink">{totals.completionRate}%</span>
                <span className="text-[11px] text-muted">complete</span>
              </div>
            </div>
            <ul className="space-y-2 text-sm">
              {SERIES.map((s) => (
                <li key={s.key} className="flex items-center gap-2">
                  <span className="size-2.5 rounded-full" style={{ background: s.color }} />
                  <span className="w-20 text-muted">{s.label}</span>
                  <b className="tabular-nums">{breakdown[s.key]}</b>
                </li>
              ))}
            </ul>
          </div>

          <ul className="space-y-4">
            {byRequest.map((r) => (
              <li key={r.request.id}>
                <Link href={`/requests/${r.request.id}`} className="block rounded-lg p-1 hover:bg-surface">
                  <div className="mb-1.5 flex justify-between gap-3 text-xs">
                    <span className="font-medium">{r.request.title}</span>
                    <span className="whitespace-nowrap text-muted">
                      {r.submitted}/{r.total} submitted
                    </span>
                  </div>
                  <div className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-surface">
                    {SERIES.map(
                      (s) =>
                        r[s.key] > 0 && (
                          <span key={s.key} style={{ flexGrow: r[s.key], background: s.color }} />
                        ),
                    )}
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
