import { createClient, type ServerAuthContext } from "@/lib/supabase/server";
import type {
  DataRequestRow,
  MetricRow,
  SubmissionRow,
  SubmissionValueRow,
  SupplierRow,
  VerificationStatus,
} from "@/types/database";

export interface ApprovedSupplierReportRow {
  id: string;
  submissionId: string;
  supplierId: string;
  supplierName: string;
  supplierCode: string;
  industry: string;
  reportingPeriod: string;
  approvedDate: string;
  electricityKwh: number | null;
  dieselLitres: number | null;
  petrolLitres: number | null;
  lpgKg: number | null;
  waterM3: number | null;
  wasteKg: number | null;
  wasteDisplay: string;
  verificationStatus: VerificationStatus;
}

export interface CompletionTimelinePoint {
  month: string;
  approved: number;
  submitted: number;
}

export interface ReportsDataset {
  configured: boolean;
  rows: ApprovedSupplierReportRow[];
  timeline: CompletionTimelinePoint[];
  metrics: Pick<MetricRow, "id" | "code" | "name" | "unit">[];
}

function summarizeVerification(statuses: VerificationStatus[]): VerificationStatus {
  if (statuses.includes("flagged")) return "flagged";
  if (statuses.includes("unverified")) return "unverified";
  if (statuses.length > 0 && statuses.every((s) => s === "verified")) return "verified";
  return "pending";
}

function toMonthKey(iso: string | null | undefined): string | null {
  if (!iso || iso.length < 7) return null;
  return iso.slice(0, 7);
}

/**
 * Load ONLY approved environmental submission data from PostgreSQL for reporting.
 */
export async function getApprovedReportsDataset(ctx: ServerAuthContext): Promise<ReportsDataset> {
  if (!ctx.configured || !ctx.profile?.organization_id) {
    return {
      configured: ctx.configured,
      rows: [],
      timeline: [],
      metrics: [
        { id: "electricity", code: "electricity", name: "Electricity Consumption", unit: "kWh" },
        { id: "diesel", code: "diesel", name: "Diesel Consumption", unit: "litres" },
        { id: "petrol", code: "petrol", name: "Petrol Consumption", unit: "litres" },
        { id: "lpg", code: "lpg", name: "LPG Consumption", unit: "kg" },
        { id: "water", code: "water", name: "Water Consumption", unit: "m3" },
        { id: "waste", code: "waste", name: "Waste Generated", unit: "kg" },
      ],
    };
  }

  const supabase = await createClient();
  if (!supabase) {
    return { configured: false, rows: [], timeline: [], metrics: [] };
  }

  const orgId = ctx.profile.organization_id;

  const [supRes, reqRes, subRes, metricRes] = await Promise.all([
    supabase.from("suppliers").select("id, name, code, industry").eq("organization_id", orgId),
    supabase.from("data_requests").select("id, reporting_period").eq("organization_id", orgId),
    supabase
      .from("submissions")
      .select("id, request_id, supplier_id, status, submitted_at, approved_at, updated_at")
      .eq("organization_id", orgId),
    supabase.from("metrics").select("id, code, name, unit").eq("is_active", true).order("sort_order"),
  ]);

  const suppliers = (supRes.data ?? []) as Pick<SupplierRow, "id" | "name" | "code" | "industry">[];
  const requests = (reqRes.data ?? []) as Pick<DataRequestRow, "id" | "reporting_period">[];
  const allSubmissions = (subRes.data ?? []) as Pick<
    SubmissionRow,
    "id" | "request_id" | "supplier_id" | "status" | "submitted_at" | "approved_at" | "updated_at"
  >[];
  const metrics = (metricRes.data ?? []) as Pick<MetricRow, "id" | "code" | "name" | "unit">[];

  const supMap = new Map(suppliers.map((s) => [s.id, s]));
  const reqMap = new Map(requests.map((r) => [r.id, r]));
  const metricById = new Map(metrics.map((m) => [m.id, m]));

  // Timeline of submitted vs approved submissions over time
  const timelineMap = new Map<string, { approved: number; submitted: number }>();
  for (const sub of allSubmissions) {
    if (sub.status === "submitted" || sub.status === "under_review" || sub.status === "approved") {
      const m = toMonthKey(sub.submitted_at ?? sub.updated_at);
      if (m) {
        const entry = timelineMap.get(m) ?? { approved: 0, submitted: 0 };
        entry.submitted += 1;
        timelineMap.set(m, entry);
      }
    }
    if (sub.status === "approved") {
      const m = toMonthKey(sub.approved_at ?? sub.updated_at);
      if (m) {
        const entry = timelineMap.get(m) ?? { approved: 0, submitted: 0 };
        entry.approved += 1;
        timelineMap.set(m, entry);
      }
    }
  }

  const timeline: CompletionTimelinePoint[] = Array.from(timelineMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, counts]) => ({ month, ...counts }));

  // ONLY approved submissions are included in environmental metric aggregations
  const approvedSubmissions = allSubmissions.filter((s) => s.status === "approved");
  if (approvedSubmissions.length === 0) {
    return { configured: true, rows: [], timeline, metrics };
  }

  const approvedIds = approvedSubmissions.map((s) => s.id);
  const { data: valData } = await supabase
    .from("submission_values")
    .select("*")
    .in("submission_id", approvedIds);

  const values = (valData ?? []) as SubmissionValueRow[];
  const valuesBySub = new Map<string, SubmissionValueRow[]>();
  for (const v of values) {
    const list = valuesBySub.get(v.submission_id) ?? [];
    list.push(v);
    valuesBySub.set(v.submission_id, list);
  }

  const rows: ApprovedSupplierReportRow[] = approvedSubmissions
    .map((sub): ApprovedSupplierReportRow | null => {
      const sup = supMap.get(sub.supplier_id);
      if (!sup) return null;
      const req = reqMap.get(sub.request_id);
      const subVals = valuesBySub.get(sub.id) ?? [];

      let electricityKwh: number | null = null;
      let dieselLitres: number | null = null;
      let petrolLitres: number | null = null;
      let lpgKg: number | null = null;
      let waterM3: number | null = null;
      let wasteKg: number | null = null;
      let wasteDisplay = "—";

      for (const v of subVals) {
        const code = metricById.get(v.metric_id)?.code;
        const num = v.value !== null ? Number(v.value) : null;
        if (num === null || Number.isNaN(num)) continue;

        if (code === "electricity") electricityKwh = num;
        else if (code === "diesel") dieselLitres = num;
        else if (code === "petrol") petrolLitres = num;
        else if (code === "lpg") lpgKg = num;
        else if (code === "water") waterM3 = num;
        else if (code === "waste") {
          const isTonnes = v.unit.toLowerCase().includes("tonne");
          wasteKg = isTonnes ? num * 1000 : num;
          wasteDisplay = `${num.toLocaleString()} ${v.unit}`;
        }
      }

      return {
        id: sub.id,
        submissionId: sub.id,
        supplierId: sup.id,
        supplierName: sup.name,
        supplierCode: sup.code,
        industry: sup.industry ?? "Unspecified",
        reportingPeriod: req?.reporting_period ?? "Unspecified",
        approvedDate: (sub.approved_at ?? sub.updated_at).slice(0, 10),
        electricityKwh,
        dieselLitres,
        petrolLitres,
        lpgKg,
        waterM3,
        wasteKg,
        wasteDisplay,
        verificationStatus: summarizeVerification(subVals.map((v) => v.verification_status)),
      };
    })
    .filter((r): r is ApprovedSupplierReportRow => r !== null);

  return { configured: true, rows, timeline, metrics };
}
