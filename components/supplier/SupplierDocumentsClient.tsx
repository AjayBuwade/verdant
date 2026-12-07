"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Download, ExternalLink, Eye, FileText, Search } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/FormField";
import { DEMO_SUPPLIER_ID, getAllDemoSubmissionsForSupplier } from "@/lib/supplier/demo-store";
import type { PortalDocument } from "@/lib/supplier/portal-types";
import { formatDisplayDate } from "@/lib/utils";
import {
  DocumentPreviewModal,
  formatFileSize,
  triggerDocumentDownload,
} from "./DocumentPreviewModal";

export function SupplierDocumentsClient({
  configured,
  initialDocuments,
}: {
  configured: boolean;
  initialDocuments: PortalDocument[];
}) {
  const [documents, setDocuments] = useState<PortalDocument[]>(initialDocuments);
  const [search, setSearch] = useState("");
  const [periodFilter, setPeriodFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [previewDoc, setPreviewDoc] = useState<PortalDocument | null>(null);

  useEffect(() => {
    if (configured) return;
    const docs = getAllDemoSubmissionsForSupplier(DEMO_SUPPLIER_ID)
      .flatMap((s) => s.documents)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (docs.length > 0) setDocuments(docs);
  }, [configured]);

  const periodOptions = useMemo(
    () => Array.from(new Set(documents.map((d) => d.reportingPeriod).filter(Boolean))),
    [documents],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((d) => {
      if (periodFilter !== "all" && d.reportingPeriod !== periodFilter) return false;
      if (typeFilter === "pdf" && !d.name.toLowerCase().endsWith(".pdf") && d.mimeType !== "application/pdf") {
        return false;
      }
      if (typeFilter === "image" && !d.mimeType?.startsWith("image/") && !/\.(png|jpe?g)$/i.test(d.name)) {
        return false;
      }
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.requestTitle.toLowerCase().includes(q) ||
        (d.metricName ?? d.documentType).toLowerCase().includes(q)
      );
    });
  }, [documents, search, periodFilter, typeFilter]);

  const columns: DataTableColumn<PortalDocument>[] = [
    {
      id: "name",
      header: "Document Name",
      accessorFn: (row) => row.name,
      cell: ({ row }) => (
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface text-accent">
            <FileText size={15} />
          </span>
          <div>
            <p className="font-medium text-ink">{row.original.name}</p>
            <p className="text-[11px] text-muted">{formatFileSize(row.original.fileSize)}</p>
          </div>
        </div>
      ),
    },
    {
      id: "type",
      header: "File Type",
      accessorFn: (row) => row.mimeType ?? row.name.split(".").pop() ?? "file",
      cell: ({ row }) => (
        <span className="rounded-md bg-surface px-2 py-1 text-xs font-medium uppercase text-muted">
          {row.original.name.split(".").pop() ?? "doc"}
        </span>
      ),
    },
    {
      id: "request",
      header: "Related Request",
      accessorFn: (row) => row.requestTitle,
      cell: ({ row }) => <span className="text-sm text-ink">{row.original.requestTitle}</span>,
    },
    {
      id: "metric",
      header: "Related Metric",
      accessorFn: (row) => row.metricName ?? row.documentType,
      cell: ({ row }) => (
        <span className="text-xs font-medium text-muted">
          {row.original.metricName ?? row.original.documentType}
        </span>
      ),
    },
    {
      id: "period",
      header: "Reporting Period",
      accessorFn: (row) => row.reportingPeriod,
      cell: ({ row }) => <span className="text-xs text-muted">{row.original.reportingPeriod}</span>,
    },
    {
      id: "uploaded",
      header: "Upload Date",
      accessorFn: (row) => row.createdAt,
      cell: ({ row }) => (
        <span className="text-xs text-muted">{formatDisplayDate(row.original.createdAt)}</span>
      ),
    },
    {
      id: "actions",
      header: "Actions",
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPreviewDoc(row.original)}
            className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface"
          >
            <Eye size={13} /> Preview
          </button>
          <button
            type="button"
            onClick={() => triggerDocumentDownload(row.original)}
            className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface"
          >
            <Download size={13} /> Download
          </button>
          {row.original.submissionId && (
            <Link
              href={`/supplier/submissions/${row.original.submissionId}`}
              className="inline-flex items-center gap-1 rounded-lg bg-mint-soft px-2.5 py-1 text-xs font-medium text-accent hover:bg-mint"
            >
              Submission <ExternalLink size={12} />
            </Link>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-ink">Document Library</h1>
        <p className="text-sm text-muted">
          Centralized repository of supporting utility bills, fuel receipts, and evidence uploaded
          by your organization.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-card p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by file name, request, or metric..."
            className="pl-9"
          />
        </div>
        <div className="w-44">
          <Select value={periodFilter} onChange={(e) => setPeriodFilter(e.target.value)}>
            <option value="all">All Reporting Periods</option>
            {periodOptions.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-36">
          <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="all">All File Types</option>
            <option value="pdf">PDF</option>
            <option value="image">Images</option>
          </Select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No uploaded documents found"
          description="Supporting documents uploaded during data submissions will appear here."
          action={
            <Link
              href="/supplier/dashboard"
              className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-btn"
            >
              Go to Assigned Requests
            </Link>
          }
        />
      ) : (
        <DataTable data={filtered} columns={columns} getRowId={(r) => r.id} />
      )}

      <DocumentPreviewModal document={previewDoc} onClose={() => setPreviewDoc(null)} />
    </div>
  );
}
