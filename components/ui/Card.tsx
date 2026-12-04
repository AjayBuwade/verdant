import Link from "next/link";
import { ArrowRight } from "lucide-react";

export default function Card({ title, href, children, className = "" }: { title: string; href?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-2xl border border-line bg-card p-5 shadow-[0_1px_2px_rgba(7,29,26,0.04)] ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {href && (
          <Link href={href} className="flex items-center gap-1 text-xs font-medium text-blue hover:underline">
            View all <ArrowRight size={13} />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
