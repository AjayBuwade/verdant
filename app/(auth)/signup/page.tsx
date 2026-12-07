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
import type { UserRole } from "@/types/database";

const baseSignupSchema = z
  .object({
    fullName: z.string().trim().min(2, "Full name must be at least 2 characters"),
    organizationName: z.string().trim().optional(),
    email: z.string().trim().email("Enter a valid email address"),
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

type SignupValues = z.infer<typeof baseSignupSchema>;

function SignupForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const inviteMode = searchParams.get("invite"); // "supplier" | "team" | null
  const invitedEmail = searchParams.get("email") ?? "";
  const supplierName = searchParams.get("supplier") ?? "";
  const isSupplierInvite = inviteMode === "supplier";
  const isInvited = inviteMode === "supplier" || inviteMode === "team";

  const { isConfigured } = getSupabaseEnv();
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SignupValues>({
    resolver: zodResolver(baseSignupSchema),
    defaultValues: {
      fullName: supplierName,
      organizationName: "",
      email: invitedEmail,
      password: "",
      confirmPassword: "",
    },
  });

  useEffect(() => {
    if (invitedEmail) setValue("email", invitedEmail);
    if (supplierName) setValue("fullName", supplierName);
  }, [invitedEmail, supplierName, setValue]);

  async function onSubmit(values: SignupValues) {
    setServerError(null);
    if (!isInvited && (!values.organizationName || values.organizationName.trim().length < 2)) {
      setError("organizationName", {
        type: "manual",
        message: "Organization name must be at least 2 characters",
      });
      return;
    }

    if (!isConfigured) {
      setServerError("Supabase is not configured yet.");
      return;
    }

    try {
      const supabase = createClient();
      const redirectTo = `${window.location.origin}/auth/callback`;
      const { data, error } = await supabase.auth.signUp({
        email: values.email.trim(),
        password: values.password,
        options: {
          emailRedirectTo: redirectTo,
          data: {
            full_name: values.fullName.trim(),
            ...(values.organizationName?.trim()
              ? { organization_name: values.organizationName.trim() }
              : {}),
          },
        },
      });

      if (error) {
        setServerError(error.message);
        return;
      }

      if (data.session && data.user) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", data.user.id)
          .maybeSingle<{ role: UserRole }>();

        const role = profile?.role;
        if (role === "supplier") {
          toast.success("Supplier portal account activated.");
          router.push("/supplier/dashboard");
        } else if (role === "enterprise_reviewer") {
          toast.success("Workspace account activated.");
          router.push("/dashboard");
        } else {
          toast.success("Workspace account created.");
          router.push("/onboarding");
        }
        router.refresh();
      } else {
        setConfirmationEmail(values.email);
      }
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Unable to create account.");
    }
  }

  if (confirmationEmail) {
    return (
      <div className="space-y-4 text-center">
        <h1 className="text-xl font-semibold text-ink">Check your email</h1>
        <p className="text-sm text-muted">
          We sent a verification link to <span className="font-medium text-ink">{confirmationEmail}</span>. Confirm your email to continue.
        </p>
        <Link
          href="/login"
          className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-brand px-4 text-sm font-medium text-white hover:bg-brand-btn"
        >
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-ink">
          {isSupplierInvite
            ? "Activate Supplier Portal Account"
            : isInvited
              ? "Join Enterprise Workspace"
              : "Create enterprise workspace"}
        </h1>
        <p className="mt-1 text-sm text-muted">
          {isSupplierInvite
            ? "Set a password for your invited supplier email to access your data requests."
            : isInvited
              ? "Set your password using your invited work email."
              : "Set up your organization to collect and verify supplier data."}
        </p>
      </div>

      {!isConfigured && <SupabaseNotice />}

      {serverError && (
        <div className="mb-4 rounded-xl border border-red/20 bg-tint-red px-3.5 py-2.5 text-sm text-red" role="alert">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <FormField label="Full name" htmlFor="fullName" error={errors.fullName?.message} required>
          <Input id="fullName" placeholder="Ajay Sharma" {...register("fullName")} />
        </FormField>

        {!isInvited && (
          <FormField label="Organization name" htmlFor="organizationName" error={errors.organizationName?.message} required>
            <Input id="organizationName" placeholder="Northwind Manufacturing" {...register("organizationName")} />
          </FormField>
        )}

        <FormField
          label={isSupplierInvite ? "Supplier contact email" : "Work email"}
          htmlFor="email"
          error={errors.email?.message}
          hint={isInvited ? "Use the exact email address that received the invitation" : undefined}
          required
        >
          <Input id="email" type="email" autoComplete="email" placeholder="name@company.com" {...register("email")} />
        </FormField>

        <FormField label="Password" htmlFor="password" error={errors.password?.message} required>
          <PasswordInput id="password" autoComplete="new-password" placeholder="Minimum 8 characters" {...register("password")} />
        </FormField>

        <FormField label="Confirm password" htmlFor="confirmPassword" error={errors.confirmPassword?.message} required>
          <PasswordInput id="confirmPassword" autoComplete="new-password" placeholder="Re-enter password" {...register("confirmPassword")} />
        </FormField>

        <Button type="submit" className="w-full" loading={isSubmitting} disabled={!isConfigured}>
          {isSupplierInvite ? "Activate Supplier Account" : "Create account"}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-accent hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={<div className="py-8 text-center text-sm text-muted">Loading sign-up...</div>}>
      <SignupForm />
    </Suspense>
  );
}
