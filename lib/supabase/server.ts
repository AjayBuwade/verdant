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
 * Never trusts client-supplied role values.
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

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle<ProfileRow>();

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
