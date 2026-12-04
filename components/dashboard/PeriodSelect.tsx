"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

export default function PeriodSelect({ value, options }: { value: string; options: string[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <select aria-label="Reporting period" value={value} disabled={pending}
      onChange={(e) => start(() => router.push(`/dashboard?period=${encodeURIComponent(e.target.value)}`))}
      className="rounded-full border border-line bg-card px-4 py-2 text-sm disabled:opacity-50">
      {options.map((o) => <option key={o}>{o}</option>)}
    </select>
  );
}
