"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Plus,
  Send,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { FormField, Input, Select } from "@/components/ui/FormField";
import { RoleBadge } from "@/components/ui/StatusBadge";
import { AddSupplierModal } from "@/components/suppliers/AddSupplierModal";
import { CsvImportModal } from "@/components/suppliers/CsvImportModal";
import { createClient } from "@/lib/supabase/client";
import { triggerEmailNotification } from "@/lib/email/client";
import type { OrganizationRow, SupplierRow, TeamInvitationRow, UserRole } from "@/types/database";

const orgSchema = z.object({
  name: z.string().trim().min(2, "Organization name is required"),
  industry: z.string().trim().min(1, "Select an industry"),
  country: z.string().trim().min(2, "Country is required"),
  company_size: z.string().trim().min(1, "Select company size"),
  website: z
    .string()
    .trim()
    .url("Enter a valid URL (e.g. https://company.com)")
    .optional()
    .or(z.literal("")),
});

type OrgValues = z.infer<typeof orgSchema>;

const STEPS = [
  { id: 1, title: "Organization Details" },
  { id: 2, title: "Invite Team Members" },
  { id: 3, title: "Add Suppliers" },
  { id: 4, title: "Workspace Ready" },
];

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

const COMPANY_SIZES = ["1-50", "51-200", "201-1000", "1000+"];

type DraftInvite = { email: string; role: "enterprise_reviewer" | "enterprise_admin" };

