import { redirect } from "next/navigation";
import { SettingsTabs } from "@/components/settings/SettingsTabs";
import { getServerAuthContext } from "@/lib/supabase/server";
import type { UserRole } from "@/types/database";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getServerAuthContext();

  if (ctx.configured && !ctx.userId) {
    redirect("/login");
  }
  if (ctx.configured && ctx.profile?.role === "supplier") {
    redirect("/supplier/dashboard");
  }

  const role: UserRole =
    ctx.configured && ctx.profile ? ctx.profile.role : "enterprise_admin";

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-ink">Settings</h1>
        <p className="text-sm text-muted">
          Manage your workspace configuration, team access, profile, and alert preferences.
        </p>
      </div>
      <SettingsTabs role={role} />
      {children}
    </div>
  );
}
