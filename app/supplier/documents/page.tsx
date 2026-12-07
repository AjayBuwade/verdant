import { SupplierDocumentsClient } from "@/components/supplier/SupplierDocumentsClient";
import { getServerAuthContext } from "@/lib/supabase/server";
import { getSupplierDocuments } from "@/lib/supplier/portal-server";

export default async function SupplierDocumentsPage() {
  const ctx = await getServerAuthContext();
  const { configured, documents } = await getSupplierDocuments(ctx);

  return <SupplierDocumentsClient configured={configured} initialDocuments={documents} />;
}
