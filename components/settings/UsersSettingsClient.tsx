"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { MailPlus, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormField, Input, Select } from "@/components/ui/FormField";
import { Modal } from "@/components/ui/Modal";
import { RoleBadge } from "@/components/ui/StatusBadge";
import { createClient } from "@/lib/supabase/client";
import { triggerEmailNotification } from "@/lib/email/client";
import { formatDisplayDate } from "@/lib/utils";
import type { InvitationStatus, TeamInvitationRow } from "@/types/database";

export interface ManagedUserRow {
  id: string;
  source: "profile" | "invitation";
  name: string;
  email: string;
  role: "enterprise_admin" | "enterprise_reviewer";
  invitationStatus: InvitationStatus;
  lastActiveAt: string | null;
}

const inviteSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  role: z.enum(["enterprise_reviewer", "enterprise_admin"]),
});

type InviteValues = z.infer<typeof inviteSchema>;

const INVITE_STATUS_MAP: Record<InvitationStatus, { label: string; cls: string }> = {
  accepted: { label: "Accepted", cls: "bg-tint-green text-accent" },
  pending: { label: "Pending", cls: "bg-tint-amber text-amber" },
  expired: { label: "Expired", cls: "bg-surface text-muted" },
  revoked: { label: "Revoked", cls: "bg-tint-red text-red" },
};

