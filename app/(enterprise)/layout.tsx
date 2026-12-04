import { redirect } from "next/navigation";
import AppShell, { type ShellNotification } from "@/components/layout/AppShell";
import { ORG } from "@/lib/data";
import { createClient, getServerAuthContext } from "@/lib/supabase/server";

export default async function EnterpriseLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getServerAuthContext();

  if (ctx.configured && !ctx.userId) {
    redirect("/login");
  }

  if (ctx.configured && ctx.profile?.role === "supplier") {
    redirect("/supplier/dashboard");
  }

  if (
    ctx.configured &&
    ctx.profile?.role === "enterprise_admin" &&
    ctx.organization &&
    !ctx.organization.onboarding_completed
  ) {
    redirect("/onboarding");
  }

  let notifications: ShellNotification[] = [];
  if (ctx.configured && ctx.userId) {
    const supabase = await createClient();
    if (supabase) {
      const { data } = await supabase
        .from("notifications")
        .select("id, title, link, is_read")
        .eq("user_id", ctx.userId)
        .order("created_at", { ascending: false })
        .limit(8);
      notifications = (data ?? []).map((n) => ({
        id: n.id,
        title: n.title,
        link: n.link ?? "/dashboard",
        isRead: n.is_read,
      }));
    }
  }

  const user = ctx.configured && ctx.profile
    ? {
        id: ctx.profile.id,
        fullName: ctx.profile.full_name || ctx.email || "User",
        email: ctx.profile.email || ctx.email || "",
        role: ctx.profile.role,
        avatarUrl: ctx.profile.avatar_url,
      }
    : {
        id: null,
        fullName: ORG.user,
        email: "demo@verdant.local",
        role: "enterprise_admin" as const,
        avatarUrl: null,
      };

  const organization = ctx.configured && ctx.organization
    ? {
        id: ctx.organization.id,
        name: ctx.organization.name,
        logoUrl: ctx.organization.logo_url,
      }
    : {
        id: null,
        name: ORG.name,
        logoUrl: null,
      };

  return (
    <AppShell
      user={user}
      organization={organization}
      notifications={notifications}
      supabaseConfigured={ctx.configured}
    >
      {children}
    </AppShell>
  );
}
