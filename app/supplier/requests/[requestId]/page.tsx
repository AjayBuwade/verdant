import { notFound } from "next/navigation";
import { SupplierRequestDetailClient } from "@/components/supplier/SupplierRequestDetailClient";
import { getServerAuthContext } from "@/lib/supabase/server";
import { getSupplierRequestDetail } from "@/lib/supplier/portal-server";

export default async function SupplierRequestDetailPage({
  params,
}: {
  params: Promise<{ requestId: string }>;
}) {
  const [{ requestId }, ctx] = await Promise.all([params, getServerAuthContext()]);
  const detail = await getSupplierRequestDetail(ctx, requestId);

  if (!detail.request) {
    notFound();
  }

  return (
    <SupplierRequestDetailClient
      configured={detail.configured}
      initialRequest={detail.request}
      comments={detail.comments}
    />
  );
}
