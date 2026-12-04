"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Archive, ClipboardList, Eye, Pencil, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/FormField";
import { Pagination } from "@/components/ui/Pagination";
import { RequestStatusBadge } from "@/components/ui/StatusBadge";
import { createClient } from "@/lib/supabase/client";
import { formatDisplayDate } from "@/lib/utils";
import type { RequestStatus } from "@/types/database";

export interface DirectoryRequestRow {
  id: string;
  title: string;
  reportingPeriod: string;
  createdAt: string;
  dueDate: string;
  status: RequestStatus;
  supplierCount: number;
  submittedCount: number;
  completionRate: number;
  isOverdue: boolean;
}

type StatusFilter = "all" | RequestStatus | "overdue";

const STATUS_TABS: { key: StatusFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "draft", label: "Draft" },
  { key: "active", label: "Active" },
  { key: "completed", label: "Completed" },
  { key: "archived", label: "Archived" },
  { key: "overdue", label: "Overdue" },
];

const PAGE_SIZE = 10;

export function RequestsDirectoryClient({
  configured,
  canManage,
  initialRequests,
  initialStatusFilter,
  initialPeriodFilter,
}: {
  configured: boolean;
  canManage: boolean;
  initialRequests: DirectoryRequestRow[];
  initialStatusFilter: string;
  initialPeriodFilter: string;
}) {
  const [requests, setRequests] = useState<DirectoryRequestRow[]>(initialRequests);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() => {
    const valid: StatusFilter[] = ["all", "draft", "active", "completed", "archived", "overdue"];
    return valid.includes(initialStatusFilter as StatusFilter)
      ? (initialStatusFilter as StatusFilter)
      : "all";
  });
  const [periodFilter, setPeriodFilter] = useState<string>(() =>
    initialPeriodFilter && initialPeriodFilter !== "All Periods" ? initialPeriodFilter : "all",
  );
  const [page, setPage] = useState(1);

  const [archiveTarget, setArchiveTarget] = useState<DirectoryRequestRow | null>(null);
  const [archiving, setArchiving] = useState(false);

  const periods = useMemo(
    () => Array.from(new Set(requests.map((r) => r.reportingPeriod).filter(Boolean))),
    [requests],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (periodFilter !== "all" && r.reportingPeriod !== periodFilter) return false;
      if (statusFilter === "overdue") {
        if (!r.isOverdue) return false;
      } else if (statusFilter !== "all" && r.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.reportingPeriod.toLowerCase().includes(q)
      );
    });
  }, [requests, search, statusFilter, periodFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage],
  );

  async function confirmArchive() {
    if (!archiveTarget) return;
    if (!configured) {
      toast.info("Connect Supabase in .env.local to archive requests.");
      setArchiveTarget(null);
      return;
    }

    setArchiving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("data_requests")
        .update({ status: "archived" })
        .eq("id", archiveTarget.id);

      if (error) {
        toast.error(error.message);
        return;
      }

      setRequests((prev) =>
        prev.map((r) =>
          r.id === archiveTarget.id ? { ...r, status: "archived", isOverdue: false } : r,
        ),
      );
      toast.success(`Archived "${archiveTarget.title}".`);
      setArchiveTarget(null);
    } finally {
      setArchiving(false);
    }
  }

  const columns: DataTableColumn<DirectoryRequestRow>[] = useMemo(
    () => [
      {
        accessorKey: "title",
        header: "Request Title",
        cell: ({ row }) => (
          <Link
            href={`/requests/${row.original.id}`}
            className="font-medium text-ink hover:text-accent hover:underline"
          >
            {row.original.title}
          </Link>
        ),
      },
      {
        accessorKey: "reportingPeriod",
        header: "Reporting Period",
        cell: ({ row }) => <span className="text-muted">{row.original.reportingPeriod}</span>,
      },
      {
        accessorKey: "createdAt",
        header: "Created Date",
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-muted">{formatDisplayDate(row.original.createdAt)}</span>
        ),
      },
      {
        accessorKey: "dueDate",
        header: "Due Date",
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-muted">{formatDisplayDate(row.original.dueDate)}</span>
        ),
      },
      {
        accessorKey: "supplierCount",
        header: "Suppliers",
        cell: ({ row }) => (
          <span className="font-medium tabular-nums text-ink">{row.original.supplierCount}</span>
        ),
      },
      {
        accessorKey: "completionRate",
        header: "Completion Rate",
        cell: ({ row }) => (
          <div className="flex min-w-28 items-center gap-2">
            <div className="h-2 w-16 overflow-hidden rounded-full bg-surface">
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${row.original.completionRate}%` }}
              />
            </div>
            <span className="text-xs font-medium tabular-nums text-muted">
              {row.original.completionRate}% ({row.original.submittedCount}/{row.original.supplierCount})
            </span>
          </div>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => (
          <RequestStatusBadge status={row.original.status} overdue={row.original.isOverdue} />
        ),
      },
      {
        id: "actions",
        enableSorting: false,
        header: "Actions",
        cell: ({ row }) => (
          <div className="flex items-center gap-1">
            <Link
              href={`/requests/${row.original.id}`}
              title="View Request"
              aria-label={`View ${row.original.title}`}
              className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface hover:text-ink"
            >
              <Eye size={15} />
            </Link>
            {canManage && row.original.status === "draft" && (
              <Link
                href={`/requests/new?draftId=${row.original.id}`}
                title="Edit Draft"
                aria-label={`Edit draft ${row.original.title}`}
                className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface hover:text-ink"
              >
                <Pencil size={15} />
              </Link>
            )}
            {canManage && row.original.status !== "archived" && (
              <button
                type="button"
                title="Archive Request"
                aria-label={`Archive ${row.original.title}`}
                onClick={() => setArchiveTarget(row.original)}
                className="grid size-8 place-items-center rounded-lg text-muted hover:bg-tint-amber hover:text-amber"
              >
                <Archive size={15} />
              </button>
            )}
          </div>
        ),
      },
    ],
    [canManage],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-ink">Data Requests</h1>
          <p className="text-sm text-muted">
            Create, monitor, and manage supplier sustainability data requests.
          </p>
        </div>

        {canManage && (
          <Link
            href="/requests/new"
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-btn"
          >
            <Plus size={15} /> Create Request
          </Link>
        )}
      </div>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 rounded-xl border border-line bg-card p-1">
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.key);
                  setPage(1);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  active ? "bg-mint text-brand" : "text-muted hover:bg-surface hover:text-ink"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Search & Period Filter */}
      <div className="grid gap-3 rounded-2xl border border-line bg-card p-4 sm:grid-cols-[1fr_220px]">
        <div className="relative">
          <Search size={15} className="absolute left-3 top-3 text-muted" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search data requests by title or period..."
            aria-label="Search data requests"
            className="pl-9"
          />
        </div>
        <Select
          aria-label="Filter by reporting period"
          value={periodFilter}
          onChange={(e) => {
            setPeriodFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All Periods</option>
          {periods.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </Select>
      </div>

      <DataTable
        data={paginated}
        columns={columns}
        getRowId={(row) => row.id}
        emptyState={
          <EmptyState
            icon={ClipboardList}
            title={requests.length === 0 ? "No data requests yet" : "No matching data requests"}
            description={
              requests.length === 0
                ? "Create your first data request to collect environmental metrics from suppliers."
                : "Try adjusting your status tab, reporting period, or search filter."
            }
            action={
              canManage && requests.length === 0 ? (
                <Link
                  href="/requests/new"
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-btn"
                >
                  <Plus size={15} /> Create Request
                </Link>
              ) : undefined
            }
          />
        }
      />

      <Pagination
        page={safePage}
        totalPages={totalPages}
        totalItems={filtered.length}
        pageSize={PAGE_SIZE}
        onPageChange={setPage}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => void confirmArchive()}
        loading={archiving}
        title="Archive Data Request"
        description={`Archive "${archiveTarget?.title ?? ""}"? Archived requests remain readable for historical records.`}
        confirmLabel="Archive"
      />
    </div>
  );
}
