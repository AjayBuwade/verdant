import { redirect } from "next/navigation";
import {
  SubmissionsDirectoryClient,
  type DirectorySubmissionRow,
} from "@/components/submissions/SubmissionsDirectoryClient";
import { requests as demoRequests, submissions as demoSubmissions, suppliers as demoSuppliers } from "@/lib/data";
import { createClient, getServerAuthContext } from "@/lib/supabase/server";
import type { DataRequestRow, ProfileRow, SubmissionRow, SupplierRow } from "@/types/database";

export default async function SubmissionsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; period?: string }>;
}) {
  const [{ status: initialStatus, period: initialPeriod }, ctx] = await Promise.all([
    searchParams,
    getServerAuthContext(),
  ]);

  if (ctx.configured && !ctx.userId) {
    redirect("/login");
  }
  if (ctx.configured && ctx.profile?.role === "supplier") {
    redirect("/supplier/dashboard");
  }

  const organizationId = ctx.organization?.id ?? ctx.profile?.organization_id ?? "";

  if (!ctx.configured || !organizationId) {
    const reqMap = new Map(demoRequests.map((r) => [r.id, r]));
    const supMap = new Map(demoSuppliers.map((s) => [s.id, s]));

    const rows: DirectorySubmissionRow[] = demoSubmissions.map((sub) => {
      const req = reqMap.get(sub.requestId);
      const sup = supMap.get(sub.supplierId);
      return {
        id: sub.id,
        supplierId: sub.supplierId,
        supplierName: sup?.name ?? "Unknown Supplier",
        supplierCode: sup?.code ?? "—",
        requestId: sub.requestId,
        requestTitle: req?.title ?? "Data Request",
        reportingPeriod: req?.period ?? "—",
        submittedDate: sub.updated,
        status: sub.status,
        reviewerName: sub.status === "approved" || sub.status === "under_review" ? "Assigned Reviewer" : null,
      };
    });

    return (
      <SubmissionsDirectoryClient
        initialSubmissions={rows}
        initialStatusFilter={initialStatus ?? "all"}
        initialPeriodFilter={initialPeriod ?? "all"}
      />
    );
  }

  const supabase = await createClient();
  let rows: DirectorySubmissionRow[] = [];

  if (supabase) {
    const { data: subData } = await supabase
      .from("submissions")
      .select("*")
      .eq("organization_id", organizationId)
      .order("updated_at", { ascending: false });

    const submissions = (subData ?? []) as SubmissionRow[];

    const supplierIds = Array.from(new Set(submissions.map((s) => s.supplier_id)));
    const requestIds = Array.from(new Set(submissions.map((s) => s.request_id)));
    const reviewerIds = Array.from(
      new Set(submissions.map((s) => s.reviewer_id).filter((id): id is string => Boolean(id))),
    );

    const [supRes, reqRes, revRes] = await Promise.all([
      supplierIds.length > 0
        ? supabase.from("suppliers").select("id, name, code").in("id", supplierIds)
        : Promise.resolve({ data: [] }),
      requestIds.length > 0
        ? supabase.from("data_requests").select("id, title, reporting_period").in("id", requestIds)
        : Promise.resolve({ data: [] }),
      reviewerIds.length > 0
        ? supabase.from("profiles").select("id, full_name, email").in("id", reviewerIds)
        : Promise.resolve({ data: [] }),
    ]);

    const supMap = new Map(
      ((supRes.data ?? []) as Pick<SupplierRow, "id" | "name" | "code">[]).map((s) => [s.id, s]),
    );
    const reqMap = new Map(
      ((reqRes.data ?? []) as Pick<DataRequestRow, "id" | "title" | "reporting_period">[]).map((r) => [
        r.id,
        r,
      ]),
    );
    const revMap = new Map(
      ((revRes.data ?? []) as Pick<ProfileRow, "id" | "full_name" | "email">[]).map((p) => [
        p.id,
        p.full_name || p.email,
      ]),
    );

    rows = submissions.map((s) => {
      const sup = supMap.get(s.supplier_id);
      const req = reqMap.get(s.request_id);
      return {
        id: s.id,
        supplierId: s.supplier_id,
        supplierName: sup?.name ?? "Supplier",
        supplierCode: sup?.code ?? "—",
        requestId: s.request_id,
        requestTitle: req?.title ?? "Data Request",
        reportingPeriod: req?.reporting_period ?? "—",
        submittedDate: (s.submitted_at ?? s.updated_at).slice(0, 10),
        status: s.status,
        reviewerName: s.reviewer_id ? revMap.get(s.reviewer_id) ?? "Reviewer" : null,
      };
    });
  }

  return (
    <SubmissionsDirectoryClient
      initialSubmissions={rows}
      initialStatusFilter={initialStatus ?? "all"}
      initialPeriodFilter={initialPeriod ?? "all"}
    />
  );
}
