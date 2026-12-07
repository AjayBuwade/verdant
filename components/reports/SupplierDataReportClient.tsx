"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Download, Search, Table2 } from "lucide-react";
import { CsvExportModal } from "@/components/reports/CsvExportModal";
import { Button } from "@/components/ui/Button";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/FormField";
import { Pagination } from "@/components/ui/Pagination";
import { VerificationStatusBadge } from "@/components/ui/StatusBadge";
import type { ApprovedSupplierReportRow, ReportsDataset } from "@/lib/calculations/reports-server";

const PAGE_SIZE = 10;

function formatNum(val: number | null, unit: string): string {
  if (val === null) return "—";
  return `${val.toLocaleString()} ${unit}`;
}

export function SupplierDataReportClient({ dataset }: { dataset: ReportsDataset }) {
  const { rows } = dataset;

  const [search, setSearch] = useState("");
  const [periodFilter, setPeriodFilter] = useState("all");
  const [supplierFilter, setSupplierFilter] = useState("all");
  const [industryFilter, setIndustryFilter] = useState("all");
  const [verificationFilter, setVerificationFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [exportOpen, setExportOpen] = useState(false);

  const periods = useMemo(
    () => Array.from(new Set(rows.map((r) => r.reportingPeriod).filter(Boolean))),
    [rows],
  );
  const suppliers = useMemo(
    () =>
      Array.from(new Map(rows.map((r) => [r.supplierId, r.supplierName])).entries()).sort((a, b) =>
        a[1].localeCompare(b[1]),
      ),
    [rows],
  );
  const industries = useMemo(
    () => Array.from(new Set(rows.map((r) => r.industry).filter(Boolean))).sort(),
    [rows],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (periodFilter !== "all" && r.reportingPeriod !== periodFilter) return false;
      if (supplierFilter !== "all" && r.supplierId !== supplierFilter) return false;
      if (industryFilter !== "all" && r.industry !== industryFilter) return false;
      if (verificationFilter !== "all" && r.verificationStatus !== verificationFilter) return false;
      if (!q) return true;
      return (
        r.supplierName.toLowerCase().includes(q) ||
        r.supplierCode.toLowerCase().includes(q) ||
        r.reportingPeriod.toLowerCase().includes(q)
      );
    });
  }, [rows, search, periodFilter, supplierFilter, industryFilter, verificationFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage],
  );

  const columns: DataTableColumn<ApprovedSupplierReportRow>[] = useMemo(
    () => [
      {
        accessorKey: "supplierName",
        header: "Supplier Name",
        cell: ({ row }) => (
          <Link
            href={`/suppliers/${row.original.supplierId}`}
            className="font-medium text-ink hover:text-accent hover:underline"
          >
            {row.original.supplierName}
          </Link>
        ),
      },
      {
        accessorKey: "reportingPeriod",
        header: "Reporting Period",
        cell: ({ row }) => <span className="text-muted">{row.original.reportingPeriod}</span>,
      },
      {
        accessorKey: "electricityKwh",
        header: "Electricity Consumption",
        cell: ({ row }) => (
          <span className="tabular-nums text-ink">{formatNum(row.original.electricityKwh, "kWh")}</span>
        ),
      },
      {
        accessorKey: "dieselLitres",
        header: "Diesel Consumption",
        cell: ({ row }) => (
          <span className="tabular-nums text-ink">{formatNum(row.original.dieselLitres, "L")}</span>
        ),
      },
      {
        accessorKey: "petrolLitres",
        header: "Petrol Consumption",
        cell: ({ row }) => (
          <span className="tabular-nums text-ink">{formatNum(row.original.petrolLitres, "L")}</span>
        ),
      },
      {
        accessorKey: "lpgKg",
        header: "LPG Consumption",
        cell: ({ row }) => (
          <span className="tabular-nums text-ink">{formatNum(row.original.lpgKg, "kg")}</span>
        ),
      },
      {
        accessorKey: "waterM3",
        header: "Water Consumption",
        cell: ({ row }) => (
          <span className="tabular-nums text-ink">{formatNum(row.original.waterM3, "m³")}</span>
        ),
      },
      {
        accessorKey: "wasteKg",
        header: "Waste Generated",
        cell: ({ row }) => <span className="tabular-nums text-ink">{row.original.wasteDisplay}</span>,
      },
      {
        accessorKey: "verificationStatus",
        header: "Verification Status",
        cell: ({ row }) => <VerificationStatusBadge status={row.original.verificationStatus} />,
      },
    ],
    [],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-ink">Approved Supplier Environmental Data</h1>
          <p className="text-sm text-muted">
            Verified and approved environmental figures across reporting periods with explicit units.
          </p>
        </div>
        <Button type="button" onClick={() => setExportOpen(true)} disabled={rows.length === 0}>
          <Download size={15} /> Export CSV
        </Button>
      </div>

      {/* Sub-navigation */}
      <div className="flex w-fit gap-1 rounded-xl border border-line bg-card p-1">
        <Link
          href="/reports"
          className="rounded-lg px-3.5 py-1.5 text-xs font-medium text-muted hover:bg-surface hover:text-ink"
        >
          Analytics Overview
        </Link>
        <Link
          href="/reports/supplier-data"
          className="rounded-lg bg-mint px-3.5 py-1.5 text-xs font-semibold text-brand"
        >
          Supplier Data Table
        </Link>
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-2xl border border-line bg-card p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative">
          <Search size={15} className="absolute left-3 top-3 text-muted" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search supplier or period..."
            aria-label="Search supplier data"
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
        <Select
          aria-label="Filter by supplier"
          value={supplierFilter}
          onChange={(e) => {
            setSupplierFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All Suppliers</option>
          {suppliers.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filter by industry"
          value={industryFilter}
          onChange={(e) => {
            setIndustryFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All Industries</option>
          {industries.map((ind) => (
            <option key={ind} value={ind}>
              {ind}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filter by verification status"
          value={verificationFilter}
          onChange={(e) => {
            setVerificationFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All Verification Statuses</option>
          <option value="verified">Verified</option>
          <option value="unverified">Unverified</option>
          <option value="pending">Pending</option>
          <option value="flagged">Flagged</option>
        </Select>
      </div>

      <DataTable
        data={paginated}
        columns={columns}
        getRowId={(row) => row.id}
        emptyState={
          <EmptyState
            icon={Table2}
            title="No approved supplier data available"
            description="Only submissions with an Approved status appear in this environmental dataset."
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

      <CsvExportModal open={exportOpen} onClose={() => setExportOpen(false)} rows={rows} />
    </div>
  );
}