export function OnboardingWizard({
  configured,
  userId,
  organization,
  initialInvitations,
  initialSuppliers,
}: {
  configured: boolean;
  userId: string | null;
  organization: OrganizationRow | null;
  initialInvitations: TeamInvitationRow[];
  initialSuppliers: SupplierRow[];
}) {
  const router = useRouter();
  const [step, setStep] = useState<number>(() => {
    const s = organization?.onboarding_step ?? 1;
    return s >= 1 && s <= 4 ? s : 1;
  });

  const [invitations, setInvitations] = useState<TeamInvitationRow[]>(initialInvitations);
  const [draftInvites, setDraftInvites] = useState<DraftInvite[]>([
    { email: "", role: "enterprise_reviewer" },
  ]);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [sendingInvites, setSendingInvites] = useState(false);

  const [suppliers, setSuppliers] = useState<SupplierRow[]>(initialSuppliers);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [completing, setCompleting] = useState(false);

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting: savingOrg },
  } = useForm<OrgValues>({
    resolver: zodResolver(orgSchema),
    defaultValues: {
      name: organization?.name ?? "",
      industry: organization?.industry ?? "",
      country: organization?.country ?? "",
      company_size: organization?.company_size ?? "",
      website: organization?.website ?? "",
    },
  });

  async function persistStep(nextStep: number, extra: Partial<OrganizationRow> = {}) {
    if (!configured || !organization) {
      setStep(nextStep);
      return true;
    }
    const supabase = createClient();
    const { error } = await supabase
      .from("organizations")
      .update({
        ...extra,
        onboarding_step: Math.max(nextStep, organization.onboarding_step ?? 1),
      })
      .eq("id", organization.id);

    if (error) {
      toast.error(error.message);
      return false;
    }
    setStep(nextStep);
    return true;
  }

  async function onSaveOrgDetails(values: OrgValues) {
    const ok = await persistStep(2, {
      name: values.name,
      industry: values.industry,
      country: values.country,
      company_size: values.company_size,
      website: values.website || null,
    });
    if (ok) toast.success("Organization details saved.");
  }

  function updateDraft(index: number, patch: Partial<DraftInvite>) {
    setDraftInvites((prev) => prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)));
  }

  function addDraftRow() {
    setDraftInvites((prev) => [...prev, { email: "", role: "enterprise_reviewer" }]);
  }

  function removeDraftRow(index: number) {
    setDraftInvites((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== index) : prev));
  }

  async function handleSendInvitesAndNext() {
    setInviteError(null);
    const nonEmpty = draftInvites.filter((d) => d.email.trim() !== "");

    for (const row of nonEmpty) {
      const parsed = z.string().email().safeParse(row.email.trim());
      if (!parsed.success) {
        setInviteError(`Invalid email address: "${row.email}"`);
        return;
      }
    }

    if (!configured || !organization) {
      await persistStep(3);
      return;
    }

    if (nonEmpty.length > 0) {
      setSendingInvites(true);
      try {
        const supabase = createClient();
        const payload = nonEmpty.map((d) => ({
          organization_id: organization.id,
          email: d.email.trim().toLowerCase(),
          role: d.role as UserRole,
          status: "pending" as const,
          invited_by: userId,
        }));

        const { data, error } = await supabase
          .from("team_invitations")
          .upsert(payload, { onConflict: "organization_id,email" })
          .select("*");

        if (error) {
          setInviteError(error.message);
          return;
        }

        const merged = [...((data ?? []) as TeamInvitationRow[])];
        const newEmails = new Set(merged.map((m) => m.email.toLowerCase()));
        setInvitations((prev) => [...merged, ...prev.filter((p) => !newEmails.has(p.email.toLowerCase()))]);
        setDraftInvites([{ email: "", role: "enterprise_reviewer" }]);
        await Promise.all([
          ...(["enterprise_reviewer", "enterprise_admin"] as const).map(async (roleKey) => {
            const group = nonEmpty.filter((d) => d.role === roleKey).map((d) => d.email.trim());
            if (group.length > 0) {
              await triggerEmailNotification({
                kind: "team_invite",
                recipients: group,
                roleLabel: roleKey === "enterprise_admin" ? "Enterprise Admin" : "Enterprise Reviewer",
              });
            }
          }),
        ]);
        toast.success(`Sent ${nonEmpty.length} team invitation${nonEmpty.length === 1 ? "" : "s"}.`);
      } finally {
        setSendingInvites(false);
      }
    }

    await persistStep(3);
  }

  async function handleFinishOnboarding() {
    setCompleting(true);
    try {
      if (configured && organization) {
        const supabase = createClient();
        const { error } = await supabase
          .from("organizations")
          .update({ onboarding_completed: true, onboarding_step: 4 })
          .eq("id", organization.id);

        if (error) {
          toast.error(error.message);
          return;
        }
      }
      toast.success("Workspace is ready!");
      router.push("/dashboard");
      router.refresh();
    } finally {
      setCompleting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Progress indicator */}
      <nav aria-label="Onboarding steps" className="rounded-2xl border border-line bg-card p-4 sm:p-5">
        <ol className="grid gap-3 sm:grid-cols-4">
          {STEPS.map((s) => {
            const done = step > s.id;
            const current = step === s.id;
            return (
              <li key={s.id} className="flex items-center gap-3">
                <span
                  className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold ${
                    done
                      ? "bg-accent text-white"
                      : current
                        ? "bg-brand text-white"
                        : "bg-surface text-muted"
                  }`}
                >
                  {done ? <CheckCircle2 size={16} /> : s.id}
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-muted">Step {s.id}</p>
                  <p className={`truncate text-sm ${current ? "font-semibold text-ink" : "text-muted"}`}>
                    {s.title}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Step Content */}
      <div className="rounded-2xl border border-line bg-card p-6 shadow-[0_1px_2px_rgba(7,29,26,0.04)] sm:p-8">
        {step === 1 && (
          <form onSubmit={handleSubmit(onSaveOrgDetails)} className="space-y-5" noValidate>
            <div>
              <h1 className="text-xl font-semibold text-ink">Organization Details</h1>
              <p className="mt-1 text-sm text-muted">
                Tell us about your enterprise organization so suppliers see accurate workspace information.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Organization name" htmlFor="org-name" error={errors.name?.message} required>
                <Input id="org-name" placeholder="Northwind Manufacturing" {...register("name")} />
              </FormField>

              <FormField label="Industry" htmlFor="org-industry" error={errors.industry?.message} required>
                <Select id="org-industry" {...register("industry")}>
                  <option value="">Select industry</option>
                  {INDUSTRIES.map((ind) => (
                    <option key={ind} value={ind}>
                      {ind}
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField label="Country" htmlFor="org-country" error={errors.country?.message} required>
                <Input id="org-country" placeholder="India" {...register("country")} />
              </FormField>

              <FormField label="Company size" htmlFor="org-size" error={errors.company_size?.message} required>
                <Select id="org-size" {...register("company_size")}>
                  <option value="">Select employee range</option>
                  {COMPANY_SIZES.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz} employees
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>

            <FormField label="Website" htmlFor="org-website" error={errors.website?.message}>
              <Input id="org-website" type="url" placeholder="https://northwind.example.com" {...register("website")} />
            </FormField>

            <div className="flex justify-end border-t border-line pt-4">
              <Button type="submit" loading={savingOrg}>
                Save &amp; Continue <ArrowRight size={15} />
              </Button>
            </div>
          </form>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h1 className="text-xl font-semibold text-ink">Invite Team Members</h1>
              <p className="mt-1 text-sm text-muted">
                Invite reviewers or additional administrators to collaborate in your Enterprise Workspace.
              </p>
            </div>

            {inviteError && (
              <div className="rounded-xl border border-red/20 bg-tint-red px-3.5 py-2.5 text-sm text-red">
                {inviteError}
              </div>
            )}

            <div className="space-y-3">
              {draftInvites.map((invite, index) => (
                <div key={index} className="grid items-end gap-3 sm:grid-cols-[1fr_200px_auto]">
                  <FormField label={index === 0 ? "Email address" : "Team member email"}>
                    <Input
                      type="email"
                      value={invite.email}
                      onChange={(e) => updateDraft(index, { email: e.target.value })}
                      placeholder="colleague@company.com"
                    />
                  </FormField>
                  <FormField label={index === 0 ? "Role" : "Role"}>
                    <Select
                      value={invite.role}
                      onChange={(e) =>
                        updateDraft(index, {
                          role: e.target.value as "enterprise_reviewer" | "enterprise_admin",
                        })
                      }
                    >
                      <option value="enterprise_reviewer">Enterprise Reviewer</option>
                      <option value="enterprise_admin">Enterprise Admin</option>
                    </Select>
                  </FormField>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => removeDraftRow(index)}
                    disabled={draftInvites.length === 1}
                    aria-label="Remove row"
                    className="h-10"
                  >
                    <Trash2 size={16} />
                  </Button>
                </div>
              ))}

              <Button type="button" variant="outline" size="sm" onClick={addDraftRow}>
                <Plus size={14} /> Add another member
              </Button>
            </div>

            {invitations.length > 0 && (
              <div className="rounded-xl border border-line bg-surface p-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                  Pending Team Invitations ({invitations.length})
                </p>
                <ul className="space-y-2 text-sm">
                  {invitations.map((inv) => (
                    <li key={inv.id} className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-ink">{inv.email}</span>
                      <RoleBadge role={inv.role} />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <Button type="button" variant="outline" onClick={() => setStep(1)}>
                <ArrowLeft size={15} /> Back
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={() => void persistStep(3)}>
                  Skip for now
                </Button>
                <Button type="button" loading={sendingInvites} onClick={handleSendInvitesAndNext}>
                  <Send size={15} /> Send Invitations &amp; Continue
                </Button>
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-xl font-semibold text-ink">Add Suppliers</h1>
                <p className="mt-1 text-sm text-muted">
                  Add your first suppliers manually or import your directory from a CSV spreadsheet.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={!configured || !organization}
                  onClick={() => setCsvModalOpen(true)}
                >
                  <Upload size={15} /> Import CSV
                </Button>
                <Button
                  type="button"
                  disabled={!configured || !organization}
                  onClick={() => setAddModalOpen(true)}
                >
                  <Plus size={15} /> Add Supplier
                </Button>
              </div>
            </div>

            {suppliers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line bg-surface/60 p-8 text-center">
                <Building2 size={24} className="mx-auto mb-2 text-accent" />
                <p className="text-sm font-medium text-ink">No suppliers added yet</p>
                <p className="mt-1 text-xs text-muted">
                  You can add suppliers now or skip and manage them anytime from the Suppliers directory.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-line bg-surface text-xs text-muted">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Supplier</th>
                      <th className="px-4 py-2.5 font-medium">Code</th>
                      <th className="px-4 py-2.5 font-medium">Industry</th>
                      <th className="px-4 py-2.5 font-medium">Contact Email</th>
                    </tr>
                  </thead>
                  <tbody>
                    {suppliers.map((s) => (
                      <tr key={s.id} className="border-t border-line">
                        <td className="px-4 py-2.5 font-medium text-ink">{s.name}</td>
                        <td className="px-4 py-2.5 text-muted">{s.code}</td>
                        <td className="px-4 py-2.5 text-muted">{s.industry || "—"}</td>
                        <td className="px-4 py-2.5 text-muted">{s.contact_email || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <Button type="button" variant="outline" onClick={() => setStep(2)}>
                <ArrowLeft size={15} /> Back
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={() => void persistStep(4)}>
                  Skip and continue
                </Button>
                <Button type="button" onClick={() => void persistStep(4)}>
                  Continue <ArrowRight size={15} />
                </Button>
              </div>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-6 py-4 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-tint-green text-accent">
              <CheckCircle2 size={28} />
            </span>
            <div>
              <h1 className="text-2xl font-semibold text-ink">Your workspace is ready</h1>
              <p className="mx-auto mt-2 max-w-md text-sm text-muted">
                {getValues("name") || organization?.name || "Your organization"} is configured and ready to collect and verify supplier sustainability data.
              </p>
            </div>

            <div className="mx-auto grid max-w-lg grid-cols-3 gap-3 text-left">
              <div className="rounded-xl border border-line bg-surface p-3.5">
                <p className="flex items-center gap-1.5 text-xs text-muted">
                  <Building2 size={13} /> Organization
                </p>
                <p className="mt-1 truncate text-sm font-semibold text-ink">
                  {getValues("name") || organization?.name || "Configured"}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface p-3.5">
                <p className="flex items-center gap-1.5 text-xs text-muted">
                  <Users size={13} /> Team Invites
                </p>
                <p className="mt-1 text-sm font-semibold text-ink">{invitations.length}</p>
              </div>
              <div className="rounded-xl border border-line bg-surface p-3.5">
                <p className="flex items-center gap-1.5 text-xs text-muted">
                  <Building2 size={13} /> Suppliers
                </p>
                <p className="mt-1 text-sm font-semibold text-ink">{suppliers.length}</p>
              </div>
            </div>

            <div className="flex justify-center gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => setStep(3)} disabled={completing}>
                <ArrowLeft size={15} /> Back
              </Button>
              <Button type="button" size="lg" loading={completing} onClick={handleFinishOnboarding}>
                Open Dashboard <ArrowRight size={15} />
              </Button>
            </div>
          </div>
        )}
      </div>

      {organization && (
        <>
          <AddSupplierModal
            open={addModalOpen}
            onClose={() => setAddModalOpen(false)}
            organizationId={organization.id}
            userId={userId}
            existingCodes={suppliers.map((s) => s.code)}
            onSaved={(saved) => setSuppliers((prev) => [saved, ...prev])}
          />
          <CsvImportModal
            open={csvModalOpen}
            onClose={() => setCsvModalOpen(false)}
            organizationId={organization.id}
            userId={userId}
            existingCodes={suppliers.map((s) => s.code)}
            onImported={(rows) => setSuppliers((prev) => [...rows, ...prev])}
          />
        </>
      )}
    </div>
  );
}
