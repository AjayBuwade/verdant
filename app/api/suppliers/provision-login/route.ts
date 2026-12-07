import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { sendTransactionalEmail } from "@/lib/email/mailer";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { ProfileRow, SupplierRow } from "@/types/database";

const provisionSchema = z.object({
  supplierId: z.string().uuid("Invalid supplier ID"),
  email: z.string().trim().email("Valid contact email is required"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .optional()
    .or(z.literal("")),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase is not configured" }, { status: 400 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: adminProfile } = await supabase
    .from("profiles")
    .select("role, organization_id")
    .eq("id", user.id)
    .maybeSingle<Pick<ProfileRow, "role" | "organization_id">>();

  if (!adminProfile || adminProfile.role !== "enterprise_admin" || !adminProfile.organization_id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = provisionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request" },
      { status: 400 },
    );
  }

  const { supplierId, password } = parsed.data;
  const email = parsed.data.email.toLowerCase();

  const { data: supplier } = await supabase
    .from("suppliers")
    .select("*")
    .eq("id", supplierId)
    .eq("organization_id", adminProfile.organization_id)
    .maybeSingle<SupplierRow>();

  if (!supplier) {
    return NextResponse.json({ error: "Supplier not found in your organization" }, { status: 404 });
  }

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || new URL(request.url).origin;
  const activationUrl = `${appUrl}/signup?invite=supplier&email=${encodeURIComponent(email)}&supplier=${encodeURIComponent(supplier.name)}`;

  // Ensure team_invitations row exists
  const { error: invErr } = await supabase.from("team_invitations").upsert(
    {
      organization_id: adminProfile.organization_id,
      email,
      role: "supplier",
      supplier_id: supplier.id,
      status: "pending",
      invited_by: user.id,
    },
    { onConflict: "organization_id,email" },
  );

  if (invErr) {
    return NextResponse.json({ error: invErr.message }, { status: 400 });
  }

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const { url } = getSupabaseEnv();

  // If password is supplied AND service role key is configured, provision auth user directly
  if (password && serviceRoleKey && url) {
    const adminClient = createSupabaseAdminClient(url, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: supplier.contact_person || supplier.name,
      },
    });

    if (createErr) {
      // If account already exists, verify/link profile to this supplier if safe
      const { data: existingProfile } = await adminClient
        .from("profiles")
        .select("id, role, supplier_id")
        .ilike("email", email)
        .maybeSingle<{ id: string; role: string; supplier_id: string | null }>();

      if (!existingProfile) {
        return NextResponse.json({ error: createErr.message }, { status: 400 });
      }

      if (existingProfile.role !== "supplier" && existingProfile.supplier_id !== supplier.id) {
        return NextResponse.json(
          {
            error: `An account with ${email} already exists as ${existingProfile.role}. Use a dedicated supplier email.`,
          },
          { status: 409 },
        );
      }

      await adminClient.auth.admin.updateUserById(existingProfile.id, {
        password,
        email_confirm: true,
      });

      await adminClient
        .from("profiles")
        .update({
          organization_id: adminProfile.organization_id,
          supplier_id: supplier.id,
          role: "supplier",
        })
        .eq("id", existingProfile.id);
    } else if (created.user) {
      await adminClient
        .from("profiles")
        .update({
          organization_id: adminProfile.organization_id,
          supplier_id: supplier.id,
          role: "supplier",
        })
        .eq("id", created.user.id);
    }

    await supabase
      .from("suppliers")
      .update({ status: "active", invited_at: new Date().toISOString() })
      .eq("id", supplier.id);

    await supabase
      .from("team_invitations")
      .update({ status: "accepted", accepted_at: new Date().toISOString() })
      .eq("organization_id", adminProfile.organization_id)
      .eq("email", email);

    return NextResponse.json({
      provisioned: true,
      emailed: false,
      activationUrl,
      loginUrl: `${appUrl}/login`,
    });
  }

  // Otherwise mark supplier invited and try sending activation email if Resend is configured
  await supabase
    .from("suppliers")
    .update({ status: "invited", invited_at: new Date().toISOString() })
    .eq("id", supplier.id);

  const { data: org } = await supabase
    .from("organizations")
    .select("name")
    .eq("id", adminProfile.organization_id)
    .maybeSingle<{ name: string }>();

  const orgName = org?.name || "Verdant";
  const emailRes = await sendTransactionalEmail({
    to: [email],
    subject: `${orgName} invited you to the Verdant Supplier Portal`,
    text: `${orgName} has invited ${supplier.name} to submit environmental sustainability data on Verdant. Activate your supplier account at: ${activationUrl}`,
    html: `<p><strong>${orgName}</strong> has invited <strong>${supplier.name}</strong> to the Verdant Supplier Portal.</p><p>Activate your account with this email address here: <a href="${activationUrl}">${activationUrl}</a></p>`,
  });

  return NextResponse.json({
    provisioned: false,
    emailed: emailRes.sent,
    missingServiceRoleKey: Boolean(password && !serviceRoleKey),
    activationUrl,
    loginUrl: `${appUrl}/login`,
  });
}
