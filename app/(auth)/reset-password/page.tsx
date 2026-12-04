"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { SupabaseNotice } from "@/components/auth/SupabaseNotice";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/client";
import { getRoleHomePath } from "@/lib/utils";
import type { UserRole } from "@/types/database";

const resetSchema = z
  .object({
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

type ResetValues = z.infer<typeof resetSchema>;

export default function ResetPasswordPage() {
  const router = useRouter();
  const { isConfigured } = getSupabaseEnv();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetValues>({
    resolver: zodResolver(resetSchema),
  });

  async function onSubmit(values: ResetValues) {
    setServerError(null);
    if (!isConfigured) {
      setServerError("Supabase is not configured yet.");
      return;
    }

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.updateUser({ password: values.password });
      if (error) {
        setServerError(error.message);
        return;
      }

      toast.success("Password updated successfully.");

      const userId = data.user?.id;
      if (userId) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", userId)
          .maybeSingle<{ role: UserRole }>();
        router.push(getRoleHomePath(profile?.role));
      } else {
        router.push("/login");
      }
      router.refresh();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Unable to update password.");
    }
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-ink">Set a new password</h1>
        <p className="mt-1 text-sm text-muted">Choose a strong password for your Verdant account.</p>
      </div>

      {!isConfigured && <SupabaseNotice />}

      {serverError && (
        <div className="mb-4 rounded-xl border border-red/20 bg-tint-red px-3.5 py-2.5 text-sm text-red" role="alert">
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <FormField label="New password" htmlFor="password" error={errors.password?.message} required>
          <PasswordInput id="password" autoComplete="new-password" placeholder="Minimum 8 characters" {...register("password")} />
        </FormField>

        <FormField label="Confirm new password" htmlFor="confirmPassword" error={errors.confirmPassword?.message} required>
          <PasswordInput id="confirmPassword" autoComplete="new-password" placeholder="Re-enter password" {...register("confirmPassword")} />
        </FormField>

        <Button type="submit" className="w-full" loading={isSubmitting} disabled={!isConfigured}>
          Update password
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        <Link href="/login" className="font-medium text-accent hover:underline">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