export function UsersSettingsClient({
  configured,
  organizationId,
  currentUserId,
  initialUsers,
}: {
  configured: boolean;
  organizationId: string;
  currentUserId: string | null;
  initialUsers: ManagedUserRow[];
}) {
  const [users, setUsers] = useState<ManagedUserRow[]>(initialUsers);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<ManagedUserRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<InviteValues>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: "", role: "enterprise_reviewer" },
  });

  async function onInvite(values: InviteValues) {
    if (!configured || !organizationId) {
      toast.info("Connect Supabase in .env.local to invite users.");
      return;
    }

    const email = values.email.toLowerCase();
    if (users.some((u) => u.email.toLowerCase() === email && u.invitationStatus === "accepted")) {
      toast.error("This user is already a member of your organization.");
      return;
    }

    const supabase = createClient();
    const { data, error } = await supabase
      .from("team_invitations")
      .upsert(
        {
          organization_id: organizationId,
          email,
          role: values.role,
          status: "pending",
          invited_by: currentUserId,
        },
        { onConflict: "organization_id,email" },
      )
      .select("*")
      .single<TeamInvitationRow>();

    if (error || !data) {
      toast.error(error?.message ?? "Failed to create invitation.");
      return;
    }

    const newRow: ManagedUserRow = {
      id: data.id,
      source: "invitation",
      name: "Pending Invite",
      email: data.email,
      role: values.role,
      invitationStatus: data.status,
      lastActiveAt: null,
    };

    setUsers((prev) => [newRow, ...prev.filter((u) => u.email.toLowerCase() !== email)]);
    reset();
    setInviteOpen(false);
    const emailRes = await triggerEmailNotification({
      kind: "team_invite",
      recipients: [data.email],
      roleLabel: values.role === "enterprise_admin" ? "Enterprise Admin" : "Enterprise Reviewer",
    });
    toast.success(
      emailRes.sent
        ? `Invitation emailed to ${data.email}.`
        : `Invitation sent to ${data.email}.`,
    );
  }

  async function handleRoleChange(user: ManagedUserRow, nextRole: "enterprise_admin" | "enterprise_reviewer") {
    if (user.id === currentUserId) {
      toast.error("You cannot change your own role here.");
      return;
    }
    if (!configured) return;

    setBusyId(user.id);
    try {
      const supabase = createClient();
      const table = user.source === "profile" ? "profiles" : "team_invitations";
      const { error } = await supabase.from(table).update({ role: nextRole }).eq("id", user.id);

      if (error) {
        toast.error(error.message);
        return;
      }

      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, role: nextRole } : u)));
      toast.success(`Updated role for ${user.email}.`);
    } finally {
      setBusyId(null);
    }
  }

  async function confirmRemove() {
    if (!removeTarget || !configured) {
      setRemoveTarget(null);
      return;
    }
    if (removeTarget.id === currentUserId) {
      toast.error("You cannot remove your own account.");
      setRemoveTarget(null);
      return;
    }

    setBusyId(removeTarget.id);
    try {
      const supabase = createClient();
      if (removeTarget.source === "invitation") {
        const { error } = await supabase
          .from("team_invitations")
          .delete()
          .eq("id", removeTarget.id);
        if (error) {
          toast.error(error.message);
          return;
        }
      } else {
        const { error } = await supabase
          .from("profiles")
          .update({ organization_id: null })
          .eq("id", removeTarget.id);
        if (error) {
          toast.error(error.message);
          return;
        }
      }

      setUsers((prev) => prev.filter((u) => u.id !== removeTarget.id));
      toast.success(`Removed ${removeTarget.email} from workspace.`);
      setRemoveTarget(null);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-ink">Team Members &amp; Invitations</h2>
          <p className="text-sm text-muted">
            Invite team members, manage enterprise roles, and revoke access.
          </p>
        </div>
        <Button type="button" disabled={!configured} onClick={() => setInviteOpen(true)}>
          <MailPlus size={15} /> Invite User
        </Button>
      </div>

      <Card title={`Workspace Users (${users.length})`}>
        {users.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No team members yet"
            description="Invite reviewers or administrators to collaborate on supplier data."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-xs text-muted">
                <tr>
                  <th className="pb-3 pr-4 font-medium">Name</th>
                  <th className="pb-3 pr-4 font-medium">Email</th>
                  <th className="pb-3 pr-4 font-medium">Role</th>
                  <th className="pb-3 pr-4 font-medium">Invitation Status</th>
                  <th className="pb-3 pr-4 font-medium">Last Active</th>
                  <th className="pb-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const isSelf = u.id === currentUserId;
                  const statusBadge = INVITE_STATUS_MAP[u.invitationStatus];
                  return (
                    <tr key={`${u.source}-${u.id}`} className="border-t border-line">
                      <td className="py-3 pr-4 font-medium text-ink">
                        {u.name} {isSelf && <span className="text-xs text-muted">(You)</span>}
                      </td>
                      <td className="py-3 pr-4 text-muted">{u.email}</td>
                      <td className="py-3 pr-4">
                        {isSelf ? (
                          <RoleBadge role={u.role} />
                        ) : (
                          <Select
                            aria-label={`Change role for ${u.email}`}
                            value={u.role}
                            disabled={!configured || busyId === u.id}
                            onChange={(e) =>
                              void handleRoleChange(
                                u,
                                e.target.value as "enterprise_admin" | "enterprise_reviewer",
                              )
                            }
                            className="h-8 w-44 text-xs"
                          >
                            <option value="enterprise_admin">Enterprise Admin</option>
                            <option value="enterprise_reviewer">Enterprise Reviewer</option>
                          </Select>
                        )}
                      </td>
                      <td className="py-3 pr-4">
                        <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${statusBadge.cls}`}>
                          {statusBadge.label}
                        </span>
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap text-xs text-muted">
                        {formatDisplayDate(u.lastActiveAt)}
                      </td>
                      <td className="py-3">
                        <button
                          type="button"
                          disabled={isSelf || !configured || busyId === u.id}
                          onClick={() => setRemoveTarget(u)}
                          title={isSelf ? "Cannot remove yourself" : "Remove user"}
                          aria-label={`Remove ${u.email}`}
                          className="grid size-8 place-items-center rounded-lg text-muted hover:bg-tint-red hover:text-red disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite Team Member"
        description="Invited members automatically receive their assigned role when they register with this email."
      >
        <form onSubmit={handleSubmit(onInvite)} className="space-y-4" noValidate>
          <FormField label="Email address" htmlFor="invite-email" error={errors.email?.message} required>
            <Input id="invite-email" type="email" placeholder="reviewer@company.com" {...register("email")} />
          </FormField>

          <FormField label="Role" htmlFor="invite-role" error={errors.role?.message} required>
            <Select id="invite-role" {...register("role")}>
              <option value="enterprise_reviewer">Enterprise Reviewer</option>
              <option value="enterprise_admin">Enterprise Admin</option>
            </Select>
          </FormField>

          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              Send Invitation
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        onConfirm={() => void confirmRemove()}
        destructive
        loading={busyId === removeTarget?.id}
        title="Remove User"
        description={`Remove ${removeTarget?.email ?? "this user"} from your organization workspace?`}
        confirmLabel="Remove"
      />
    </div>
  );
}
