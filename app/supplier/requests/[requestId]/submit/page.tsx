import { notFound } from "next/navigation";
import { SupplierMetricForm } from "@/components/supplier/SupplierMetricForm";
import { getServerAuthContext } from "@/lib/supabase/server";
import { loadInitialSubmissionForRequest } from "@/lib/supplier/portal-server";

export default async function SupplierSubmitRequestPage({
  params,
  searchParams,
}: {
  params: Promise<{ requestId: string }>;
  searchParams: Promise<{ mode?: string }>;
}) {
  const [{ requestId }, { mode }, ctx] = await Promise.all([
    params,
    searchParams,
    getServerAuthContext(),
  ]);
  const data = await loadInitialSubmissionForRequest(ctx, requestId);

  if (!data.request) {
    notFound();
  }

  return (
    <SupplierMetricForm
      mode="submit"
      initialInputMode={mode === "scan" ? "scan" : "manual"}
      configured={data.configured}
      userId={data.userId}
      organizationId={data.organizationId}
      supplierId={data.supplierId}
      request={data.request}
      initialBundle={data.existingBundle}
    />
  );
}
