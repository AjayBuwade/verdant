"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock3,
  FileCheck2,
  History,
  ScanLine,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/FormField";
import { Modal } from "@/components/ui/Modal";
import StatusBadge, { SupplierRequestStatusBadge } from "@/components/ui/StatusBadge";
import { createClient } from "@/lib/supabase/client";
import {
  DEMO_SUPPLIER_ID,
  getAllDemoSubmissionsForSupplier,
  getDemoSupplierRequests,
} from "@/lib/supplier/demo-store";
import type {
  PortalNotification,
  PortalRequestSummary,
  PortalTimelineEvent,
} from "@/lib/supplier/portal-types";
import { formatDisplayDate } from "@/lib/utils";

type FilterKey = "all" | "pending" | "submitted" | "corrections" | "approved";

function daysUntil(fromDate: string, toDate: string): number {
  return Math.round((Date.parse(toDate) - Date.parse(fromDate)) / 86_400_000);
}

export function SupplierDashboardClient({
  configured,
  supplierName,
  enterpriseName,
  today,
  initialRequests,
  initialActivity,
  initialNotifications,
}: {
  configured: boolean;
  supplierName: string;
  enterpriseName: string;
  today: string;
  initialRequests: PortalRequestSummary[];
  initialActivity: PortalTimelineEvent[];
  initialNotifications: PortalNotification[];
}) {
  const router = useRouter();
  const [requests, setRequests] = useState<PortalRequestSummary[]>(initialRequests);
  const [activity, setActivity] = useState<PortalTimelineEvent[]>(initialActivity);
  const [notifications, setNotifications] = useState<PortalNotification[]>(initialNotifications);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [search, setSearch] = useState("");
  const [scanModalOpen, setScanModalOpen] = useState(false);

  const scanEligibleRequests = useMemo(
    () =>
      requests.filter(
        (r) =>
          !r.submissionStatus ||
          r.submissionStatus === "draft" ||
          r.submissionStatus === "changes_requested",
      ),
    [requests],
  );

  useEffect(() => {
    if (configured) return;
    setRequests(getDemoSupplierRequests(DEMO_SUPPLIER_ID));
    const demoSubs = getAllDemoSubmissionsForSupplier(DEMO_SUPPLIER_ID);
    const events = demoSubs
      .flatMap((s) => s.timeline)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 8);
    if (events.length > 0) setActivity(events);
  }, [configured]);

  const counts = useMemo(() => {
    const activeRequests = requests.filter((r) => r.requestStatus === "active").length;
    const pendingSubmissions = requests.filter(
      (r) => !r.submissionStatus || r.submissionStatus === "draft",
    ).length;
    const submittedRequests = requests.filter(
      (r) =>
        r.submissionStatus === "submitted" ||
        r.submissionStatus === "under_review" ||
        r.submissionStatus === "approved",
    ).length;
    const correctionsRequired = requests.filter(
      (r) => r.submissionStatus === "changes_requested",
    ).length;
    return { activeRequests, pendingSubmissions, submittedRequests, correctionsRequired };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (filter === "pending" && r.submissionStatus && r.submissionStatus !== "draft") return false;
      if (
        filter === "submitted" &&
        r.submissionStatus !== "submitted" &&
        r.submissionStatus !== "under_review"
      ) {
        return false;
      }
      if (filter === "corrections" && r.submissionStatus !== "changes_requested") return false;
      if (filter === "approved" && r.submissionStatus !== "approved") return false;

      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.reportingPeriod.toLowerCase().includes(q) ||
        r.metrics.some((m) => m.name.toLowerCase().includes(q))
      );
    });
  }, [requests, filter, search]);

  const upcomingDeadlines = useMemo(
    () =>
      requests
        .filter((r) => r.submissionStatus !== "approved")
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
        .slice(0, 5),
    [requests],
  );

  async function markNotificationRead(id: string) {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    if (!configured) return;
    try {
      const supabase = createClient();
      await supabase.from("notifications").update({ is_read: true }).eq("id", id);
    } catch {
      // Non-blocking
    }
  }

  const summaryCards: {
    key: FilterKey;
    label: string;
    value: number;
    icon: typeof ClipboardList;
    tint: string;
    ink: string;
    helper: string;
  }[] = [
    {
      key: "all",
      label: "Active Requests",
      value: counts.activeRequests,
      icon: ClipboardList,
      tint: "bg-tint-green",
      ink: "text-accent",
      helper: "Assigned data requests",
    },
    {
      key: "pending",
      label: "Pending Submissions",
      value: counts.pendingSubmissions,
      icon: Clock3,
      tint: "bg-tint-blue",
      ink: "text-blue",
      helper: "Not yet submitted",
    },
    {
      key: "submitted",
      label: "Submitted Requests",
      value: counts.submittedRequests,
      icon: FileCheck2,
      tint: "bg-tint-purple",
      ink: "text-purple",
      helper: "Sent or approved",
    },
    {
      key: "corrections",
      label: "Corrections Required",
      value: counts.correctionsRequired,
      icon: AlertTriangle,
      tint: "bg-tint-amber",
      ink: "text-amber",
      helper: "Needs your update",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-ink">Supplier Portal</h1>
          <p className="text-sm text-muted">
            {supplierName} · Assigned sustainability requests from {enterpriseName}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="primary"
            onClick={() => setScanModalOpen(true)}
          >
            <ScanLine size={15} /> Scan Report
          </Button>
          <Link
            href="/supplier/documents"
            className="inline-flex items-center gap-2 rounded-lg border border-line bg-card px-3.5 py-2 text-sm font-medium text-ink hover:bg-surface"
          >
            View Document Library <ArrowRight size={15} />
          </Link>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {summaryCards.map(({ key, label, value, icon: Icon, tint, ink, helper }) => {
          const active = filter === key;
          return (
            <button
              key={label}
              type="button"
              onClick={() => setFilter(key)}
              className={`group rounded-2xl p-4 text-left transition-all hover:shadow-md ${tint} ${
                active ? "ring-2 ring-brand/40" : ""
              }`}
            >
              <div className="flex items-center justify-between">
                <Icon size={20} className={ink} />
                <span className="text-[11px] font-medium text-muted">{helper}</span>
              </div>
              <p className="mt-3 text-2xl font-semibold tabular-nums text-ink">{value}</p>
              <div className="mt-0.5 flex items-center justify-between">
                <p className="text-sm font-medium text-muted">{label}</p>
                <ArrowRight
                  size={15}
                  className={`transition-transform group-hover:translate-x-1 ${ink}`}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Content Grid */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_350px]">
        {/* Assigned Data Requests List */}
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["all", "All"],
                  ["pending", "Pending"],
                  ["corrections", "Corrections Required"],
                  ["submitted", "Submitted"],
                  ["approved", "Approved"],
                ] as [FilterKey, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                    filter === key
                      ? "bg-brand text-white"
                      : "border border-line bg-card text-muted hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search requests or metrics..."
                className="h-9 pl-9 text-xs"
              />
            </div>
          </div>

          {filteredRequests.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No matching data requests"
              description="Requests assigned to your organization by the enterprise team will appear here."
            />
          ) : (
            <div className="space-y-3">
              {filteredRequests.map((req) => {
                const daysLeft = daysUntil(today, req.dueDate);
                const isOverdue =
                  daysLeft < 0 &&
                  req.submissionStatus !== "approved" &&
                  req.submissionStatus !== "submitted" &&
                  req.submissionStatus !== "under_review";

                const actionHref =
                  req.submissionStatus === "changes_requested" && req.submissionId
                    ? `/supplier/submissions/${req.submissionId}/edit`
                    : req.submissionStatus === "submitted" ||
                        req.submissionStatus === "under_review" ||
                        req.submissionStatus === "approved"
                      ? `/supplier/submissions/${req.submissionId}`
                      : `/supplier/requests/${req.requestId}/submit`;

                const actionLabel =
                  req.submissionStatus === "changes_requested"
                    ? "Fix & Resubmit"
                    : req.submissionStatus === "draft"
                      ? "Continue Submission"
                      : req.submissionStatus === "submitted" ||
                          req.submissionStatus === "under_review" ||
                          req.submissionStatus === "approved"
                        ? "View Submission"
                        : "Start Submission";

                return (
                  <div
                    key={req.requestId}
                    className={`rounded-2xl border bg-card p-5 shadow-[0_1px_2px_rgba(7,29,26,0.04)] transition-shadow hover:shadow-md ${
                      req.submissionStatus === "changes_requested"
                        ? "border-amber/50 bg-tint-amber/20"
                        : "border-line"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/supplier/requests/${req.requestId}`}
                            className="text-base font-semibold text-ink hover:text-accent hover:underline"
                          >
                            {req.title}
                          </Link>
                          <SupplierRequestStatusBadge
                            status={isOverdue ? "overdue" : req.supplierRequestStatus}
                          />
                          {req.submissionStatus && <StatusBadge status={req.submissionStatus} />}
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                          <span>Period: {req.reportingPeriod}</span>
                          <span className={isOverdue ? "font-medium text-red" : ""}>
                            Due: {formatDisplayDate(req.dueDate)}
                            {isOverdue
                              ? ` (${Math.abs(daysLeft)}d overdue)`
                              : req.submissionStatus !== "approved" && daysLeft >= 0 && daysLeft <= 7
                                ? ` (${daysLeft}d left)`
                                : ""}
                          </span>
                          <span>From: {req.enterpriseName}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/supplier/requests/${req.requestId}`}
                          className="rounded-lg border border-line bg-card px-3 py-2 text-xs font-medium text-ink hover:bg-surface"
                        >
                          Instructions
                        </Link>
                        {(!req.submissionStatus ||
                          req.submissionStatus === "draft" ||
                          req.submissionStatus === "changes_requested") && (
                          <Link
                            href={`/supplier/requests/${req.requestId}/submit?mode=scan`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-accent/40 bg-mint-soft px-3 py-2 text-xs font-medium text-accent hover:bg-mint"
                          >
                            <ScanLine size={13} /> Scan Report
                          </Link>
                        )}
                        <Link
                          href={actionHref}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium text-white transition-colors ${
                            req.submissionStatus === "changes_requested"
                              ? "bg-amber hover:opacity-90"
                              : req.submissionStatus === "approved" ||
                                  req.submissionStatus === "submitted" ||
                                  req.submissionStatus === "under_review"
                                ? "bg-brand-2 hover:bg-brand"
                                : "bg-brand hover:bg-brand-btn"
                          }`}
                        >
                          {actionLabel} <ArrowRight size={13} />
                        </Link>
                      </div>
                    </div>

                    {/* Required Metrics Pills */}
                    <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
                      <span className="mr-1 text-[11px] font-medium text-muted">
                        Requested metrics:
                      </span>
                      {req.metrics.length === 0 ? (
                        <span className="text-xs text-muted">See request details</span>
                      ) : (
                        req.metrics.map((m) => (
                          <span
                            key={m.id}
                            className="inline-flex items-center gap-1 rounded-md bg-surface px-2 py-1 text-[11px] text-ink"
                          >
                            {m.name}
                            <span className="text-muted">({m.unit})</span>
                            {m.isRequired && (
                              <span className="text-[10px] font-semibold text-accent">*</span>
                            )}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Deadlines, Notifications, Recent Activity */}
        <div className="min-w-0 space-y-5">
          <Card title="Upcoming Deadlines">
            {upcomingDeadlines.length === 0 ? (
              <div className="flex items-center gap-2 text-sm text-muted">
                <CheckCircle2 size={16} className="text-accent" />
                <span>All assigned requests are approved!</span>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {upcomingDeadlines.map((req) => {
                  const daysLeft = daysUntil(today, req.dueDate);
                  const overdue = daysLeft < 0;
                  return (
                    <li
                      key={req.requestId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-line p-3"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/supplier/requests/${req.requestId}`}
                          className="block truncate text-sm font-medium text-ink hover:text-accent"
                        >
                          {req.title}
                        </Link>
                        <p className="text-xs text-muted">{req.reportingPeriod}</p>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium ${
                          overdue
                            ? "bg-tint-red text-red"
                            : daysLeft <= 7
                              ? "bg-tint-amber text-amber"
                              : "bg-surface text-muted"
                        }`}
                      >
                        <CalendarClock size={12} />
                        {overdue ? `${Math.abs(daysLeft)}d late` : formatDisplayDate(req.dueDate)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card title="Notifications">
            {notifications.length === 0 ? (
              <p className="text-sm text-muted">No new notifications.</p>
            ) : (
              <ul className="space-y-2">
                {notifications.slice(0, 5).map((notice) => (
                  <li
                    key={notice.id}
                    className={`rounded-xl border border-line p-3 text-xs ${
                      notice.isRead ? "bg-card" : "bg-mint-soft/45"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2">
                        <Bell
                          size={14}
                          className={`mt-0.5 shrink-0 ${
                            notice.isRead ? "text-muted" : "text-accent"
                          }`}
                        />
                        <div>
                          <p className="font-medium text-ink">{notice.title}</p>
                          {notice.message && (
                            <p className="mt-0.5 text-muted">{notice.message}</p>
                          )}
                        </div>
                      </div>
                      {!notice.isRead && (
                        <button
                          type="button"
                          onClick={() => markNotificationRead(notice.id)}
                          className="shrink-0 text-[11px] font-medium text-accent hover:underline"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                    {notice.link && (
                      <Link
                        href={notice.link}
                        className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-blue hover:underline"
                      >
                        Open <ArrowRight size={11} />
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Recent Activity">
            {activity.length === 0 ? (
              <p className="text-sm text-muted">No submission activity recorded yet.</p>
            ) : (
              <ul className="space-y-3">
                {activity.slice(0, 6).map((ev) => (
                  <li key={ev.id} className="flex items-start gap-2.5 text-xs">
                    <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-mint-soft text-accent">
                      <History size={12} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-ink">{ev.summary}</p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {formatDisplayDate(ev.createdAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {/* Scan Report Request Picker Modal */}
      <Modal
        open={scanModalOpen}
        onClose={() => setScanModalOpen(false)}
        title="Scan Utility Bill or Report"
        description="Choose an open request to scan a PDF or photo and extract metric values."
      >
        {scanEligibleRequests.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-surface p-6 text-center text-sm">
            <p className="font-medium text-ink">No requests available to scan right now</p>
            <p className="mt-1 text-xs text-muted">
              Only requests that are Not Started, Draft, or Changes Requested can be scanned.
              Submitted, Under Review, and Approved requests are locked.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {scanEligibleRequests.map((req) => (
              <button
                key={req.requestId}
                type="button"
                onClick={() => {
                  setScanModalOpen(false);
                  router.push(`/supplier/requests/${req.requestId}/submit?mode=scan`);
                }}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-card p-3.5 text-left transition-colors hover:border-accent hover:bg-mint-soft/30"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{req.title}</span>
                    {req.submissionStatus ? (
                      <StatusBadge status={req.submissionStatus} />
                    ) : (
                      <span className="rounded-md bg-surface px-2 py-0.5 text-[11px] font-medium text-muted">
                        Not Started
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {req.reportingPeriod} · Due {formatDisplayDate(req.dueDate)}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-white">
                  <ScanLine size={13} /> Scan <ArrowRight size={12} />
                </span>
              </button>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
