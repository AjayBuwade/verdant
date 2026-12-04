import { redirect } from "next/navigation";
import { ProfileSettingsClient } from "@/components/settings/ProfileSettingsClient";
import { ORG } from "@/lib/data";
import { getServerAuthContext } from "@/lib/supabase/server";

export default async function ProfileSettingsPage() {
  const ctx = await getServerAuthContext();

  if (ctx.configured && !ctx.userId) {
    redirect("/login");
  }
  if (ctx.configured && ctx.profile?.role === "supplier") {
    redirect("/supplier/dashboard");
  }

  return (
    <ProfileSettingsClient
      configured={ctx.configured}
      userId={ctx.userId}
      initialFullName={ctx.profile?.full_name ?? ORG.user}
      initialEmail={ctx.profile?.email ?? ctx.email ?? "demo@verdant.local"}
      initialAvatarUrl={ctx.profile?.avatar_url ?? ""}
    />
  );
}
