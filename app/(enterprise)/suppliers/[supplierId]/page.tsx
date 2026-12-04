import { notFound, redirect } from "next/navigation";
import {
  SupplierProfileClient,
  type ProfileDataRequestItem,
  type ProfileDocumentItem,
  type ProfileEnvironmentalDatum,
  type ProfileHistoryItem,
} from "@/components/suppliers/SupplierProfileClient";
import { activity as demoActivity, requests as demoRequests, submissions as demoSubmissions, suppliers as demoSuppliers } from "@/lib/data";
import { createClient, getServerAuthContext } from "@/lib/supabase/server";
import type {
  DataRequestRow,
  DocumentRow,
  MetricRow,
  ProfileRow,
  RequestSupplierRow,
  ReviewCommentRow,
  SubmissionEventRow,
  SubmissionRow,
  SubmissionValueRow,
  SupplierRow,
} from "@/types/database";

export default async function SupplierProfilePage({
  params,
}: {
  params: Promise<{ supplierId: string }>;
}) {
  const [{ supplierId }, ctx] = await Promise.all([params, getServerAuthContext()]);

  if (ctx.configured && !ctx.userId) {
    redirect("/login");
  }
  if (ctx.configured && ctx.profile?.role === "supplier") {
    redirect("/supplier/dashboard");
  }

  const canManage = !ctx.configured || ctx.profile?.role === "enterprise_admin";
  const organizationId = ctx.organization?.id ?? ctx.profile?.organization_id ?? "";

  if (!ctx.configured || !organizationId) {
    const demoSup = demoSuppliers.find((s) => s.id === supplierId);
    if (!demoSup) notFound();

    const supplier: SupplierRow = {
      id: demoSup.id,
      organization_id: "demo-org",
      name: demoSup.name,
      code: demoSup.code,
      industry: demoSup.industry,
      country: "India",
      city: demoSup.city,
      contact_person: "Primary Contact",
      contact_email: `${demoSup.code.toLowerCase()}@supplier.example`,
      phone: "+91 98200 00000",
      status: "active",
      assigned_reviewer_id: null,
      invited_at: null,
      created_by: null,
      created_at: "2026-10-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    };

    const assignedReqs = demoRequests.filter((r) => r.supplierIds.includes(demoSup.id));
    const reqItems: ProfileDataRequestItem[] = assignedReqs.map((r) => {
      const sub = demoSubmissions.find((s) => s.requestId === r.id && s.supplierId === demoSup.id);
      return {
        requestId: r.id,
        title: r.title,
        reportingPeriod: r.period,
        dueDate: r.due,
        requestStatus: r.status,
        supplierStatus: sub?.status === "approved" ? "completed" : sub ? "submitted" : "pending",
        submissionId: sub?.id ?? null,
        submissionStatus: sub?.status ?? null,
      };
    });

    const historyItems: ProfileHistoryItem[] = demoSubmissions
      .filter((s) => s.supplierId === demoSup.id)
      .map((s) => ({
        id: s.id,
        submissionId: s.id,
        requestTitle: demoRequests.find((r) => r.id === s.requestId)?.title ?? "Data Request",
        reportingPeriod: demoRequests.find((r) => r.id === s.requestId)?.period ?? "—",
        status: s.status,
        updatedAt: s.updated,
        comments: [],
      }));

    const events: SubmissionEventRow[] = demoActivity
      .filter((a) => a.supplierId === demoSup.id)
      .map((a) => ({
        id: a.id,
        organization_id: "demo-org",
        request_id: a.requestId,
        supplier_id: demoSup.id,
        submission_id: null,
        actor_id: null,
        event_type: a.type,
        metadata: {},
        created_at: `${a.date}T00:00:00Z`,
      }));

    return (
      <SupplierProfileClient
        configured={false}
        organizationId=""
        userId={null}
        canManage={canManage}
        initialSupplier={supplier}
        existingCodes={demoSuppliers.map((s) => s.code)}
        dataRequests={reqItems}
        environmentalData={[]}
        documents={[]}
        history={historyItems}
        events={events}
      />
    );
  }

  const supabase = await createClient();
  if (!supabase) notFound();

  const { data: supplier } = await supabase
    .from("suppliers")
    .select("*")
    .eq("id", supplierId)
    .maybeSingle<SupplierRow>();

  if (!supplier) {
    notFound();
  }

  const [allCodesRes, rsRes, subRes, docRes, eventRes] = await Promise.all([
    supabase.from("suppliers").select("code").eq("organization_id", supplier.organization_id),
    supabase.from("request_suppliers").select("*").eq("supplier_id", supplierId),
    supabase
      .from("submissions")
      .select("*")
      .eq("supplier_id", supplierId)
      .order("updated_at", { ascending: false }),
    supabase
      .from("documents")
      .select("*")
      .eq("supplier_id", supplierId)
      .order("created_at", { ascending: false }),
    supabase
      .from("submission_events")
      .select("*")
      .eq("supplier_id", supplierId)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  const existingCodes = ((allCodesRes.data ?? []) as Pick<SupplierRow, "code">[]).map((c) => c.code);
  const requestSuppliers = (rsRes.data ?? []) as RequestSupplierRow[];
  const submissions = (subRes.data ?? []) as SubmissionRow[];
  const documents = (docRes.data ?? []) as DocumentRow[];
  const events = (eventRes.data ?? []) as SubmissionEventRow[];

  const requestIds = Array.from(
    new Set([
      ...requestSuppliers.map((rs) => rs.request_id),
      ...submissions.map((s) => s.request_id),
    ]),
  );

  let requestsMap = new Map<string, DataRequestRow>();
  if (requestIds.length > 0) {
    const { data: reqRows } = await supabase
      .from("data_requests")
      .select("*")
      .in("id", requestIds);
    for (const r of (reqRows ?? []) as DataRequestRow[]) {
      requestsMap.set(r.id, r);
    }
  }

  const submissionByReq = new Map(submissions.map((s) => [s.request_id, s]));

  const dataRequests: ProfileDataRequestItem[] = requestSuppliers
    .map((rs) => {
      const req = requestsMap.get(rs.request_id);
      if (!req) return null;
      const sub = submissionByReq.get(req.id);
      return {
        requestId: req.id,
        title: req.title,
        reportingPeriod: req.reporting_period,
        dueDate: req.due_date,
        requestStatus: req.status,
        supplierStatus: rs.status,
        submissionId: sub?.id ?? null,
        submissionStatus: sub?.status ?? null,
      };
    })
    .filter((item): item is ProfileDataRequestItem => item !== null)
    .sort((a, b) => b.dueDate.localeCompare(a.dueDate));

  // Approved environmental metrics
  const approvedSubmissionIds = submissions.filter((s) => s.status === "approved").map((s) => s.id);
  let environmentalData: ProfileEnvironmentalDatum[] = [];

  if (approvedSubmissionIds.length > 0) {
    const [{ data: valRows }, { data: metricRows }] = await Promise.all([
      supabase.from("submission_values").select("*").in("submission_id", approvedSubmissionIds),
      supabase.from("metrics").select("*"),
    ]);

    const metricMap = new Map(((metricRows ?? []) as MetricRow[]).map((m) => [m.id, m]));
    const subMap = new Map(submissions.map((s) => [s.id, s]));

    environmentalData = ((valRows ?? []) as SubmissionValueRow[]).map((val) => {
      const sub = subMap.get(val.submission_id);
      const req = sub ? requestsMap.get(sub.request_id) : undefined;
      const metric = metricMap.get(val.metric_id);
      return {
        id: val.id,
        metricName: metric?.name ?? "Metric",
        category: metric?.category ?? "other",
        reportingPeriod: req?.reporting_period ?? "—",
        value: val.value,
        unit: val.unit,
        verificationStatus: val.verification_status,
        requestId: req?.id ?? null,
        requestTitle: req?.title ?? "Data Request",
      };
    });
  }

  // Review comments & submission history
  const allSubmissionIds = submissions.map((s) => s.id);
  let commentsBySubmission = new Map<
    string,
    { id: string; body: string; commentType: string; authorName: string; createdAt: string }[]
  >();

  if (allSubmissionIds.length > 0) {
    const { data: commentRows } = await supabase
      .from("review_comments")
      .select("*")
      .in("submission_id", allSubmissionIds)
      .order("created_at", { ascending: false });

    const comments = (commentRows ?? []) as ReviewCommentRow[];
    const authorIds = Array.from(new Set(comments.map((c) => c.author_id)));
    const authorMap = new Map<string, string>();
    if (authorIds.length > 0) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", authorIds);
      for (const p of (profs ?? []) as Pick<ProfileRow, "id" | "full_name" | "email">[]) {
        authorMap.set(p.id, p.full_name || p.email);
      }
    }

    for (const c of comments) {
      const list = commentsBySubmission.get(c.submission_id) ?? [];
      list.push({
        id: c.id,
        body: c.body,
        commentType: c.comment_type,
        authorName: authorMap.get(c.author_id) ?? "Reviewer",
        createdAt: c.created_at,
      });
      commentsBySubmission.set(c.submission_id, list);
    }
  }

  const history: ProfileHistoryItem[] = submissions.map((s) => {
    const req = requestsMap.get(s.request_id);
    return {
      id: s.id,
      submissionId: s.id,
      requestTitle: req?.title ?? "Data Request",
      reportingPeriod: req?.reporting_period ?? "—",
      status: s.status,
      updatedAt: s.updated_at,
      comments: commentsBySubmission.get(s.id) ?? [],
    };
  });

  const documentItems: ProfileDocumentItem[] = documents.map((d) => ({
    id: d.id,
    name: d.name,
    documentType: d.document_type,
    reportingPeriod: d.reporting_period ?? "—",
    createdAt: d.created_at,
    storagePath: d.storage_path,
  }));

  return (
    <SupplierProfileClient
      configured={ctx.configured}
      organizationId={supplier.organization_id}
      userId={ctx.userId}
      canManage={canManage}
      initialSupplier={supplier}
      existingCodes={existingCodes}
      dataRequests={dataRequests}
      environmentalData={environmentalData}
      documents={documentItems}
      history={history}
      events={events}
    />
  );
}
