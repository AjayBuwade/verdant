import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { UserRole } from "@/types/database";
import { getSupabaseEnv } from "./config";

const AUTH_ROUTES = ["/login", "/signup", "/forgot-password", "/reset-password"];
const ADMIN_ONLY_PREFIXES = ["/onboarding", "/requests/new", "/settings/organization", "/settings/users"];

function isAuthRoute(pathname: string) {
  return AUTH_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

function isSupplierRoute(pathname: string) {
  return pathname === "/supplier" || pathname.startsWith("/supplier/");
}

function isAdminOnlyRoute(pathname: string) {
  return ADMIN_ONLY_PREFIXES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

export async function updateSession(request: NextRequest) {
  const { url, anonKey, isConfigured } = getSupabaseEnv();
  const pathname = request.nextUrl.pathname;

  if (!isConfigured) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const publicAuthCallback = pathname.startsWith("/auth/") || pathname.startsWith("/api/");
  if (publicAuthCallback) {
    return response;
  }

  if (!user) {
    if (isAuthRoute(pathname)) {
      return response;
    }
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    if (pathname !== "/") {
      loginUrl.searchParams.set("next", pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  // Fetch verified role & onboarding status from PostgreSQL
  const { data: profile } = await supabase
    .from("profiles")
    .select("role, organization_id")
    .eq("id", user.id)
    .maybeSingle<{ role: UserRole; organization_id: string | null }>();

  const role: UserRole = profile?.role ?? "enterprise_admin";

  // Suppliers are strictly isolated in their Supplier Portal
  if (role === "supplier") {
    if (!isSupplierRoute(pathname) && pathname !== "/reset-password") {
      const supplierUrl = request.nextUrl.clone();
      supplierUrl.pathname = "/supplier/dashboard";
      supplierUrl.search = "";
      return NextResponse.redirect(supplierUrl);
    }
    return response;
  }

  // Enterprise users should not access /supplier/* or auth pages (except /reset-password)
  if (isSupplierRoute(pathname) || (isAuthRoute(pathname) && pathname !== "/reset-password")) {
    const dashUrl = request.nextUrl.clone();
    dashUrl.pathname = "/dashboard";
    dashUrl.search = "";
    return NextResponse.redirect(dashUrl);
  }

  // Reviewers cannot access admin-only routes
  if (role === "enterprise_reviewer" && isAdminOnlyRoute(pathname)) {
    const dashUrl = request.nextUrl.clone();
    dashUrl.pathname = "/dashboard";
    dashUrl.search = "";
    return NextResponse.redirect(dashUrl);
  }

  // Prevent incomplete onboarding from being bypassed by enterprise admins
  if (role === "enterprise_admin" && profile?.organization_id) {
    const { data: org } = await supabase
      .from("organizations")
      .select("onboarding_completed")
      .eq("id", profile.organization_id)
      .maybeSingle<{ onboarding_completed: boolean }>();

    if (org && !org.onboarding_completed && !pathname.startsWith("/onboarding") && pathname !== "/reset-password") {
      const onboardingUrl = request.nextUrl.clone();
      onboardingUrl.pathname = "/onboarding";
      onboardingUrl.search = "";
      return NextResponse.redirect(onboardingUrl);
    }
  }

  return response;
}
