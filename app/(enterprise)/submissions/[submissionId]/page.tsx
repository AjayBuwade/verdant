import { notFound, redirect } from "next/navigation";
import { SubmissionReviewClient } from "@/components/submissions/SubmissionReviewClient";
import { getServerAuthContext } from "@/lib/supabase/server";
import { getEnterpriseSubmissionReviewBundle } from "@/lib/supplier/portal-server";

export default async function EnterpriseSubmissionReviewPage({
  params,
}: {
  params: Promise<{ submissionId: string }>;
}) {
  const [{ submissionId }, ctx] = await Promise.all([params, getServerAuthContext()]);

  if (ctx.configured && !ctx.userId) {
    redirect("/login");
  }
  if (ctx.configured && ctx.profile?.role === "supplier") {
    redirect("/supplier/dashboard");
  }

  const data = await getEnterpriseSubmissionReviewBundle(ctx, submissionId);

  if (!data.bundle) {
    notFound();
  }

  return (
    <SubmissionReviewClient
      configured={data.configured}
      userId={data.userId}
      userName={data.userName}
      canReview={data.canReview}
      initialBundle={data.bundle}
    />
  );
}
