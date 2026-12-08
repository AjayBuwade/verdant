"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { FormField, Input } from "@/components/ui/FormField";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { SupabaseNotice } from "@/components/auth/SupabaseNotice";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/client";
import { getRoleHomePath } from "@/lib/utils";
import type { UserRole } from "@/types/database";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
  rememberMe: z.boolean().optional(),
});

type LoginValues = z.infer<typeof loginSchema>;
const REMEMBER_EMAIL_KEY = "verdant_remembered_email";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = searchParams.get("next");
  const authErrorParam = searchParams.get("authError");
  const { isConfigured } = getSupabaseEnv();
  const [serverError, setServerError] = useState<string | null>(authErrorParam);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "", rememberMe: true },
  });

  useEffect(() => {
    const saved = typeof window !== "undefined" ? window.localStorage.getItem(REMEMBER_EMAIL_KEY) : null;
    if (saved) {
      setValue("email", saved);
      setValue("rememberMe", true);
    }
  }, [setValue]);

  async function onSubmit(values: LoginValues) {
    setServerError(null);
    if (!isConfigured) {
      setServerError("Supabase is not configured yet. Add your credentials in .env.local.");
      return;
    }

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      });

      if (error) {
        setServerError(error.message);
        return;
      }

      if (values.rememberMe) {
        window.localStorage.setItem(REMEMBER_EMAIL_KEY, values.email);
      } else {
        window.localStorage.removeItem(REMEMBER_EMAIL_KEY);
      }

      const userId = data.user?.id;
      if (!userId) {
        setServerError("Unable to verify authenticated session.");
        return;
      }

      // Resolve actual user role from PostgreSQL profiles (never trust client-side role)
      let { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role, organization_id")
        .eq("id", userId)
        .maybeSingle<{ role: UserRole; organization_id: string | null }>();

      if (!profileError && (!profile || (profile.role === "enterprise_admin" && !profile.organization_id))) {
        const { data: ensured } = await supabase
          .rpc("ensure_my_profile")
          .maybeSingle<{ role: UserRole; organization_id: string | null }>();
        if (ensured) {
          profile = ensured;
        }
      }

      if (profileError) {
        setServerError(
          `Signed in, but failed to load user profile: ${profileError.message}${profileError.code ? ` (${profileError.code})` : ""}`,
        );
        return;
      }

      if (!profile) {
        setServerError(
          "Signed in, but no profile row exists for this user. Please run supabase/migrations/0005_ensure_profile_and_backfill.sql in Supabase SQL Editor.",
        );
        return;
      }

      const role: UserRole = profile.role;

      // Update last_active_at (best effort)
      try {
        await supabase
          .from("profiles")
          .update({ last_active_at: new Date().toISOString() })
          .eq("id", userId);
      } catch {
        // Non-fatal
      }

      if (role === "supplier") {
        toast.success("Signed in to Supplier Portal.");
        router.push("/supplier/dashboard");
        router.refresh();
        return;
      }

      if (role === "enterprise_admin" && profile?.organization_id) {
        const { data: org } = await supabase
          .from("organizations")
          .select("onboarding_completed")
          .eq("id", profile.organization_id)
          .maybeSingle<{ onboarding_completed: boolean }>();

        if (org && !org.onboarding_completed) {
          toast.success("Continue setting up your workspace.");
          router.push("/onboarding");
          router.refresh();
          return;
        }
      }

      const destination =
        nextParam && nextParam.startsWith("/") && !nextParam.startsWith("/supplier")
          ? nextParam
          : getRoleHomePath(role);

      toast.success("Welcome back to Verdant.");
      router.push(destination);
      router.refresh();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Failed to sign in.");
    }
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-ink">Sign in to your account</h1>
        <p className="mt-1 text-sm text-muted">Enter your work email and password to continue.</p>
      </div>

      {!isConfigured && <SupabaseNotice />}

      {serverError && (
        <div className="mb-4 rounded-xl border border-red/20 bg-tint-red px-3.5 py-2.5 text-sm text-red" role="alert">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <FormField label="Email address" htmlFor="email" error={errors.email?.message} required>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="name@company.com"
            {...register("email")}
          />
        </FormField>

        <FormField label="Password" htmlFor="password" error={errors.password?.message} required>
          <PasswordInput
            id="password"
            autoComplete="current-password"
            placeholder="••••••••"
            {...register("password")}
          />
        </FormField>

        <div className="flex items-center justify-between text-sm">
          <label className="flex cursor-pointer items-center gap-2 text-muted">
            <input
              type="checkbox"
              className="size-4 rounded border-line accent-brand"
              {...register("rememberMe")}
            />
            Remember me
          </label>
          <Link href="/forgot-password" className="font-medium text-accent hover:underline">
            Forgot password?
          </Link>
        </div>

        <Button type="submit" className="w-full" loading={isSubmitting} disabled={!isConfigured}>
          Sign in
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        New enterprise organization?{" "}
        <Link href="/signup" className="font-medium text-accent hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="py-8 text-center text-sm text-muted">Loading sign-in...</div>}>
      <LoginForm />
    </Suspense>
  );
}
