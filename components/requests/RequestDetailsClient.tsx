"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  Archive,
  ArrowLeft,
  Bell,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  Eye,
  MoreHorizontal,
  Pencil,
  Send,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormField, Input, Textarea } from "@/components/ui/FormField";
import { Modal } from "@/components/ui/Modal";
import StatusBadge, { RequestStatusBadge } from "@/components/ui/StatusBadge";
import { createClient } from "@/lib/supabase/client";
import { triggerEmailNotification } from "@/lib/email/client";
import { formatDisplayDate } from "@/lib/utils";
import type {
  DataRequestRow,
  RequestStatus,
  SubmissionStatus,
  SupplierRequestStatus,
} from "@/types/database";

export interface RequestSupplierItem {
  assignmentId: string;
  supplierId: string;
  supplierName: string;
  supplierCode: string;
  contactPerson: string | null;
  contactEmail: string | null;
  supplierRequestStatus: SupplierRequestStatus;
  submissionId: string | null;
  submissionStatus: SubmissionStatus | null;
  lastActivity: string | null;
  lastRemindedAt: string | null;
}

export interface RequestMetricItem {
  id: string;
  name: string;
  category: string;
  unit: string;
  isRequired: boolean;
}

export interface RequestTimelineItem {
  id: string;
  eventType: string;
  supplierName: string | null;
  createdAt: string;
}

const SUBMITTED_STATES: SubmissionStatus[] = ["submitted", "under_review", "approved"];

function getReviewStatusText(status: SubmissionStatus | null): string {
  switch (status) {
    case "approved":
      return "Approved";
    case "under_review":
      return "Under Review";
    case "submitted":
      return "Awaiting Review";
    case "changes_requested":
      return "Changes Requested";
    case "draft":
      return "Draft Saved";
    default:
      return "Not Submitted";
  }
}

