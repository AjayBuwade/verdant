import { redirect } from "next/navigation";
import { OnboardingWizard } from "@/components/onboarding/OnboardingWizard";
import { createClient, getServerAuthContext } from "@/lib/supabase/server";
import type { SupplierRow, TeamInvitationRow } from "@/types/database";

export default async function OnboardingPage() {
  const ctx = await getServerAuthContext();

  if (ctx.configured && !ctx.userId) {
    redirect("/login");
  }

  if (ctx.configured && ctx.profile?.role === "supplier") {
    redirect("/supplier/dashboard");
  }

  if (ctx.configured && ctx.profile?.role === "enterprise_reviewer") {
    redirect("/dashboard");
  }

  if (ctx.configured && ctx.organization?.onboarding_completed) {
    redirect("/dashboard");
  }

  let initialInvitations: TeamInvitationRow[] = [];
  let initialSuppliers: SupplierRow[] = [];

  if (ctx.configured && ctx.organization) {
    const supabase = await createClient();
    if (supabase) {
      const [{ data: invites }, { data: sups }] = await Promise.all([
        supabase
          .from("team_invitations")
          .select("*")
          .eq("organization_id", ctx.organization.id)
          .neq("role", "supplier")
          .order("created_at", { ascending: false }),
        supabase
          .from("suppliers")
          .select("*")
          .eq("organization_id", ctx.organization.id)
          .order("created_at", { ascending: false }),
      ]);
      initialInvitations = (invites ?? []) as TeamInvitationRow[];
      initialSuppliers = (sups ?? []) as SupplierRow[];
    }
  }

  return (
    <OnboardingWizard
      configured={ctx.configured}
      userId={ctx.userId}
      organization={ctx.organization}
      initialInvitations={initialInvitations}
      initialSuppliers={initialSuppliers}
    />
  );
}
