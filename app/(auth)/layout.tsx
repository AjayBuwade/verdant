import Link from "next/link";
import { Leaf } from "lucide-react";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-surface px-4 py-10">
      <div className="mb-6 flex items-center gap-2.5">
        <Link href="/login" className="flex items-center gap-2.5 text-xl font-bold text-ink">
          <span className="grid size-9 place-items-center rounded-xl bg-brand text-mint">
            <Leaf size={19} />
          </span>
          <span>Verdant</span>
        </Link>
      </div>
      <div className="w-full max-w-md rounded-2xl border border-line bg-card p-6 shadow-[0_1px_3px_rgba(7,29,26,0.06)] sm:p-8">
        {children}
      </div>
      <p className="mt-6 text-center text-xs text-muted">
        Supplier Environmental Sustainability Management Platform
      </p>
    </div>
  );
}
