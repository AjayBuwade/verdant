"use client";
import Link from "next/link";
import { useState } from "react";
import {
  ArrowLeft,
  Building2,
  ClipboardList,
  ExternalLink,
  FileText,
  History,
  Leaf,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Send,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { AddSupplierModal } from "@/components/suppliers/AddSupplierModal";
import { Button } from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import StatusBadge, {
  RequestStatusBadge,
  SupplierRequestStatusBadge,
  VerificationStatusBadge,
} from "@/components/ui/StatusBadge";
import { createClient } from "@/lib/supabase/client";
import { triggerEmailNotification } from "@/lib/email/client";
import { formatDisplayDate } from "@/lib/utils";
import type {
  RequestStatus,
  SubmissionEventRow,
  SubmissionStatus,
  SupplierRequestStatus,
  SupplierRow,
  VerificationStatus,
} from "@/types/database";

export interface ProfileDataRequestItem {
  requestId: string;
  title: string;
  reportingPeriod: string;
  dueDate: string;
  requestStatus: RequestStatus;
  supplierStatus: SupplierRequestStatus;
  submissionId: string | null;
  submissionStatus: SubmissionStatus | null;
}

export interface ProfileEnvironmentalDatum {
  id: string;
  metricName: string;
  category: string;
  reportingPeriod: string;
  value: number | null;
  unit: string;
  verificationStatus: VerificationStatus;
  requestId: string | null;
  requestTitle: string;
}

export interface ProfileDocumentItem {
  id: string;
  name: string;
  documentType: string;
  reportingPeriod: string;
  createdAt: string;
  storagePath: string;
}

export interface ProfileHistoryItem {
  id: string;
  submissionId: string;
  requestTitle: string;
  reportingPeriod: string;
  status: SubmissionStatus;
  updatedAt: string;
  comments: {
    id: string;
    body: string;
    commentType: string;
    authorName: string;
    createdAt: string;
  }[];
}

type TabKey = "overview" | "requests" | "environmental" | "documents" | "history";

const TABS: { key: TabKey; label: string; icon: typeof Building2 }[] = [
  { key: "overview", label: "Overview", icon: Building2 },
  { key: "requests", label: "Data Requests", icon: ClipboardList },
  { key: "environmental", label: "Environmental Data", icon: Leaf },
  { key: "documents", label: "Documents", icon: FileText },
  { key: "history", label: "History", icon: History },
];

export function SupplierProfileClient({
  configured,
  organizationId,
  userId,
  canManage,
  initialSupplier,
  existingCodes,
  dataRequests,
  environmentalData,
  documents,
  history,
  events,
}: {
  configured: boolean;
  organizationId: string;
  userId: string | null;
  canManage: boolean;
  initialSupplier: SupplierRow;
  existingCodes: string[];
  dataRequests: ProfileDataRequestItem[];
  environmentalData: ProfileEnvironmentalDatum[];
  documents: ProfileDocumentItem[];
  history: ProfileHistoryItem[];
  events: SubmissionEventRow[];
}) {
  const [supplier, setSupplier] = useState<SupplierRow>(initialSupplier);
  const [tab, setTab] = useState<TabKey>("overview");
  const [editOpen, setEditOpen] = useState(false);
  const [inviting, setInviting] = useState(false);

  const location = [supplier.city, supplier.country].filter(Boolean).join(", ") || "—";
  const activeRequests = dataRequests.filter((r) => r.requestStatus === "active");
  const latestSubmission = history[0] ?? null;

  async function handleInvite() {
    if (!configured) {
      toast.info("Connect Supabase in .env.local to invite suppliers.");
      return;
    }
    if (!supplier.contact_email) {
      toast.error("Add a contact email before inviting this supplier.");
      return;
    }

    setInviting(true);
    try {
      const supabase = createClient();
      const { error: invErr } = await supabase.from("team_invitations").upsert(
        {
          organization_id: organizationId,
          email: supplier.contact_email.toLowerCase(),
          role: "supplier",
          supplier_id: supplier.id,
          status: "pending",
          invited_by: userId,
        },
        { onConflict: "organization_id,email" },
      );

      if (invErr) {
        toast.error(invErr.message);
        return;
      }

      const { data: updated } = await supabase
        .from("suppliers")
        .update({ status: "invited", invited_at: new Date().toISOString() })
        .eq("id", supplier.id)
        .select("*")
        .single<SupplierRow>();

      if (updated) setSupplier(updated);
      const emailRes = await triggerEmailNotification({
        kind: "supplier_invite",
        recipients: [supplier.contact_email],
        supplierName: supplier.name,
      });
      toast.success(
        emailRes.sent
          ? `Invitation emailed to ${supplier.contact_email}.`
          : `Invitation sent for ${supplier.contact_email}.`,
      );
    } finally {
      setInviting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/suppliers"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"
        >
          <ArrowLeft size={15} /> Back to Suppliers
        </Link>
      </div>

      {/* Header */}
      <div className="rounded-2xl border border-line bg-card p-6 shadow-[0_1px_2px_rgba(7,29,26,0.04)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold text-ink">{supplier.name}</h1>
              <span className="rounded-md bg-surface px-2.5 py-0.5 font-mono text-xs font-medium text-muted">
                {supplier.code}
              </span>
              <span
                className={`rounded-md px-2.5 py-0.5 text-xs font-medium ${
                  supplier.status === "active"
                    ? "bg-tint-green text-accent"
                    : supplier.status === "invited"
                      ? "bg-tint-blue text-blue"
                      : "bg-surface text-muted"
                }`}
              >
                {supplier.status.charAt(0).toUpperCase() + supplier.status.slice(1)}
              </span>
            </div>

            <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Building2 size={14} /> {supplier.industry || "No industry"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin size={14} /> {location}
              </span>
              {supplier.contact_person && (
                <span className="inline-flex items-center gap-1.5">
                  <User size={14} /> {supplier.contact_person}
                </span>
              )}
              {supplier.contact_email && (
                <span className="inline-flex items-center gap-1.5">
                  <Mail size={14} /> {supplier.contact_email}
                </span>
              )}
              {supplier.phone && (
                <span className="inline-flex items-center gap-1.5">
                  <Phone size={14} /> {supplier.phone}
                </span>
              )}
            </div>
          </div>

          {canManage && (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={!configured}
                onClick={() => setEditOpen(true)}
              >
                <Pencil size={15} /> Edit
              </Button>
              <Button
                type="button"
                loading={inviting}
                disabled={!configured}
                onClick={() => void handleInvite()}
              >
                <Send size={15} /> Invite Supplier
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 overflow-x-auto rounded-xl border border-line bg-card p-1.5">
        {TABS.map(({ key, label, icon: Icon }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`flex items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                active ? "bg-mint text-brand" : "text-muted hover:bg-surface hover:text-ink"
              }`}
            >
              <Icon size={15} />
              {label}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {tab === "overview" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card title="Supplier Details">
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs text-muted">Supplier Code</dt>
                <dd className="mt-1 font-medium text-ink">{supplier.code}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Industry</dt>
                <dd className="mt-1 font-medium text-ink">{supplier.industry || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Location</dt>
                <dd className="mt-1 font-medium text-ink">{location}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Current Submission Status</dt>
                <dd className="mt-1">
                  {latestSubmission ? (
                    <StatusBadge status={latestSubmission.status} />
                  ) : (
                    <span className="text-muted">No submissions yet</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Primary Contact</dt>
                <dd className="mt-1 font-medium text-ink">{supplier.contact_person || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Contact Email</dt>
                <dd className="mt-1 font-medium text-ink">{supplier.contact_email || "—"}</dd>
              </div>
            </dl>
          </Card>

          <Card title={`Active Requests (${activeRequests.length})`} href="/requests">
            {activeRequests.length === 0 ? (
              <p className="text-sm text-muted">No active data requests assigned to this supplier.</p>
            ) : (
              <ul className="space-y-3">
                {activeRequests.map((req) => (
                  <li
                    key={req.requestId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-line p-3"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/requests/${req.requestId}`}
                        className="block truncate text-sm font-medium text-ink hover:text-accent hover:underline"
                      >
                        {req.title}
                      </Link>
                      <p className="text-xs text-muted">
                        {req.reportingPeriod} · Due {formatDisplayDate(req.dueDate)}
                      </p>
                    </div>
                    <SupplierRequestStatusBadge status={req.supplierStatus} />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Recent Activity" className="lg:col-span-2">
            {events.length === 0 ? (
              <p className="text-sm text-muted">No activity recorded for this supplier yet.</p>
            ) : (
              <ul className="space-y-3">
                {events.slice(0, 8).map((ev) => (
                  <li
                    key={ev.id}
                    className="flex items-center justify-between gap-3 border-t border-line pt-3 text-sm first:border-0 first:pt-0"
                  >
                    <span className="font-medium capitalize text-ink">
                      {ev.event_type.replace("_", " ")}
                    </span>
                    <span className="text-xs text-muted">{formatDisplayDate(ev.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {tab === "requests" && (
        <Card title={`Data Requests (${dataRequests.length})`}>
          {dataRequests.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No data requests assigned"
              description="Assign this supplier to a data request to start collecting environmental metrics."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line text-xs text-muted">
                  <tr>
                    <th className="pb-3 pr-4 font-medium">Request Title</th>
                    <th className="pb-3 pr-4 font-medium">Reporting Period</th>
                    <th className="pb-3 pr-4 font-medium">Due Date</th>
                    <th className="pb-3 pr-4 font-medium">Request Status</th>
                    <th className="pb-3 pr-4 font-medium">Supplier Status</th>
                    <th className="pb-3 font-medium">Submission</th>
                  </tr>
                </thead>
                <tbody>
                  {dataRequests.map((req) => (
                    <tr key={req.requestId} className="border-t border-line">
                      <td className="py-3 pr-4 font-medium">
                        <Link href={`/requests/${req.requestId}`} className="hover:text-accent hover:underline">
                          {req.title}
                        </Link>
                      </td>
                      <td className="py-3 pr-4 text-muted">{req.reportingPeriod}</td>
                      <td className="py-3 pr-4 text-muted">{formatDisplayDate(req.dueDate)}</td>
                      <td className="py-3 pr-4">
                        <RequestStatusBadge status={req.requestStatus} />
                      </td>
                      <td className="py-3 pr-4">
                        <SupplierRequestStatusBadge status={req.supplierStatus} />
                      </td>
                      <td className="py-3">
                        {req.submissionId ? (
                          <Link
                            href={`/submissions/${req.submissionId}`}
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue hover:underline"
                          >
                            View <ExternalLink size={12} />
                          </Link>
                        ) : (
                          <span className="text-xs text-muted">Not submitted</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === "environmental" && (
        <Card title="Approved Environmental Data">
          {environmentalData.length === 0 ? (
            <EmptyState
              icon={Leaf}
              title="No approved environmental data yet"
              description="Approved supplier metrics will appear here once submissions pass review."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line text-xs text-muted">
                  <tr>
                    <th className="pb-3 pr-4 font-medium">Metric</th>
                    <th className="pb-3 pr-4 font-medium">Reporting Period</th>
                    <th className="pb-3 pr-4 font-medium">Value</th>
                    <th className="pb-3 pr-4 font-medium">Verification Status</th>
                    <th className="pb-3 font-medium">Source Request</th>
                  </tr>
                </thead>
                <tbody>
                  {environmentalData.map((item) => (
                    <tr key={item.id} className="border-t border-line">
                      <td className="py-3 pr-4 font-medium text-ink">{item.metricName}</td>
                      <td className="py-3 pr-4 text-muted">{item.reportingPeriod}</td>
                      <td className="py-3 pr-4 font-medium tabular-nums text-ink">
                        {item.value !== null ? `${item.value.toLocaleString()} ${item.unit}` : "—"}
                      </td>
                      <td className="py-3 pr-4">
                        <VerificationStatusBadge status={item.verificationStatus} />
                      </td>
                      <td className="py-3 text-muted">
                        {item.requestId ? (
                          <Link href={`/requests/${item.requestId}`} className="hover:underline">
                            {item.requestTitle}
                          </Link>
                        ) : (
                          item.requestTitle
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === "documents" && (
        <Card title={`Documents (${documents.length})`}>
          {documents.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No uploaded documents"
              description="Supporting utility bills, invoices, and evidence uploaded by the supplier will appear here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line text-xs text-muted">
                  <tr>
                    <th className="pb-3 pr-4 font-medium">Document Name</th>
                    <th className="pb-3 pr-4 font-medium">Type</th>
                    <th className="pb-3 pr-4 font-medium">Reporting Period</th>
                    <th className="pb-3 font-medium">Upload Date</th>
                  </tr>
                </thead>
                <tbody>
                  {documents.map((doc) => (
                    <tr key={doc.id} className="border-t border-line">
                      <td className="py-3 pr-4 font-medium text-ink">{doc.name}</td>
                      <td className="py-3 pr-4 capitalize text-muted">{doc.documentType}</td>
                      <td className="py-3 pr-4 text-muted">{doc.reportingPeriod}</td>
                      <td className="py-3 text-muted">{formatDisplayDate(doc.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === "history" && (
        <Card title="Submission & Review History">
          {history.length === 0 ? (
            <EmptyState
              icon={History}
              title="No submission history"
              description="Previous submissions, review decisions, and correction requests will appear here."
            />
          ) : (
            <div className="space-y-4">
              {history.map((item) => (
                <div key={item.id} className="rounded-xl border border-line p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <Link
                        href={`/submissions/${item.submissionId}`}
                        className="font-medium text-ink hover:text-accent hover:underline"
                      >
                        {item.requestTitle}
                      </Link>
                      <p className="text-xs text-muted">
                        {item.reportingPeriod} · Updated {formatDisplayDate(item.updatedAt)}
                      </p>
                    </div>
                    <StatusBadge status={item.status} />
                  </div>

                  {item.comments.length > 0 && (
                    <ul className="mt-3 space-y-2 border-t border-line pt-3">
                      {item.comments.map((c) => (
                        <li key={c.id} className="rounded-lg bg-surface p-2.5 text-xs">
                          <div className="flex items-center justify-between gap-2 font-medium text-ink">
                            <span>
                              {c.authorName} ·{" "}
                              <span className="capitalize text-muted">{c.commentType.replace("_", " ")}</span>
                            </span>
                            <span className="text-muted">{formatDisplayDate(c.createdAt)}</span>
                          </div>
                          <p className="mt-1 text-muted">{c.body}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {configured && organizationId && (
        <AddSupplierModal
          open={editOpen}
          onClose={() => setEditOpen(false)}
          organizationId={organizationId}
          userId={userId}
          existingCodes={existingCodes}
          initialSupplier={supplier}
          onSaved={(saved) => setSupplier(saved)}
        />
      )}
    </div>
  );
}
