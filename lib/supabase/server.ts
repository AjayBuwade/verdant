import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";
import type { OrganizationRow, ProfileRow } from "@/types/database";
import { getSupabaseEnv } from "./config";

export async function createClient() {
  const { url, anonKey, isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return null;
  }

  const cookieStore = await cookies();
  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component where setting cookies is a no-op; middleware handles refresh.
        }
      },
    },
  });
}

export interface ServerAuthContext {
  configured: boolean;
  userId: string | null;
  email: string | null;
  profile: ProfileRow | null;
  organization: OrganizationRow | null;
}

/**
 * Resolve authenticated user, database profile, and organization on the server.
 * Never trusts client-supplied role values. Self-heals missing profiles via ensure_my_profile() RPC.
 */
export const getServerAuthContext = cache(async (): Promise<ServerAuthContext> => {
  const { isConfigured } = getSupabaseEnv();
  if (!isConfigured) {
    return { configured: false, userId: null, email: null, profile: null, organization: null };
  }

  const supabase = await createClient();
  if (!supabase) {
    return { configured: false, userId: null, email: null, profile: null, organization: null };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { configured: true, userId: null, email: null, profile: null, organization: null };
  }

  let { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle<ProfileRow>();

  if (!profile || (profile.role === "enterprise_admin" && !profile.organization_id)) {
    const { data: ensured } = await supabase.rpc("ensure_my_profile").maybeSingle<ProfileRow>();
    if (ensured) {
      profile = ensured;
    } else {
      const { data: refetched } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle<ProfileRow>();
      profile = refetched ?? profile;
    }
  }

  let organization: OrganizationRow | null = null;
  if (profile?.organization_id) {
    const { data: org } = await supabase
      .from("organizations")
      .select("*")
      .eq("id", profile.organization_id)
      .maybeSingle<OrganizationRow>();
    organization = org ?? null;
  }

  return {
    configured: true,
    userId: user.id,
    email: user.email ?? null,
    profile: profile ?? null,
    organization,
  };
});
