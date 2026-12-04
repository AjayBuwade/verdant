import { redirect } from "next/navigation";
import { UsersSettingsClient, type ManagedUserRow } from "@/components/settings/UsersSettingsClient";
import { createClient, getServerAuthContext } from "@/lib/supabase/server";
import type { ProfileRow, TeamInvitationRow } from "@/types/database";

export default async function UsersSettingsPage() {
  const ctx = await getServerAuthContext();

  if (ctx.configured && !ctx.userId) {
    redirect("/login");
  }
  if (ctx.configured && ctx.profile?.role !== "enterprise_admin") {
    redirect("/settings/profile");
  }

  const organizationId = ctx.organization?.id ?? ctx.profile?.organization_id ?? "";
  const rows: ManagedUserRow[] = [];

  if (ctx.configured && organizationId) {
    const supabase = await createClient();
    if (supabase) {
      const [{ data: memberData }, { data: inviteData }] = await Promise.all([
        supabase
          .from("profiles")
          .select("*")
          .eq("organization_id", organizationId)
          .in("role", ["enterprise_admin", "enterprise_reviewer"])
          .order("created_at", { ascending: true }),
        supabase
          .from("team_invitations")
          .select("*")
          .eq("organization_id", organizationId)
          .in("role", ["enterprise_admin", "enterprise_reviewer"])
          .order("created_at", { ascending: false }),
      ]);

      const members = (memberData ?? []) as ProfileRow[];
      const invites = (inviteData ?? []) as TeamInvitationRow[];
      const memberEmails = new Set(members.map((m) => m.email.toLowerCase()));

      for (const m of members) {
        rows.push({
          id: m.id,
          source: "profile",
          name: m.full_name || m.email.split("@")[0],
          email: m.email,
          role: m.role === "enterprise_admin" ? "enterprise_admin" : "enterprise_reviewer",
          invitationStatus: "accepted",
          lastActiveAt: m.last_active_at ?? m.updated_at,
        });
      }

      for (const inv of invites) {
        if (inv.status === "accepted" && memberEmails.has(inv.email.toLowerCase())) continue;
        rows.push({
          id: inv.id,
          source: "invitation",
          name: "Pending Invite",
          email: inv.email,
          role: inv.role === "enterprise_admin" ? "enterprise_admin" : "enterprise_reviewer",
          invitationStatus: inv.status,
          lastActiveAt: null,
        });
      }
    }
  }

  return (
    <UsersSettingsClient
      configured={ctx.configured}
      organizationId={organizationId}
      currentUserId={ctx.userId}
      initialUsers={rows}
    />
  );
}
