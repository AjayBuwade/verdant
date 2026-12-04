import { redirect } from "next/navigation";
import { getServerAuthContext } from "@/lib/supabase/server";

export default async function SettingsIndexPage() {
  const ctx = await getServerAuthContext();

  if (ctx.configured && ctx.profile?.role === "enterprise_reviewer") {
    redirect("/settings/profile");
  }

  redirect("/settings/organization");
}
