"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { RowSelectionState } from "@tanstack/react-table";
import {
  Building2,
  Eye,
  Mail,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { AddSupplierModal } from "@/components/suppliers/AddSupplierModal";
import { CsvImportModal } from "@/components/suppliers/CsvImportModal";
import { SupplierInviteLinkModal } from "@/components/suppliers/SupplierInviteLinkModal";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Select } from "@/components/ui/FormField";
import { Pagination } from "@/components/ui/Pagination";
import { createClient } from "@/lib/supabase/client";
import { triggerEmailNotification } from "@/lib/email/client";
import type { SupplierRow } from "@/types/database";

export interface DirectorySupplier extends SupplierRow {
  activeRequestsCount: number;
  totalAssignedCount: number;
  approvedCount: number;
}

const PAGE_SIZE = 10;

const STATUS_BADGE_MAP: Record<SupplierRow["status"], { label: string; cls: string }> = {
  active: { label: "Active", cls: "bg-tint-green text-accent" },
  invited: { label: "Invited", cls: "bg-tint-blue text-blue" },
  inactive: { label: "Inactive", cls: "bg-surface text-muted" },
};

function toDirectoryRow(row: SupplierRow): DirectorySupplier {
  return {
    ...row,
    activeRequestsCount: 0,
    totalAssignedCount: 0,
    approvedCount: 0,
  };
}

