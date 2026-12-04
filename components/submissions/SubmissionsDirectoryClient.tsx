"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ExternalLink, FileCheck2, Search } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/FormField";
import { Pagination } from "@/components/ui/Pagination";
import StatusBadge from "@/components/ui/StatusBadge";
import { formatDisplayDate } from "@/lib/utils";
import type { SubmissionStatus } from "@/types/database";

export interface DirectorySubmissionRow {
  id: string;
  supplierId: string;
  supplierName: string;
  supplierCode: string;
  requestId: string;
  requestTitle: string;
  reportingPeriod: string;
  submittedDate: string;
  status: SubmissionStatus;
  reviewerName: string | null;
}

type StatusTab = "all" | "awaiting_review" | "approved" | "changes_requested" | "draft";

const TABS: { key: StatusTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "awaiting_review", label: "Awaiting Review" },
  { key: "approved", label: "Approved" },
  { key: "changes_requested", label: "Changes Requested" },
  { key: "draft", label: "Drafts" },
];

const PAGE_SIZE = 10;

export function SubmissionsDirectoryClient({
  initialSubmissions,
  initialStatusFilter,
  initialPeriodFilter,
}: {
  initialSubmissions: DirectorySubmissionRow[];
  initialStatusFilter: string;
  initialPeriodFilter: string;
}) {
  const [statusTab, setStatusTab] = useState<StatusTab>(() => {
    const valid: StatusTab[] = ["all", "awaiting_review", "approved", "changes_requested", "draft"];
    return valid.includes(initialStatusFilter as StatusTab)
      ? (initialStatusFilter as StatusTab)
      : "all";
  });
  const [search, setSearch] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("all");
  const [requestFilter, setRequestFilter] = useState("all");
  const [periodFilter, setPeriodFilter] = useState<string>(() =>
    initialPeriodFilter && initialPeriodFilter !== "All Periods" ? initialPeriodFilter : "all",
  );
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);

  const supplierOptions = useMemo(
    () =>
      Array.from(
        new Map(initialSubmissions.map((s) => [s.supplierId, s.supplierName])).entries(),
      ).sort((a, b) => a[1].localeCompare(b[1])),
    [initialSubmissions],
  );

  const requestOptions = useMemo(
    () =>
      Array.from(
        new Map(initialSubmissions.map((s) => [s.requestId, s.requestTitle])).entries(),
      ).sort((a, b) => a[1].localeCompare(b[1])),
    [initialSubmissions],
  );

  const periodOptions = useMemo(
    () => Array.from(new Set(initialSubmissions.map((s) => s.reportingPeriod).filter(Boolean))),
    [initialSubmissions],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialSubmissions.filter((s) => {
      if (statusTab === "awaiting_review") {
        if (s.status !== "submitted" && s.status !== "under_review") return false;
      } else if (statusTab !== "all" && s.status !== statusTab) {
        return false;
      }

      if (supplierFilter !== "all" && s.supplierId !== supplierFilter) return false;
      if (requestFilter !== "all" && s.requestId !== requestFilter) return false;
      if (periodFilter !== "all" && s.reportingPeriod !== periodFilter) return false;
      if (dateFrom && s.submittedDate < dateFrom) return false;
      if (dateTo && s.submittedDate > dateTo) return false;

      if (!q) return true;
      return (
        s.supplierName.toLowerCase().includes(q) ||
        s.supplierCode.toLowerCase().includes(q) ||
        s.requestTitle.toLowerCase().includes(q) ||
        s.reportingPeriod.toLowerCase().includes(q)
      );
    });
  }, [
    initialSubmissions,
    statusTab,
    supplierFilter,
    requestFilter,
    periodFilter,
    dateFrom,
    dateTo,
    search,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage],
  );

  const columns: DataTableColumn<DirectorySubmissionRow>[] = useMemo(
    () => [
      {
        accessorKey: "supplierName",
        header: "Supplier",
        cell: ({ row }) => (
          <div>
            <Link
              href={`/suppliers/${row.original.supplierId}`}
              className="font-medium text-ink hover:text-accent hover:underline"
            >
              {row.original.supplierName}
            </Link>
            <p className="font-mono text-xs text-muted">{row.original.supplierCode}</p>
          </div>
        ),
      },
      {
        accessorKey: "requestTitle",
        header: "Request",
        cell: ({ row }) => (
          <Link href={`/requests/${row.original.requestId}`} className="text-ink hover:underline">
            {row.original.requestTitle}
          </Link>
        ),
      },
      {
        accessorKey: "reportingPeriod",
        header: "Reporting Period",
        cell: ({ row }) => <span className="text-muted">{row.original.reportingPeriod}</span>,
      },
      {
        accessorKey: "submittedDate",
        header: "Submitted Date",
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-muted">
            {formatDisplayDate(row.original.submittedDate)}
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
      {
        accessorKey: "reviewerName",
        header: "Reviewer",
        cell: ({ row }) => <span className="text-muted">{row.original.reviewerName || "Unassigned"}</span>,
      },
      {
        id: "actions",
        enableSorting: false,
        header: "Actions",
        cell: ({ row }) => (
          <Link
            href={`/submissions/${row.original.id}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface"
          >
            Review <ExternalLink size={12} />
          </Link>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-ink">Submissions</h1>
        <p className="text-sm text-muted">
          Monitor supplier submissions and open them in the Submission Review Workflow.
        </p>
      </div>

      {/* Status Tabs */}
      <div className="flex flex-wrap gap-1 rounded-xl border border-line bg-card p-1 w-fit">
        {TABS.map((tab) => {
          const active = statusTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setStatusTab(tab.key);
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

      {/* Filters */}
      <div className="grid gap-3 rounded-2xl border border-line bg-card p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search size={15} className="absolute left-3 top-3 text-muted" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search supplier or request..."
            aria-label="Search submissions"
            className="pl-9"
          />
        </div>

        <Select
          aria-label="Filter by supplier"
          value={supplierFilter}
          onChange={(e) => {
            setSupplierFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All Suppliers</option>
          {supplierOptions.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>

        <Select
          aria-label="Filter by request"
          value={requestFilter}
          onChange={(e) => {
            setRequestFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All Requests</option>
          {requestOptions.map(([id, title]) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </Select>

        <Select
          aria-label="Filter by reporting period"
          value={periodFilter}
          onChange={(e) => {
            setPeriodFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All Periods</option>
          {periodOptions.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </Select>

        <div className="flex items-center gap-2">
          <Input
            type="date"
            aria-label="Submission date from"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            title="From date"
          />
          <Input
            type="date"
            aria-label="Submission date to"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            title="To date"
          />
        </div>
      </div>

      <DataTable
        data={paginated}
        columns={columns}
        getRowId={(row) => row.id}
        emptyState={
          <EmptyState
            icon={FileCheck2}
            title={
              initialSubmissions.length === 0
                ? "No submissions received yet"
                : "No matching submissions"
            }
            description={
              initialSubmissions.length === 0
                ? "Supplier submissions will appear here once suppliers start responding to data requests."
                : "Try adjusting your status tab or filters."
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
    </div>
  );
}
