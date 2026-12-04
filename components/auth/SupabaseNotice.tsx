import { AlertCircle } from "lucide-react";

export function SupabaseNotice() {
  return (
    <div className="mb-5 flex gap-2.5 rounded-xl border border-amber/30 bg-tint-amber p-3 text-xs text-amber">
      <AlertCircle size={16} className="mt-0.5 shrink-0" />
      <div>
        <p className="font-semibold">Supabase environment not configured</p>
        <p className="mt-0.5">
          Copy <code>.env.local.example</code> to <code>.env.local</code> and add your Supabase URL and anon key to enable live authentication.
        </p>
      </div>
    </div>
  );
}
