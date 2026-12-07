import { notFound } from "next/navigation";
import { SupplierConfirmClient } from "@/components/supplier/SupplierConfirmClient";
import { getServerAuthContext } from "@/lib/supabase/server";
import { getSupplierSubmissionBundle } from "@/lib/supplier/portal-server";

export default async function SupplierConfirmSubmissionPage({
  params,
}: {
  params: Promise<{ submissionId: string }>;
}) {
  const [{ submissionId }, ctx] = await Promise.all([params, getServerAuthContext()]);
  const { configured, userId, bundle } = await getSupplierSubmissionBundle(ctx, submissionId);

  if (!bundle) {
    notFound();
  }

  return (
    <SupplierConfirmClient
      configured={configured}
      userId={userId}
      initialBundle={bundle}
    />
  );
}
