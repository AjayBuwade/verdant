"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Building2, User, Users } from "lucide-react";
import type { UserRole } from "@/types/database";

const SETTINGS_TABS = [
  {
    href: "/settings/organization",
    label: "Organization",
    icon: Building2,
    roles: ["enterprise_admin"] as UserRole[],
  },
  {
    href: "/settings/users",
    label: "Users",
    icon: Users,
    roles: ["enterprise_admin"] as UserRole[],
  },
  {
    href: "/settings/profile",
    label: "Profile",
    icon: User,
    roles: ["enterprise_admin", "enterprise_reviewer"] as UserRole[],
  },
  {
    href: "/settings/notifications",
    label: "Notifications",
    icon: Bell,
    roles: ["enterprise_admin", "enterprise_reviewer"] as UserRole[],
  },
];

export function SettingsTabs({ role }: { role: UserRole }) {
  const pathname = usePathname();
  const visible = SETTINGS_TABS.filter((t) => t.roles.includes(role));

  return (
    <nav
      aria-label="Settings sections"
      className="flex w-fit flex-wrap gap-1 rounded-xl border border-line bg-card p-1.5"
    >
      {visible.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
              active ? "bg-mint text-brand" : "text-muted hover:bg-surface hover:text-ink"
            }`}
          >
            <Icon size={15} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