export function SuppliersDirectoryClient({
  configured,
  organizationId,
  userId,
  canManage,
  initialSuppliers,
}: {
  configured: boolean;
  organizationId: string;
  userId: string | null;
  canManage: boolean;
  initialSuppliers: DirectorySupplier[];
}) {
  const [suppliers, setSuppliers] = useState<DirectorySupplier[]>(initialSuppliers);
  const [search, setSearch] = useState("");
  const [industryFilter, setIndustryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<SupplierRow | null>(null);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [activationUrl, setActivationUrl] = useState<string | null>(null);

  const [deleteTargetIds, setDeleteTargetIds] = useState<string[] | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const industries = useMemo(
    () =>
      Array.from(
        new Set(suppliers.map((s) => s.industry).filter((i): i is string => Boolean(i))),
      ).sort(),
    [suppliers],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (industryFilter !== "all" && s.industry !== industryFilter) return false;
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (!q) return true;
      return [s.name, s.code, s.contact_email, s.city, s.country, s.industry]
        .filter(Boolean)
        .some((val) => val!.toLowerCase().includes(q));
    });
  }, [suppliers, search, industryFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage],
  );

  const selectedIds = useMemo(
    () => Object.keys(rowSelection).filter((id) => rowSelection[id]),
    [rowSelection],
  );

  async function sendSupplierInvite(supplier: DirectorySupplier) {
    if (!configured) {
      toast.info("Connect Supabase in .env.local to send invitations.");
      return;
    }
    if (!supplier.contact_email) {
      toast.error(`${supplier.name} has no contact email configured.`);
      return;
    }

    const res = await fetch("/api/suppliers/provision-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        supplierId: supplier.id,
        email: supplier.contact_email,
      }),
    });

    const result = (await res.json().catch(() => ({}))) as {
      emailed?: boolean;
      activationUrl?: string;
      error?: string;
    };

    if (!res.ok) {
      toast.error(result.error || "Failed to create supplier invitation.");
      return;
    }

    setSuppliers((prev) =>
      prev.map((row) => (row.id === supplier.id ? { ...row, status: "invited" } : row)),
    );

    if (result.activationUrl) {
      setActivationUrl(result.activationUrl);
    }
    toast.success(
      result.emailed
        ? `Invitation emailed to ${supplier.contact_email}.`
        : `Invitation ready for ${supplier.contact_email}.`,
    );
  }

  async function handleBulkStatus(nextStatus: SupplierRow["status"]) {
    if (!configured || selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("suppliers")
        .update({ status: nextStatus })
        .in("id", selectedIds);

      if (error) {
        toast.error(error.message);
        return;
      }

      const idSet = new Set(selectedIds);
      setSuppliers((prev) =>
        prev.map((row) => (idSet.has(row.id) ? { ...row, status: nextStatus } : row)),
      );
      setRowSelection({});
      toast.success(`Updated ${selectedIds.length} supplier(s) to ${nextStatus}.`);
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleBulkInvite() {
    if (!configured || selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const selected = suppliers.filter((s) => selectedIds.includes(s.id));
      const withEmail = selected.filter((s) => Boolean(s.contact_email));
      if (withEmail.length === 0) {
        toast.error("None of the selected suppliers have a contact email.");
        return;
      }

      const supabase = createClient();
      const { error } = await supabase.from("team_invitations").upsert(
        withEmail.map((s) => ({
          organization_id: organizationId,
          email: s.contact_email!.toLowerCase(),
          role: "supplier" as const,
          supplier_id: s.id,
          status: "pending" as const,
          invited_by: userId,
        })),
        { onConflict: "organization_id,email" },
      );

      if (error) {
        toast.error(error.message);
        return;
      }

      const invitedIds = withEmail.map((s) => s.id);
      await supabase
        .from("suppliers")
        .update({ status: "invited", invited_at: new Date().toISOString() })
        .in("id", invitedIds);

      const idSet = new Set(invitedIds);
      setSuppliers((prev) =>
        prev.map((row) => (idSet.has(row.id) ? { ...row, status: "invited" } : row)),
      );
      setRowSelection({});
      const emailRes = await triggerEmailNotification({
        kind: "supplier_invite",
        recipients: withEmail.map((s) => s.contact_email!),
      });
      toast.success(
        emailRes.sent
          ? `Emailed invitations to ${withEmail.length} supplier(s).`
          : `Sent invitations to ${withEmail.length} supplier(s).`,
      );
    } finally {
      setBulkBusy(false);
    }
  }

  async function confirmDeleteSuppliers() {
    if (!deleteTargetIds || deleteTargetIds.length === 0) return;
    if (!configured) {
      toast.info("Connect Supabase in .env.local to delete suppliers.");
      setDeleteTargetIds(null);
      return;
    }

    setBulkBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("suppliers").delete().in("id", deleteTargetIds);
      if (error) {
        toast.error(error.message);
        return;
      }

      const idSet = new Set(deleteTargetIds);
      setSuppliers((prev) => prev.filter((s) => !idSet.has(s.id)));
      setRowSelection({});
      toast.success(`Deleted ${deleteTargetIds.length} supplier(s).`);
      setDeleteTargetIds(null);
    } finally {
      setBulkBusy(false);
    }
  }

  const columns: DataTableColumn<DirectorySupplier>[] = useMemo(() => {
    const base: DataTableColumn<DirectorySupplier>[] = [];

    if (canManage) {
      base.push({
        id: "select",
        enableSorting: false,
        header: ({ table }) => (
          <input
            type="checkbox"
            aria-label="Select all on page"
            checked={table.getIsAllPageRowsSelected()}
            onChange={table.getToggleAllPageRowsSelectedHandler()}
            className="size-4 rounded border-line accent-brand"
          />
        ),
        cell: ({ row }) => (
          <input
            type="checkbox"
            aria-label={`Select ${row.original.name}`}
            checked={row.getIsSelected()}
            onChange={row.getToggleSelectedHandler()}
            className="size-4 rounded border-line accent-brand"
          />
        ),
      });
    }

    base.push(
      {
        accessorKey: "name",
        header: "Supplier Name",
        cell: ({ row }) => (
          <Link href={`/suppliers/${row.original.id}`} className="font-medium text-ink hover:text-accent hover:underline">
            {row.original.name}
          </Link>
        ),
      },
      {
        accessorKey: "code",
        header: "Supplier Code",
        cell: ({ row }) => (
          <span className="rounded bg-surface px-2 py-0.5 font-mono text-xs text-muted">
            {row.original.code}
          </span>
        ),
      },
      {
        accessorKey: "industry",
        header: "Industry",
        cell: ({ row }) => <span className="text-muted">{row.original.industry || "—"}</span>,
      },
      {
        id: "location",
        accessorFn: (row) => [row.city, row.country].filter(Boolean).join(", "),
        header: "Location",
        cell: ({ row }) => {
          const loc = [row.original.city, row.original.country].filter(Boolean).join(", ");
          return <span className="text-muted">{loc || "—"}</span>;
        },
      },
      {
        accessorKey: "contact_email",
        header: "Contact Email",
        cell: ({ row }) => <span className="text-muted">{row.original.contact_email || "—"}</span>,
      },
      {
        accessorKey: "activeRequestsCount",
        header: "Active Requests",
        cell: ({ row }) => (
          <span className="inline-flex min-w-7 items-center justify-center rounded-md bg-surface px-2 py-0.5 text-xs font-semibold tabular-nums text-ink">
            {row.original.activeRequestsCount}
          </span>
        ),
      },
      {
        id: "completionStatus",
        accessorFn: (row) => `${row.status}-${row.approvedCount}-${row.totalAssignedCount}`,
        header: "Completion Status",
        cell: ({ row }) => {
          const badge = STATUS_BADGE_MAP[row.original.status];
          return (
            <div className="flex items-center gap-2">
              <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${badge.cls}`}>{badge.label}</span>
              {row.original.totalAssignedCount > 0 && (
                <span className="text-xs text-muted tabular-nums">
                  {row.original.approvedCount}/{row.original.totalAssignedCount} approved
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: "actions",
        enableSorting: false,
        header: "Actions",
        cell: ({ row }) => (
          <div className="flex items-center gap-1">
            <Link
              href={`/suppliers/${row.original.id}`}
              title="View profile"
              aria-label={`View ${row.original.name}`}
              className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface hover:text-ink"
            >
              <Eye size={15} />
            </Link>
            {canManage && (
              <>
                <button
                  type="button"
                  title="Edit supplier"
                  aria-label={`Edit ${row.original.name}`}
                  onClick={() => {
                    setEditingSupplier(row.original);
                    setAddModalOpen(true);
                  }}
                  className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface hover:text-ink"
                >
                  <Pencil size={15} />
                </button>
                <button
                  type="button"
                  title="Send portal invite"
                  aria-label={`Invite ${row.original.name}`}
                  onClick={() => void sendSupplierInvite(row.original)}
                  className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface hover:text-accent"
                >
                  <Mail size={15} />
                </button>
                <button
                  type="button"
                  title="Delete supplier"
                  aria-label={`Delete ${row.original.name}`}
                  onClick={() => setDeleteTargetIds([row.original.id])}
                  className="grid size-8 place-items-center rounded-lg text-muted hover:bg-tint-red hover:text-red"
                >
                  <Trash2 size={15} />
                </button>
              </>
            )}
          </div>
        ),
      },
    );

    return base;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManage, configured, organizationId, userId]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-ink">Suppliers</h1>
          <p className="text-sm text-muted">
            Manage supplier organizations, contact details, and onboarding status.
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={!configured}
              onClick={() => {
                if (!organizationId) {
                  toast.error("Your profile is missing an organization link. Please run SQL migrations or sign up again.");
                  return;
                }
                setCsvModalOpen(true);
              }}
            >
              <Upload size={15} /> Import CSV
            </Button>
            <Button
              type="button"
              disabled={!configured}
              onClick={() => {
                if (!organizationId) {
                  toast.error("Your profile is missing an organization link. Please run SQL migrations or sign up again.");
                  return;
                }
                setEditingSupplier(null);
                setAddModalOpen(true);
              }}
            >
              <Plus size={15} /> Add Supplier
            </Button>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-2xl border border-line bg-card p-4 sm:grid-cols-[1fr_200px_180px]">
        <div className="relative">
          <Search size={15} className="absolute left-3 top-3 text-muted" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by supplier name, code, email, or city..."
            aria-label="Search suppliers"
            className="pl-9"
          />
        </div>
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
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="invited">Invited</option>
          <option value="inactive">Inactive</option>
        </Select>
      </div>

      {/* Bulk actions bar */}
      {canManage && selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/25 bg-mint-soft px-4 py-2.5 text-sm">
          <span className="font-medium text-brand">
            {selectedIds.length} supplier{selectedIds.length === 1 ? "" : "s"} selected
          </span>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" disabled={bulkBusy} onClick={() => void handleBulkInvite()}>
              <Mail size={14} /> Send Invites
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={bulkBusy} onClick={() => void handleBulkStatus("active")}>
              Mark Active
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={bulkBusy} onClick={() => void handleBulkStatus("inactive")}>
              Mark Inactive
            </Button>
            <Button type="button" size="sm" variant="danger" disabled={bulkBusy} onClick={() => setDeleteTargetIds(selectedIds)}>
              <Trash2 size={14} /> Delete
            </Button>
          </div>
        </div>
      )}

      {/* Table */}
      <DataTable
        data={paginated}
        columns={columns}
        getRowId={(row) => row.id}
        rowSelection={canManage ? rowSelection : undefined}
        onRowSelectionChange={canManage ? setRowSelection : undefined}
        emptyState={
          <EmptyState
            icon={Building2}
            title={suppliers.length === 0 ? "No suppliers yet" : "No matching suppliers"}
            description={
              suppliers.length === 0
                ? "Add your first supplier manually or import a CSV directory to begin requesting sustainability data."
                : "Try adjusting your search query or filters."
            }
            action={
              canManage && suppliers.length === 0 && configured ? (
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setCsvModalOpen(true)}>
                    <Upload size={15} /> Import CSV
                  </Button>
                  <Button
                    type="button"
                    onClick={() => {
                      setEditingSupplier(null);
                      setAddModalOpen(true);
                    }}
                  >
                    <Plus size={15} /> Add Supplier
                  </Button>
                </div>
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

      {configured && organizationId && (
        <>
          <AddSupplierModal
            open={addModalOpen}
            onClose={() => {
              setAddModalOpen(false);
              setEditingSupplier(null);
            }}
            organizationId={organizationId}
            userId={userId}
            existingCodes={suppliers.map((s) => s.code)}
            initialSupplier={editingSupplier}
            onSaved={(saved) => {
              setSuppliers((prev) => {
                const exists = prev.some((p) => p.id === saved.id);
                if (exists) {
                  return prev.map((p) => (p.id === saved.id ? { ...p, ...saved } : p));
                }
                return [toDirectoryRow(saved), ...prev];
              });
            }}
          />
          <CsvImportModal
            open={csvModalOpen}
            onClose={() => setCsvModalOpen(false)}
            organizationId={organizationId}
            userId={userId}
            existingCodes={suppliers.map((s) => s.code)}
            onImported={(rows) => {
              setSuppliers((prev) => [...rows.map(toDirectoryRow), ...prev]);
            }}
          />
        </>
      )}

      <ConfirmDialog
        open={Boolean(deleteTargetIds && deleteTargetIds.length > 0)}
        onClose={() => setDeleteTargetIds(null)}
        onConfirm={() => void confirmDeleteSuppliers()}
        destructive
        loading={bulkBusy}
        title="Delete Supplier"
        description={`Are you sure you want to delete ${deleteTargetIds?.length ?? 0} selected supplier(s)? Associated request assignments and submissions will also be removed.`}
        confirmLabel="Delete"
      />

      <SupplierInviteLinkModal
        open={Boolean(activationUrl)}
        onClose={() => setActivationUrl(null)}
        activationUrl={activationUrl}
      />
    </div>
  );
}
