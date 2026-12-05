"use client";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { FormField, Input, Select } from "@/components/ui/FormField";
import { Modal } from "@/components/ui/Modal";
import { createClient } from "@/lib/supabase/client";
import { triggerEmailNotification } from "@/lib/email/client";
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
      setServerError("Contact email is required to send a supplier invitation.");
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
        const { error: inviteError } = await supabase.from("team_invitations").upsert(
          {
            organization_id: organizationId,
            email: saved.contact_email.toLowerCase(),
            role: "supplier",
            supplier_id: saved.id,
            status: "pending",
            invited_by: userId,
          },
          { onConflict: "organization_id,email" },
        );

        if (inviteError) {
          toast.warning(`Supplier saved, but invitation failed: ${inviteError.message}`);
        } else {
          const emailRes = await triggerEmailNotification({
            kind: "supplier_invite",
            recipients: [saved.contact_email],
            supplierName: saved.name,
          });
          toast.success(
            emailRes.sent
              ? `Supplier saved and invitation emailed to ${saved.contact_email}.`
              : `Supplier saved and invitation recorded for ${saved.contact_email}.`,
          );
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

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? "Edit Supplier" : "Add Supplier"}
      description={
        isEditing
          ? "Update supplier contact and classification details."
          : "Register a new supplier in your organization directory."
      }
      className="max-w-xl"
    >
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
    </Modal>
  );
}