export function RequestDetailsClient({
  configured,
  userId,
  canManage,
  today,
  initialRequest,
  initialSuppliers,
  metrics,
  timeline: initialTimeline,
}: {
  configured: boolean;
  userId: string | null;
  canManage: boolean;
  today: string;
  initialRequest: DataRequestRow;
  initialSuppliers: RequestSupplierItem[];
  metrics: RequestMetricItem[];
  timeline: RequestTimelineItem[];
}) {
  const router = useRouter();
  const [request, setRequest] = useState<DataRequestRow>(initialRequest);
  const [suppliers, setSuppliers] = useState<RequestSupplierItem[]>(initialSuppliers);
  const [timeline, setTimeline] = useState<RequestTimelineItem[]>(initialTimeline);

  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState(request.title);
  const [editPeriod, setEditPeriod] = useState(request.reporting_period);
  const [editDue, setEditDue] = useState(request.due_date);
  const [editDescription, setEditDescription] = useState(request.description ?? "");
  const [editInstructions, setEditInstructions] = useState(request.instructions ?? "");
  const [savingEdit, setSavingEdit] = useState(false);

  const [removeTarget, setRemoveTarget] = useState<RequestSupplierItem | null>(null);
  const [removing, setRemoving] = useState(false);
  const [remindingId, setRemindingId] = useState<string | null>(null);

  const isRequestOverdue = request.status === "active" && request.due_date < today;

  const counts = useMemo(() => {
    const total = suppliers.length;
    let submitted = 0;
    let pending = 0;
    let overdue = 0;
    let approved = 0;

    for (const s of suppliers) {
      const done = Boolean(s.submissionStatus && SUBMITTED_STATES.includes(s.submissionStatus));
      if (done) {
        submitted += 1;
        if (s.submissionStatus === "approved") approved += 1;
      } else if (request.due_date < today && request.status !== "draft") {
        overdue += 1;
      } else {
        pending += 1;
      }
    }

    return { total, submitted, pending, overdue, approved };
  }, [suppliers, request.due_date, request.status, today]);

  async function updateRequestStatus(nextStatus: RequestStatus) {
    setMenuOpen(false);
    if (!configured) {
      toast.info("Connect Supabase in .env.local to update request status.");
      return;
    }

    const supabase = createClient();
    const { data, error } = await supabase
      .from("data_requests")
      .update({ status: nextStatus })
      .eq("id", request.id)
      .select("*")
      .single<DataRequestRow>();

    if (error || !data) {
      toast.error(error?.message ?? "Failed to update status.");
      return;
    }

    setRequest(data);
    toast.success(`Request marked as ${nextStatus}.`);
    router.refresh();
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editTitle.trim() || !editPeriod.trim() || !editDue) {
      toast.error("Title, reporting period, and due date are required.");
      return;
    }
    if (!configured) {
      toast.info("Connect Supabase in .env.local to edit requests.");
      return;
    }

    setSavingEdit(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("data_requests")
        .update({
          title: editTitle.trim(),
          reporting_period: editPeriod.trim(),
          due_date: editDue,
          description: editDescription.trim() || null,
          instructions: editInstructions.trim() || null,
        })
        .eq("id", request.id)
        .select("*")
        .single<DataRequestRow>();

      if (error || !data) {
        toast.error(error?.message ?? "Failed to save changes.");
        return;
      }

      setRequest(data);
      setEditOpen(false);
      toast.success("Data request updated.");
      router.refresh();
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleSendReminder(item: RequestSupplierItem) {
    if (!configured) {
      toast.info("Connect Supabase in .env.local to send reminders.");
      return;
    }

    setRemindingId(item.supplierId);
    try {
      const supabase = createClient();
      const now = new Date().toISOString();

      const { error: updErr } = await supabase
        .from("request_suppliers")
        .update({ last_reminded_at: now })
        .eq("id", item.assignmentId);

      if (updErr) {
        toast.error(updErr.message);
        return;
      }

      await supabase.from("submission_events").insert({
        organization_id: request.organization_id,
        request_id: request.id,
        supplier_id: item.supplierId,
        submission_id: item.submissionId,
        actor_id: userId,
        event_type: "reminded",
        metadata: { email: item.contactEmail },
      });

      // Notify any registered supplier user profiles linked to this supplier
      const { data: supplierUsers } = await supabase
        .from("profiles")
        .select("id")
        .eq("supplier_id", item.supplierId);

      if (supplierUsers && supplierUsers.length > 0) {
        await supabase.from("notifications").insert(
          supplierUsers.map((u) => ({
            organization_id: request.organization_id,
            user_id: u.id,
            title: `Reminder: ${request.title}`,
            message: `Please submit your ${request.reporting_period} sustainability data by ${formatDisplayDate(request.due_date)}.`,
            type: "reminder",
            link: "/supplier/dashboard",
          })),
        );
      }

      setSuppliers((prev) =>
        prev.map((s) =>
          s.assignmentId === item.assignmentId ? { ...s, lastRemindedAt: now, lastActivity: now } : s,
        ),
      );
      setTimeline((prev) => [
        {
          id: `reminded-${Date.now()}`,
          eventType: "reminded",
          supplierName: item.supplierName,
          createdAt: now,
        },
        ...prev,
      ]);

      let emailed = false;
      if (item.contactEmail) {
        const emailRes = await triggerEmailNotification({
          kind: "request_reminder",
          recipients: [item.contactEmail],
          requestTitle: request.title,
          dueDate: formatDisplayDate(request.due_date),
          reportingPeriod: request.reporting_period,
        });
        emailed = emailRes.sent;
      }

      toast.success(
        emailed
          ? `Reminder emailed and logged for ${item.supplierName}.`
          : `Reminder logged for ${item.supplierName}.`,
      );
    } finally {
      setRemindingId(null);
    }
  }

  async function confirmRemoveSupplier() {
    if (!removeTarget || !configured) {
      setRemoveTarget(null);
      return;
    }

    setRemoving(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("request_suppliers")
        .delete()
        .eq("id", removeTarget.assignmentId);

      if (error) {
        toast.error(error.message);
        return;
      }

      setSuppliers((prev) => prev.filter((s) => s.assignmentId !== removeTarget.assignmentId));
      toast.success(`Removed ${removeTarget.supplierName} from this request.`);
      setRemoveTarget(null);
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/requests"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
        >
          <ArrowLeft size={15} /> Back to Data Requests
        </Link>
      </div>

      {/* Header */}
      <div className="rounded-2xl border border-line bg-card p-6 shadow-[0_1px_2px_rgba(7,29,26,0.04)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold text-ink">{request.title}</h1>
              <RequestStatusBadge status={request.status} overdue={isRequestOverdue} />
            </div>
            <p className="text-sm text-muted">
              Reporting Period: <span className="font-medium text-ink">{request.reporting_period}</span> · Due{" "}
              <span className="font-medium text-ink">{formatDisplayDate(request.due_date)}</span>
            </p>
            {request.description && <p className="max-w-2xl text-sm text-muted">{request.description}</p>}
          </div>

          {canManage && (
            <div className="relative flex flex-wrap gap-2">
              {request.status === "draft" ? (
                <Link
                  href={`/requests/new?draftId=${request.id}`}
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-card px-4 text-sm font-medium text-ink hover:bg-surface"
                >
                  <Pencil size={15} /> Edit Draft
                </Link>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  disabled={!configured}
                  onClick={() => setEditOpen(true)}
                >
                  <Pencil size={15} /> Edit
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="More actions"
              >
                <MoreHorizontal size={16} /> More
              </Button>

              {menuOpen && (
                <div className="absolute right-0 top-full z-20 mt-2 w-48 rounded-xl border border-line bg-card p-1.5 shadow-lg">
                  {request.status === "draft" && (
                    <button
                      type="button"
                      onClick={() => void updateRequestStatus("active")}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-accent hover:bg-surface"
                    >
                      <Send size={14} /> Publish Request
                    </button>
                  )}
                  {request.status === "active" && (
                    <button
                      type="button"
                      onClick={() => void updateRequestStatus("completed")}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-surface"
                    >
                      <CheckCircle2 size={14} /> Mark Completed
                    </button>
                  )}
                  {request.status !== "archived" && (
                    <button
                      type="button"
                      onClick={() => void updateRequestStatus("archived")}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-red hover:bg-surface"
                    >
                      <Archive size={14} /> Archive Request
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        {[
          { label: "Total Suppliers", value: counts.total, cls: "bg-card text-ink" },
          { label: "Submitted", value: counts.submitted, cls: "bg-tint-blue text-blue" },
          { label: "Pending", value: counts.pending, cls: "bg-surface text-ink" },
          { label: "Overdue", value: counts.overdue, cls: "bg-tint-red text-red" },
          { label: "Approved", value: counts.approved, cls: "bg-tint-green text-accent" },
        ].map((card) => (
          <div key={card.label} className={`rounded-2xl border border-line p-4 ${card.cls}`}>
            <p className="text-xs font-medium opacity-80">{card.label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{card.value}</p>
          </div>
        ))}
      </div>

      {/* Supplier Response Table */}
      <Card title={`Supplier Responses (${suppliers.length})`}>
        {suppliers.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title="No suppliers assigned"
            description="Assign suppliers to this request so they can submit sustainability metrics."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-xs text-muted">
                <tr>
                  <th className="pb-3 pr-4 font-medium">Supplier</th>
                  <th className="pb-3 pr-4 font-medium">Contact</th>
                  <th className="pb-3 pr-4 font-medium">Submission Status</th>
                  <th className="pb-3 pr-4 font-medium">Last Activity</th>
                  <th className="pb-3 pr-4 font-medium">Due Date</th>
                  <th className="pb-3 pr-4 font-medium">Review Status</th>
                  <th className="pb-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {suppliers.map((item) => {
                  const overdueRow =
                    request.status !== "draft" &&
                    request.due_date < today &&
                    (!item.submissionStatus || !SUBMITTED_STATES.includes(item.submissionStatus));

                  return (
                    <tr key={item.assignmentId} className="border-t border-line">
                      <td className="py-3 pr-4">
                        <Link
                          href={`/suppliers/${item.supplierId}`}
                          className="font-medium text-ink hover:text-accent hover:underline"
                        >
                          {item.supplierName}
                        </Link>
                        <p className="font-mono text-xs text-muted">{item.supplierCode}</p>
                      </td>
                      <td className="py-3 pr-4 text-xs text-muted">
                        <p className="text-ink">{item.contactPerson || "—"}</p>
                        <p>{item.contactEmail || "—"}</p>
                      </td>
                      <td className="py-3 pr-4">
                        {item.submissionStatus ? (
                          <StatusBadge status={item.submissionStatus} />
                        ) : overdueRow ? (
                          <span className="inline-block rounded-md bg-tint-red px-2 py-1 text-xs font-medium text-red">
                            Overdue
                          </span>
                        ) : (
                          <span className="inline-block rounded-md bg-surface px-2 py-1 text-xs font-medium text-muted">
                            Pending
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap text-xs text-muted">
                        {formatDisplayDate(item.lastActivity)}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap text-xs text-muted">
                        {formatDisplayDate(request.due_date)}
                      </td>
                      <td className="py-3 pr-4 text-xs font-medium text-ink">
                        {getReviewStatusText(item.submissionStatus)}
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap items-center gap-1">
                          {item.submissionId && (
                            <Link
                              href={`/submissions/${item.submissionId}`}
                              title="View Submission"
                              className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface"
                            >
                              <ExternalLink size={12} /> Review
                            </Link>
                          )}
                          <Link
                            href={`/suppliers/${item.supplierId}`}
                            title="View Supplier"
                            aria-label={`View ${item.supplierName}`}
                            className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface hover:text-ink"
                          >
                            <Eye size={14} />
                          </Link>
                          {canManage && (
                            <>
                              <button
                                type="button"
                                title="Send Reminder"
                                aria-label={`Send reminder to ${item.supplierName}`}
                                disabled={!configured || remindingId === item.supplierId}
                                onClick={() => void handleSendReminder(item)}
                                className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface hover:text-accent disabled:opacity-40"
                              >
                                <Bell size={14} />
                              </button>
                              <button
                                type="button"
                                title="Remove Supplier from Request"
                                aria-label={`Remove ${item.supplierName}`}
                                disabled={!configured}
                                onClick={() => setRemoveTarget(item)}
                                className="grid size-8 place-items-center rounded-lg text-muted hover:bg-tint-red hover:text-red disabled:opacity-40"
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Additional Sections */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Request Instructions & Settings">
          <div className="space-y-4 text-sm">
            <div>
              <p className="text-xs font-medium text-muted">Instructions for Suppliers</p>
              <p className="mt-1 whitespace-pre-line text-ink">
                {request.instructions || "No specific instructions provided."}
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-4 border-t border-line pt-4">
              <div>
                <dt className="text-xs text-muted">Created Date</dt>
                <dd className="mt-1 font-medium text-ink">{formatDisplayDate(request.created_at)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Start Date</dt>
                <dd className="mt-1 font-medium text-ink">{formatDisplayDate(request.start_date)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Due Date</dt>
                <dd className="mt-1 font-medium text-ink">{formatDisplayDate(request.due_date)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Reporting Period</dt>
                <dd className="mt-1 font-medium text-ink">{request.reporting_period}</dd>
              </div>
            </dl>
          </div>
        </Card>

        <Card title={`Required Metrics (${metrics.length})`}>
          {metrics.length === 0 ? (
            <p className="text-sm text-muted">No metrics linked to this request.</p>
          ) : (
            <ul className="space-y-2.5 text-sm">
              {metrics.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-2.5"
                >
                  <div>
                    <p className="font-medium text-ink">{m.name}</p>
                    <p className="text-xs capitalize text-muted">
                      {m.category} · {m.unit}
                    </p>
                  </div>
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                      m.isRequired ? "bg-tint-green text-accent" : "bg-surface text-muted"
                    }`}
                  >
                    {m.isRequired ? "Required" : "Optional"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Activity Timeline" className="lg:col-span-2">
          {timeline.length === 0 ? (
            <p className="text-sm text-muted">No activity recorded for this request yet.</p>
          ) : (
            <ul className="space-y-3">
              {timeline.map((ev) => (
                <li
                  key={ev.id}
                  className="flex items-center justify-between gap-3 border-t border-line pt-3 text-sm first:border-0 first:pt-0"
                >
                  <div>
                    <span className="font-medium capitalize text-ink">
                      {ev.eventType.replace("_", " ")}
                    </span>
                    {ev.supplierName && <span className="text-muted"> · {ev.supplierName}</span>}
                  </div>
                  <span className="text-xs text-muted">{formatDisplayDate(ev.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Edit Request Modal */}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Data Request">
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <FormField label="Request Title" required>
            <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Reporting Period" required>
              <Input value={editPeriod} onChange={(e) => setEditPeriod(e.target.value)} />
            </FormField>
            <FormField label="Due Date" required>
              <Input type="date" value={editDue} onChange={(e) => setEditDue(e.target.value)} />
            </FormField>
          </div>
          <FormField label="Description">
            <Textarea rows={2} value={editDescription} onChange={(e) => setEditDescription(e.target.value)} />
          </FormField>
          <FormField label="Instructions">
            <Textarea rows={3} value={editInstructions} onChange={(e) => setEditInstructions(e.target.value)} />
          </FormField>
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={savingEdit}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        onConfirm={() => void confirmRemoveSupplier()}
        destructive
        loading={removing}
        title="Remove Supplier from Request"
        description={`Remove ${removeTarget?.supplierName ?? "this supplier"} from "${request.title}"?`}
        confirmLabel="Remove"
      />
    </div>
  );
}
