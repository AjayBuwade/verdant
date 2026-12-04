import { activity, requests, submissions, suppliers, TODAY } from "@/lib/data";
import type { SubmissionStatus } from "@/types";

export type Bucket = "submitted" | "pending" | "overdue";

const DONE: SubmissionStatus[] = ["submitted", "under_review", "approved"];
const REVIEWABLE: SubmissionStatus[] = ["submitted", "under_review"];

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export const formatDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

export function getDashboard(period: string) {
  const reqs = requests.filter((r) => r.period === period && r.status !== "draft" && r.status !== "archived");
  const supplierById = new Map(suppliers.map((s) => [s.id, s]));
  const reqById = new Map(reqs.map((r) => [r.id, r]));

  // One assignment per (request, supplier). Every metric is derived from this list.
  const assignments = reqs.flatMap((request) =>
    request.supplierIds.map((supplierId) => {
      const submission = submissions.find((x) => x.requestId === request.id && x.supplierId === supplierId);
      const done = !!submission && DONE.includes(submission.status);
      const bucket: Bucket = done ? "submitted" : request.due < TODAY ? "overdue" : "pending";
      return { request, supplier: supplierById.get(supplierId)!, submission, bucket };
    }),
  );

  const count = (b: Bucket) => assignments.filter((x) => x.bucket === b).length;
  const breakdown = { submitted: count("submitted"), pending: count("pending"), overdue: count("overdue") };
  const total = assignments.length;

  const reviews = assignments
    .filter((x) => x.submission && REVIEWABLE.includes(x.submission.status))
    .sort((a, b) => a.submission!.updated.localeCompare(b.submission!.updated));
  const overdue = assignments.filter((x) => x.bucket === "overdue").sort((a, b) => a.request.due.localeCompare(b.request.due));
  const nearing = reqs
    .map((request) => ({
      request,
      daysLeft: daysBetween(TODAY, request.due),
      waiting: assignments.filter((x) => x.request.id === request.id && x.bucket === "pending").length,
    }))
    .filter((x) => x.daysLeft >= 0 && x.daysLeft <= 7 && x.waiting > 0);

  // Latest row per supplier, most recently active first. Suppliers with no submission have no activity date.
  const latest = new Map<string, (typeof assignments)[number]>();
  for (const x of [...assignments].sort((a, b) => (b.submission?.updated ?? "").localeCompare(a.submission?.updated ?? ""))) {
    if (x.submission && !latest.has(x.supplier.id)) latest.set(x.supplier.id, x);
  }

  return {
    totals: {
      suppliers: suppliers.length,
      activeRequests: reqs.filter((r) => r.status === "active").length,
      completionRate: total ? Math.round((breakdown.submitted / total) * 100) : 0,
      pendingReviews: reviews.length,
      overdue: breakdown.overdue,
    },
    breakdown,
    total,
    byRequest: reqs.map((request) => {
      const rows = assignments.filter((x) => x.request.id === request.id);
      const n = (b: Bucket) => rows.filter((x) => x.bucket === b).length;
      return { request, total: rows.length, submitted: n("submitted"), pending: n("pending"), overdue: n("overdue") };
    }),
    reviews,
    overdue,
    nearing,
    activity: activity
      .filter((a) => reqById.has(a.requestId))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 6)
      .map((a) => ({ ...a, request: reqById.get(a.requestId)!, supplier: a.supplierId ? supplierById.get(a.supplierId) : undefined })),
    recentSuppliers: [...latest.values()].slice(0, 6),
  };
}
