import { redirect } from "next/navigation";
import SupplierShell from "@/components/supplier/SupplierShell";
import { createClient, getServerAuthContext } from "@/lib/supabase/server";
import {
  DEMO_SUPPLIER_ID,
  getDemoSupplierName,
  getDemoSupplierNotifications,
} from "@/lib/supplier/demo-store";
import type { PortalNotification } from "@/lib/supplier/portal-types";
import type { NotificationRow, SupplierRow } from "@/types/database";

export default async function SupplierLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getServerAuthContext();

  if (ctx.configured && !ctx.userId) {
    redirect("/login");
  }

  if (ctx.configured && ctx.profile?.role !== "supplier") {
    redirect("/dashboard");
  }

  if (!ctx.configured || !ctx.profile) {
    return (
      <SupplierShell
        user={{
          id: null,
          fullName: "Meera Krishnan",
          email: "compliance@sup-004.example.com",
        }}
        supplierName={getDemoSupplierName(DEMO_SUPPLIER_ID)}
        supplierCode="SUP-004"
        enterpriseName="Northwind Manufacturing"
        initialNotifications={getDemoSupplierNotifications()}
        supabaseConfigured={false}
      >
        {children}
      </SupplierShell>
    );
  }

  const supabase = await createClient();
  let supplierName = "Supplier Account";
  let supplierCode = "SUP";
  let notifications: PortalNotification[] = [];

  if (supabase) {
    const [supRes, notifRes] = await Promise.all([
      ctx.profile.supplier_id
        ? supabase
            .from("suppliers")
            .select("id, name, code")
            .eq("id", ctx.profile.supplier_id)
            .maybeSingle<Pick<SupplierRow, "id" | "name" | "code">>()
        : Promise.resolve({ data: null }),
      ctx.userId
        ? supabase
            .from("notifications")
            .select("*")
            .eq("user_id", ctx.userId)
            .order("created_at", { ascending: false })
            .limit(12)
        : Promise.resolve({ data: [] }),
    ]);

    if (supRes.data) {
      supplierName = supRes.data.name;
      supplierCode = supRes.data.code;
    }

    notifications = ((notifRes.data ?? []) as NotificationRow[]).map((n) => ({
      id: n.id,
      title: n.title,
      message: n.message,
      type: n.type,
      link: n.link,
      isRead: n.is_read,
      createdAt: n.created_at,
    }));
  }

  return (
    <SupplierShell
      user={{
        id: ctx.profile.id,
        fullName: ctx.profile.full_name || ctx.email || "Supplier User",
        email: ctx.profile.email || ctx.email || "",
      }}
      supplierName={supplierName}
      supplierCode={supplierCode}
      enterpriseName={ctx.organization?.name ?? "Enterprise Organization"}
      initialNotifications={notifications}
      supabaseConfigured={ctx.configured}
    >
      {children}
    </SupplierShell>
  );
}
