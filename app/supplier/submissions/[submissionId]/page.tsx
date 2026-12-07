import { notFound } from "next/navigation";
import { SupplierSubmissionStatusClient } from "@/components/supplier/SupplierSubmissionStatusClient";
import { getServerAuthContext } from "@/lib/supabase/server";
import { getSupplierSubmissionBundle } from "@/lib/supplier/portal-server";

export default async function SupplierSubmissionStatusPage({
  params,
}: {
  params: Promise<{ submissionId: string }>;
}) {
  const [{ submissionId }, ctx] = await Promise.all([params, getServerAuthContext()]);
  const { configured, bundle } = await getSupplierSubmissionBundle(ctx, submissionId);

  if (!bundle) {
    notFound();
  }

  return <SupplierSubmissionStatusClient configured={configured} initialBundle={bundle} />;
}
