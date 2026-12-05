import { NextResponse } from "next/server";
import { z } from "zod";
import { sendTransactionalEmail } from "@/lib/email/mailer";
import { createClient } from "@/lib/supabase/server";
import type { ProfileRow } from "@/types/database";

const emailPayloadSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("team_invite"),
    recipients: z.array(z.string().email()).min(1).max(50),
    roleLabel: z.string().min(1).max(60),
  }),
  z.object({
    kind: z.literal("supplier_invite"),
    recipients: z.array(z.string().email()).min(1).max(50),
    supplierName: z.string().min(1).max(160).optional(),
  }),
  z.object({
    kind: z.literal("request_reminder"),
    recipients: z.array(z.string().email()).min(1).max(50),
    requestTitle: z.string().min(1).max(200),
    dueDate: z.string().min(1).max(40),
    reportingPeriod: z.string().min(1).max(80),
  }),
]);

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json({ sent: false, reason: "Supabase not configured" }, { status: 200 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, organization_id, full_name")
    .eq("id", user.id)
    .maybeSingle<Pick<ProfileRow, "role" | "organization_id" | "full_name">>();

  if (!profile || profile.role !== "enterprise_admin" || !profile.organization_id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = emailPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid payload" }, { status: 400 });
  }

  const { data: org } = await supabase
    .from("organizations")
    .select("name")
    .eq("id", profile.organization_id)
    .maybeSingle<{ name: string }>();

  const orgName = org?.name || "Verdant Organization";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || new URL(request.url).origin;
  const payload = parsed.data;

  if (payload.kind === "team_invite") {
    const signupUrl = `${appUrl}/signup`;
    const result = await sendTransactionalEmail({
      to: payload.recipients,
      subject: `You're invited to join ${orgName} on Verdant`,
      text: `${profile.full_name || "An administrator"} invited you to join ${orgName} as ${payload.roleLabel}. Sign up with this email at ${signupUrl}`,
      html: `<p><strong>${profile.full_name || "An administrator"}</strong> invited you to join <strong>${orgName}</strong> on Verdant as <strong>${payload.roleLabel}</strong>.</p><p>Create your account using this email address at <a href="${signupUrl}">${signupUrl}</a>.</p>`,
    });
    return NextResponse.json(result);
  }

  if (payload.kind === "supplier_invite") {
    const signupUrl = `${appUrl}/signup`;
    const result = await sendTransactionalEmail({
      to: payload.recipients,
      subject: `${orgName} invited you to the Verdant Supplier Portal`,
      text: `${orgName} has invited ${payload.supplierName || "your organization"} to submit environmental sustainability data on Verdant. Register with this email at ${signupUrl}`,
      html: `<p><strong>${orgName}</strong> has invited <strong>${payload.supplierName || "your organization"}</strong> to submit environmental sustainability data on Verdant.</p><p>Register using this email address at <a href="${signupUrl}">${signupUrl}</a>.</p>`,
    });
    return NextResponse.json(result);
  }

  const portalUrl = `${appUrl}/login`;
  const result = await sendTransactionalEmail({
    to: payload.recipients,
    subject: `Reminder: ${payload.requestTitle} (${payload.reportingPeriod}) due ${payload.dueDate}`,
    text: `${orgName} sent a reminder to submit data for "${payload.requestTitle}" (${payload.reportingPeriod}) by ${payload.dueDate}. Sign in at ${portalUrl}`,
    html: `<p><strong>${orgName}</strong> sent a reminder for <strong>${payload.requestTitle}</strong> (${payload.reportingPeriod}), due <strong>${payload.dueDate}</strong>.</p><p>Sign in at <a href="${portalUrl}">${portalUrl}</a> to complete your submission.</p>`,
  });
  return NextResponse.json(result);
}
