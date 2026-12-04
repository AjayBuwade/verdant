"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Building2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { FormField, Input, Select, Textarea } from "@/components/ui/FormField";
import { createClient } from "@/lib/supabase/client";
import type { OrganizationRow } from "@/types/database";

const orgSettingsSchema = z.object({
  name: z.string().trim().min(2, "Organization name is required"),
  industry: z.string().trim().optional(),
  country: z.string().trim().optional(),
  address: z.string().trim().optional(),
  website: z
    .string()
    .trim()
    .url("Enter a valid URL (e.g. https://company.com)")
    .optional()
    .or(z.literal("")),
  logo_url: z
    .string()
    .trim()
    .url("Enter a valid image URL")
    .optional()
    .or(z.literal("")),
});

type OrgSettingsValues = z.infer<typeof orgSettingsSchema>;

const INDUSTRIES = [
  "Manufacturing",
  "Metals & Mining",
  "Chemicals",
  "Packaging",
  "Electronics",
  "Textiles & Apparel",
  "Energy & Utilities",
  "Logistics",
  "Food & Agriculture",
  "Other",
];

export function OrganizationSettingsClient({
  configured,
  organization,
}: {
  configured: boolean;
  organization: OrganizationRow;
}) {
  const router = useRouter();
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<OrgSettingsValues>({
    resolver: zodResolver(orgSettingsSchema),
    defaultValues: {
      name: organization.name,
      industry: organization.industry ?? "",
      country: organization.country ?? "",
      address: organization.address ?? "",
      website: organization.website ?? "",
      logo_url: organization.logo_url ?? "",
    },
  });

  const logoPreview = watch("logo_url");

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !configured || !organization.id) return;

    setUploadingLogo(true);
    try {
      const supabase = createClient();
      const ext = file.name.split(".").pop() || "png";
      const path = `${organization.id}/logo-${Date.now()}.${ext}`;

      const { error } = await supabase.storage
        .from("organization-logos")
        .upload(path, file, { upsert: true });

      if (error) {
        toast.error(
          `Logo upload unavailable (${error.message}). You can paste an image URL below instead.`,
        );
        return;
      }

      const { data: pub } = supabase.storage.from("organization-logos").getPublicUrl(path);
      setValue("logo_url", pub.publicUrl, { shouldDirty: true, shouldValidate: true });
      toast.success("Logo uploaded. Click Save Changes to persist.");
    } finally {
      setUploadingLogo(false);
    }
  }

  async function onSubmit(values: OrgSettingsValues) {
    if (!configured || !organization.id) {
      toast.info("Connect Supabase in .env.local to save organization settings.");
      return;
    }

    const supabase = createClient();
    const { error } = await supabase
      .from("organizations")
      .update({
        name: values.name.trim(),
        industry: values.industry?.trim() || null,
        country: values.country?.trim() || null,
        address: values.address?.trim() || null,
        website: values.website?.trim() || null,
        logo_url: values.logo_url?.trim() || null,
      })
      .eq("id", organization.id);

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success("Organization settings saved.");
    router.refresh();
  }

  return (
    <Card title="Organization Profile">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        {/* Logo */}
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-surface/50 p-4">
          <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-card">
            {logoPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoPreview} alt="Organization logo" className="size-full object-cover" />
            ) : (
              <Building2 size={24} className="text-muted" />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line bg-card px-3 text-xs font-medium text-ink hover:bg-surface">
                <Upload size={14} />
                {uploadingLogo ? "Uploading..." : "Upload Logo"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  disabled={!configured || uploadingLogo}
                  onChange={handleLogoUpload}
                />
              </label>
              <span className="text-xs text-muted">Or paste a public logo URL</span>
            </div>
            <Input
              placeholder="https://example.com/logo.png"
              aria-label="Logo URL"
              {...register("logo_url")}
            />
            {errors.logo_url && <p className="text-xs text-red">{errors.logo_url.message}</p>}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Organization Name" htmlFor="org-name" error={errors.name?.message} required>
            <Input id="org-name" {...register("name")} />
          </FormField>

          <FormField label="Industry" htmlFor="org-industry" error={errors.industry?.message}>
            <Select id="org-industry" {...register("industry")}>
              <option value="">Select industry</option>
              {INDUSTRIES.map((ind) => (
                <option key={ind} value={ind}>
                  {ind}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField label="Country" htmlFor="org-country" error={errors.country?.message}>
            <Input id="org-country" placeholder="India" {...register("country")} />
          </FormField>

          <FormField label="Website" htmlFor="org-website" error={errors.website?.message}>
            <Input id="org-website" type="url" placeholder="https://company.com" {...register("website")} />
          </FormField>
        </div>

        <FormField label="Address" htmlFor="org-address" error={errors.address?.message}>
          <Textarea id="org-address" rows={3} placeholder="Registered office address..." {...register("address")} />
        </FormField>

        <div className="flex justify-end border-t border-line pt-4">
          <Button type="submit" loading={isSubmitting} disabled={!configured || (!isDirty && !uploadingLogo)}>
            Save Changes
          </Button>
        </div>
      </form>
    </Card>
  );
}
