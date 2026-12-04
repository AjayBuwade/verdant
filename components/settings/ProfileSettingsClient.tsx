"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Upload, User } from "lucide-react";
import { toast } from "sonner";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { Button } from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { FormField, Input } from "@/components/ui/FormField";
import { createClient } from "@/lib/supabase/client";

const profileSchema = z.object({
  full_name: z.string().trim().min(2, "Full name must be at least 2 characters"),
  avatar_url: z
    .string()
    .trim()
    .url("Enter a valid image URL")
    .optional()
    .or(z.literal("")),
});

const passwordSchema = z
  .object({
    new_password: z.string().min(8, "Password must be at least 8 characters"),
    confirm_password: z.string(),
  })
  .refine((v) => v.new_password === v.confirm_password, {
    path: ["confirm_password"],
    message: "Passwords do not match",
  });

type ProfileValues = z.infer<typeof profileSchema>;
type PasswordValues = z.infer<typeof passwordSchema>;

export function ProfileSettingsClient({
  configured,
  userId,
  initialFullName,
  initialEmail,
  initialAvatarUrl,
}: {
  configured: boolean;
  userId: string | null;
  initialFullName: string;
  initialEmail: string;
  initialAvatarUrl: string;
}) {
  const router = useRouter();
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const profileForm = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      full_name: initialFullName,
      avatar_url: initialAvatarUrl,
    },
  });

  const passwordForm = useForm<PasswordValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { new_password: "", confirm_password: "" },
  });

  const avatarPreview = profileForm.watch("avatar_url");

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !configured || !userId) return;

    setUploadingAvatar(true);
    try {
      const supabase = createClient();
      const ext = file.name.split(".").pop() || "png";
      const path = `${userId}/avatar-${Date.now()}.${ext}`;

      const { error } = await supabase.storage.from("avatars").upload(path, file, { upsert: true });
      if (error) {
        toast.error(
          `Avatar upload unavailable (${error.message}). You can paste an image URL below instead.`,
        );
        return;
      }

      const { data: pub } = supabase.storage.from("avatars").getPublicUrl(path);
      profileForm.setValue("avatar_url", pub.publicUrl, { shouldDirty: true, shouldValidate: true });
      toast.success("Profile image uploaded. Click Save Profile to apply.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function onSaveProfile(values: ProfileValues) {
    if (!configured || !userId) {
      toast.info("Connect Supabase in .env.local to save profile changes.");
      return;
    }

    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: values.full_name.trim(),
        avatar_url: values.avatar_url?.trim() || null,
      })
      .eq("id", userId);

    if (error) {
      toast.error(error.message);
      return;
    }

    await supabase.auth.updateUser({
      data: { full_name: values.full_name.trim() },
    });

    toast.success("Profile updated.");
    router.refresh();
  }

  async function onChangePassword(values: PasswordValues) {
    if (!configured) {
      toast.info("Connect Supabase in .env.local to change your password.");
      return;
    }

    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({
      password: values.new_password,
    });

    if (error) {
      toast.error(error.message);
      return;
    }

    passwordForm.reset();
    toast.success("Password updated successfully.");
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="Profile Information">
        <form onSubmit={profileForm.handleSubmit(onSaveProfile)} className="space-y-4" noValidate>
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-surface/50 p-4">
            <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full border border-line bg-card">
              {avatarPreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarPreview} alt="Profile avatar" className="size-full object-cover" />
              ) : (
                <User size={22} className="text-muted" />
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-card px-3 text-xs font-medium text-ink hover:bg-surface">
                <Upload size={13} />
                {uploadingAvatar ? "Uploading..." : "Upload Photo"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={!configured || uploadingAvatar}
                  onChange={handleAvatarUpload}
                />
              </label>
              <Input
                placeholder="https://example.com/avatar.jpg"
                aria-label="Profile image URL"
                {...profileForm.register("avatar_url")}
              />
              {profileForm.formState.errors.avatar_url && (
                <p className="text-xs text-red">{profileForm.formState.errors.avatar_url.message}</p>
              )}
            </div>
          </div>

          <FormField
            label="Full Name"
            htmlFor="prof-name"
            error={profileForm.formState.errors.full_name?.message}
            required
          >
            <Input id="prof-name" {...profileForm.register("full_name")} />
          </FormField>

          <FormField label="Email Address" htmlFor="prof-email" hint="Managed via Supabase Authentication">
            <Input id="prof-email" value={initialEmail} disabled />
          </FormField>

          <div className="flex justify-end border-t border-line pt-4">
            <Button
              type="submit"
              loading={profileForm.formState.isSubmitting}
              disabled={!configured}
            >
              Save Profile
            </Button>
          </div>
        </form>
      </Card>

      <Card title="Change Password">
        <form onSubmit={passwordForm.handleSubmit(onChangePassword)} className="space-y-4" noValidate>
          <FormField
            label="New Password"
            htmlFor="new-pw"
            error={passwordForm.formState.errors.new_password?.message}
            required
          >
            <PasswordInput
              id="new-pw"
              autoComplete="new-password"
              placeholder="Minimum 8 characters"
              {...passwordForm.register("new_password")}
            />
          </FormField>

          <FormField
            label="Confirm New Password"
            htmlFor="confirm-pw"
            error={passwordForm.formState.errors.confirm_password?.message}
            required
          >
            <PasswordInput
              id="confirm-pw"
              autoComplete="new-password"
              placeholder="Re-enter new password"
              {...passwordForm.register("confirm_password")}
            />
          </FormField>

          <div className="flex justify-end border-t border-line pt-4">
            <Button
              type="submit"
              variant="outline"
              loading={passwordForm.formState.isSubmitting}
              disabled={!configured}
            >
              Change Password
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
