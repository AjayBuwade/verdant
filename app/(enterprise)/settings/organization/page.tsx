import { redirect } from "next/navigation";
import { OrganizationSettingsClient } from "@/components/settings/OrganizationSettingsClient";
import { getServerAuthContext } from "@/lib/supabase/server";
import type { OrganizationRow } from "@/types/database";

export default async function OrganizationSettingsPage() {
  const ctx = await getServerAuthContext();

  if (ctx.configured && !ctx.userId) {
    redirect("/login");
  }
  if (ctx.configured && ctx.profile?.role !== "enterprise_admin") {
    redirect("/settings/profile");
  }

  const organization: OrganizationRow = ctx.organization ?? {
    id: "",
    name: "",
    industry: "",
    country: "",
    company_size: "",
    address: "",
    website: "",
    logo_url: null,
    onboarding_completed: true,
    onboarding_step: 4,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  return (
    <OrganizationSettingsClient
      configured={ctx.configured}
      organization={organization}
    />
  );
}
