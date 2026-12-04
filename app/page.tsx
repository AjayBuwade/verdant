import { redirect } from "next/navigation";
import { getServerAuthContext } from "@/lib/supabase/server";
import { getRoleHomePath } from "@/lib/utils";

export default async function Home() {
  const ctx = await getServerAuthContext();

  if (!ctx.configured) {
    redirect("/dashboard");
  }

  if (!ctx.userId) {
    redirect("/login");
  }

  if (ctx.profile?.role === "enterprise_admin" && ctx.organization && !ctx.organization.onboarding_completed) {
    redirect("/onboarding");
  }

  redirect(getRoleHomePath(ctx.profile?.role));
}
