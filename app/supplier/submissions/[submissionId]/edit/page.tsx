import { notFound } from "next/navigation";
import { SupplierMetricForm } from "@/components/supplier/SupplierMetricForm";
import { getServerAuthContext } from "@/lib/supabase/server";
import {
  getSupplierRequestDetail,
  getSupplierSubmissionBundle,
} from "@/lib/supplier/portal-server";

export default async function SupplierCorrectionEditPage({
  params,
}: {
  params: Promise<{ submissionId: string }>;
}) {
  const [{ submissionId }, ctx] = await Promise.all([params, getServerAuthContext()]);
  const { configured, userId, bundle } = await getSupplierSubmissionBundle(ctx, submissionId);

  if (!bundle) {
    notFound();
  }

  const reqDetail = await getSupplierRequestDetail(ctx, bundle.requestId);
  const request = reqDetail.request ?? {
    requestId: bundle.requestId,
    assignmentId: `${bundle.requestId}-${bundle.supplierId}`,
    title: bundle.requestTitle,
    description: null,
    enterpriseName: bundle.enterpriseName,
    reportingPeriod: bundle.reportingPeriod,
    startDate: null,
    dueDate: bundle.dueDate,
    instructions: bundle.instructions,
    requestStatus: "active" as const,
    supplierRequestStatus: "in_progress" as const,
    submissionId: bundle.submissionId,
    submissionStatus: bundle.status,
    updatedAt: bundle.submittedAt,
    metrics: bundle.values.map((v, index) => ({
      id: v.metricId,
      code: v.metricCode,
      name: v.metricName,
      category: "general",
      unit: v.unit,
      allowedUnits: v.allowedUnits,
      description: null,
      isRequired: v.isRequired,
      sortOrder: index + 1,
    })),
  };

  return (
    <SupplierMetricForm
      mode="edit"
      configured={configured}
      userId={userId}
      organizationId={bundle.organizationId}
      supplierId={bundle.supplierId}
      request={request}
      initialBundle={bundle}
    />
  );
}
