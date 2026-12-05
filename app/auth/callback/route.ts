import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getRoleHomePath } from "@/lib/utils";
import type { UserRole } from "@/types/database";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next");
  const errorDescription = searchParams.get("error_description") ?? searchParams.get("error");

  if (errorDescription) {
    return NextResponse.redirect(
      `${origin}/login?authError=${encodeURIComponent(errorDescription)}`,
    );
  }

  const supabase = await createClient();
  if (!supabase || !code) {
    return NextResponse.redirect(`${origin}/login`);
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    const msg = error?.message ?? "Verification link could not be completed. Please sign in or request a new link.";
    return NextResponse.redirect(`${origin}/login?authError=${encodeURIComponent(msg)}`);
  }

  if (next && next.startsWith("/reset-password")) {
    return NextResponse.redirect(`${origin}${next}`);
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, organization_id")
    .eq("id", data.user.id)
    .maybeSingle<{ role: UserRole; organization_id: string | null }>();

  const role: UserRole = profile?.role ?? "enterprise_admin";
  if (role === "supplier") {
    return NextResponse.redirect(`${origin}/supplier/dashboard`);
  }

  if (role === "enterprise_admin" && profile?.organization_id) {
    const { data: org } = await supabase
      .from("organizations")
      .select("onboarding_completed")
      .eq("id", profile.organization_id)
      .maybeSingle<{ onboarding_completed: boolean }>();

    if (org && !org.onboarding_completed) {
      return NextResponse.redirect(`${origin}/onboarding`);
    }
  }

  return NextResponse.redirect(`${origin}${getRoleHomePath(role)}`);
}
