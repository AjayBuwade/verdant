"use client";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Copy, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { Button } from "@/components/ui/Button";
import { FormField, Input, Select } from "@/components/ui/FormField";
import { Modal } from "@/components/ui/Modal";
import { createClient } from "@/lib/supabase/client";
import { supplierInputSchema, type ValidatedSupplierInput } from "@/lib/suppliers/csv";
import type { SupplierRow } from "@/types/database";

const INDUSTRIES = [
  "Metals",
  "Packaging",
  "Chemicals",
  "Textiles",
  "Electronics",
  "Logistics",
  "Energy",
  "Agriculture",
  "Manufacturing",
  "Other",
];

export function AddSupplierModal({
  open,
  onClose,
  organizationId,
  userId,
  existingCodes,
  initialSupplier,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  organizationId: string;
  userId: string | null;
  existingCodes: string[];
  initialSupplier?: SupplierRow | null;
  onSaved: (supplier: SupplierRow) => void;
}) {
  const isEditing = Boolean(initialSupplier);
  const [submitMode, setSubmitMode] = useState<"save" | "invite">("save");
  const [portalPassword, setPortalPassword] = useState("");
  const [inviteActivationUrl, setInviteActivationUrl] = useState<string | null>(null);
  const [missingServiceKey, setMissingServiceKey] = useState(false);
  const [copied, setCopied] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ValidatedSupplierInput>({
    resolver: zodResolver(supplierInputSchema),
    defaultValues: {
      name: "",
      code: "",
      industry: "",
      country: "",
      city: "",
      contact_person: "",
      contact_email: "",
      phone: "",
    },
  });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    setPortalPassword("");
    setInviteActivationUrl(null);
    setMissingServiceKey(false);
    setCopied(false);

    if (initialSupplier) {
      reset({
        name: initialSupplier.name,
        code: initialSupplier.code,
        industry: initialSupplier.industry ?? "",
        country: initialSupplier.country ?? "",
        city: initialSupplier.city ?? "",
        contact_person: initialSupplier.contact_person ?? "",
        contact_email: initialSupplier.contact_email ?? "",
        phone: initialSupplier.phone ?? "",
      });
    } else {
      reset({
        name: "",
        code: "",
        industry: "",
        country: "",
        city: "",
        contact_person: "",
        contact_email: "",
        phone: "",
      });
    }
  }, [open, initialSupplier, reset]);

  async function submitSupplier(values: ValidatedSupplierInput, invite: boolean) {
    setServerError(null);
    const normalizedCode = values.code.trim().toUpperCase();

    const duplicate = existingCodes.some(
      (c) =>
        c.toUpperCase() === normalizedCode &&
        (!initialSupplier || initialSupplier.code.toUpperCase() !== normalizedCode),
    );
    if (duplicate) {
      setServerError(`Supplier code "${normalizedCode}" already exists in your organization.`);
      return;
    }

    if (invite && !values.contact_email?.trim()) {
      setServerError("Contact email is required to invite or provision supplier login.");
      return;
    }

    if (invite && portalPassword && portalPassword.length < 8) {
      setServerError("Supplier login password must be at least 8 characters.");
      return;
    }

    try {
      const supabase = createClient();
      const payload = {
        organization_id: organizationId,
        name: values.name.trim(),
        code: normalizedCode,
        industry: values.industry?.trim() || null,
        country: values.country?.trim() || null,
        city: values.city?.trim() || null,
        contact_person: values.contact_person?.trim() || null,
        contact_email: values.contact_email?.trim() || null,
        phone: values.phone?.trim() || null,
        ...(invite ? { status: "invited" as const, invited_at: new Date().toISOString() } : {}),
      };

      let saved: SupplierRow;

      if (initialSupplier) {
        const { data, error } = await supabase
          .from("suppliers")
          .update(payload)
          .eq("id", initialSupplier.id)
          .select("*")
          .single<SupplierRow>();

        if (error) {
          setServerError(error.message);
          return;
        }
        saved = data;
      } else {
        const { data, error } = await supabase
          .from("suppliers")
          .insert({
            ...payload,
            status: invite ? "invited" : "active",
            created_by: userId,
          })
          .select("*")
          .single<SupplierRow>();

        if (error) {
          setServerError(
            error.code === "23505"
              ? `Supplier code "${normalizedCode}" already exists in your organization.`
              : error.message,
          );
          return;
        }
        saved = data;
      }

      if (invite && saved.contact_email) {
        const res = await fetch("/api/suppliers/provision-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            supplierId: saved.id,
            email: saved.contact_email,
            ...(portalPassword ? { password: portalPassword } : {}),
          }),
        });

        const result = (await res.json().catch(() => ({}))) as {
          provisioned?: boolean;
          emailed?: boolean;
          missingServiceRoleKey?: boolean;
          activationUrl?: string;
          error?: string;
        };

        if (!res.ok) {
          toast.warning(`Supplier saved, but invitation failed: ${result.error || "Unknown error"}`);
          onSaved(saved);
          onClose();
          return;
        }

        if (result.provisioned) {
          onSaved({ ...saved, status: "active" });
          toast.success(`Supplier saved & login created for ${saved.contact_email}! They can sign in at /login.`);
          onClose();
          return;
        }

        onSaved({ ...saved, status: "invited" });
        if (result.activationUrl) {
          setInviteActivationUrl(result.activationUrl);
          setMissingServiceKey(Boolean(result.missingServiceRoleKey));
          toast.success(
            result.emailed
              ? `Supplier saved and invitation emailed to ${saved.contact_email}.`
              : `Supplier saved! Share the activation link below so they can sign in.`,
          );
          return;
        }
      } else {
        toast.success(isEditing ? "Supplier updated." : "Supplier added.");
      }

      onSaved(saved);
      onClose();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Failed to save supplier.");
    }
  }

  async function copyActivationUrl() {
    if (!inviteActivationUrl) return;
    await navigator.clipboard.writeText(inviteActivationUrl);
    setCopied(true);
    toast.success("Supplier activation link copied.");
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={inviteActivationUrl ? "Supplier Invitation Ready" : isEditing ? "Edit Supplier" : "Add Supplier"}
      description={
        inviteActivationUrl
          ? "Share this link with the supplier so they can activate their Supplier Portal password and sign in."
          : isEditing
            ? "Update supplier contact and classification details."
            : "Register a new supplier and optionally provision their Supplier Portal login."
      }
      className="max-w-xl"
    >
      {inviteActivationUrl ? (
        <div className="space-y-4">
          {missingServiceKey && (
            <div className="rounded-xl border border-amber/30 bg-tint-amber p-3 text-xs text-amber">
              Direct password creation requires <code>SUPABASE_SERVICE_ROLE_KEY</code> in <code>.env.local</code>.
              Until then, use the activation link below (or sign up in an incognito tab with the link) to set the supplier’s password immediately.
            </div>
          )}

          <div className="space-y-2 rounded-xl border border-line bg-surface p-3.5">
            <p className="text-xs font-medium text-muted">Supplier Activation Link</p>
            <div className="flex items-center gap-2">
              <Input readOnly value={inviteActivationUrl} className="font-mono text-xs" />
              <Button type="button" variant="outline" size="sm" onClick={() => void copyActivationUrl()}>
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>

          <div className="flex justify-end border-t border-line pt-4">
            <Button type="button" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      ) : (
        <>
          {serverError && (
            <div className="mb-4 rounded-xl border border-red/20 bg-tint-red px-3.5 py-2.5 text-sm text-red" role="alert">
              {serverError}
            </div>
          )}

          <form
            onSubmit={handleSubmit((values) => submitSupplier(values, submitMode === "invite"))}
            className="space-y-4"
            noValidate
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Supplier Name" htmlFor="sup-name" error={errors.name?.message} required>
                <Input id="sup-name" placeholder="Narmada Steel Works" {...register("name")} />
              </FormField>

              <FormField
                label="Supplier Code"
                htmlFor="sup-code"
                error={errors.code?.message}
                hint="Unique within your organization"
                required
              >
                <Input id="sup-code" placeholder="SUP-001" {...register("code")} />
              </FormField>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <FormField label="Industry" htmlFor="sup-industry" error={errors.industry?.message}>
                <Select id="sup-industry" {...register("industry")}>
                  <option value="">Select industry</option>
                  {INDUSTRIES.map((ind) => (
                    <option key={ind} value={ind}>
                      {ind}
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField label="Country" htmlFor="sup-country" error={errors.country?.message}>
                <Input id="sup-country" placeholder="India" {...register("country")} />
              </FormField>

              <FormField label="City" htmlFor="sup-city" error={errors.city?.message}>
                <Input id="sup-city" placeholder="Pune" {...register("city")} />
              </FormField>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <FormField label="Contact Person" htmlFor="sup-person" error={errors.contact_person?.message}>
                <Input id="sup-person" placeholder="Rohan Mehta" {...register("contact_person")} />
              </FormField>

              <FormField label="Contact Email" htmlFor="sup-email" error={errors.contact_email?.message}>
                <Input id="sup-email" type="email" placeholder="contact@supplier.com" {...register("contact_email")} />
              </FormField>

              <FormField label="Phone Number" htmlFor="sup-phone" error={errors.phone?.message}>
                <Input id="sup-phone" placeholder="+91 98200 11223" {...register("phone")} />
              </FormField>
            </div>

            <div className="rounded-xl border border-line bg-surface/60 p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink">
                <KeyRound size={14} className="text-accent" />
                Supplier Portal Login Password (Optional — used with “Save and Invite”)
              </div>
              <PasswordInput
                value={portalPassword}
                onChange={(e) => setPortalPassword(e.target.value)}
                placeholder="Min 8 chars to create immediate login (requires service role key)"
                autoComplete="new-password"
              />
              <p className="mt-1.5 text-[11px] text-muted">
                Leave blank to generate a self-serve supplier activation link instead.
              </p>
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
              <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="secondary"
                loading={isSubmitting && submitMode === "save"}
                onClick={() => setSubmitMode("save")}
              >
                {isEditing ? "Save Changes" : "Save Supplier"}
              </Button>
              <Button
                type="submit"
                loading={isSubmitting && submitMode === "invite"}
                onClick={() => setSubmitMode("invite")}
              >
                Save and Invite
              </Button>
            </div>
          </form>
        </>
      )}
    </Modal>
  );
}
