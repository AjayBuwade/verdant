import { redirect } from "next/navigation";
import { NotificationSettingsClient } from "@/components/settings/NotificationSettingsClient";
import { getServerAuthContext } from "@/lib/supabase/server";
import type { NotificationPreferences } from "@/types/database";

const DEFAULT_PREFS: NotificationPreferences = {
  submissions: true,
  reviews: true,
  corrections: true,
  due_reminders: true,
};

export default async function NotificationSettingsPage() {
  const ctx = await getServerAuthContext();

  if (ctx.configured && !ctx.userId) {
    redirect("/login");
  }
  if (ctx.configured && ctx.profile?.role === "supplier") {
    redirect("/supplier/dashboard");
  }

  const prefs: NotificationPreferences = {
    ...DEFAULT_PREFS,
    ...(ctx.profile?.notification_preferences ?? {}),
  };

  return (
    <NotificationSettingsClient
      configured={ctx.configured}
      userId={ctx.userId}
      initialPreferences={prefs}
    />
  );
}
