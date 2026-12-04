"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  Building2,
  ClipboardList,
  FileCheck2,
  Home,
  Leaf,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  X,
} from "lucide-react";
import type { UserRole } from "@/types/database";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: Home, roles: ["enterprise_admin", "enterprise_reviewer"] as UserRole[] },
  { href: "/suppliers", label: "Suppliers", icon: Building2, roles: ["enterprise_admin", "enterprise_reviewer"] as UserRole[] },
  { href: "/requests", label: "Data Requests", icon: ClipboardList, roles: ["enterprise_admin", "enterprise_reviewer"] as UserRole[] },
  { href: "/submissions", label: "Submissions", icon: FileCheck2, roles: ["enterprise_admin", "enterprise_reviewer"] as UserRole[] },
  { href: "/reports", label: "Reports", icon: BarChart3, roles: ["enterprise_admin", "enterprise_reviewer"] as UserRole[] },
  { href: "/settings", label: "Settings", icon: Settings, roles: ["enterprise_admin", "enterprise_reviewer"] as UserRole[] },
];

export default function Sidebar({
  collapsed,
  onToggle,
  mobileOpen,
  onClose,
  role = "enterprise_admin",
}: {
  collapsed: boolean;
  onToggle: () => void;
  mobileOpen: boolean;
  onClose: () => void;
  role?: UserRole;
}) {
  const path = usePathname();
  const hide = collapsed ? "lg:hidden" : "";
  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(role));

  return (
    <>
      {mobileOpen && <button aria-label="Close menu" className="fixed inset-0 z-30 bg-ink/40 lg:hidden" onClick={onClose} />}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-line bg-card p-4 transition-[transform,width,visibility] lg:visible lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? "visible translate-x-0" : "invisible -translate-x-full"
        } ${collapsed ? "lg:w-20" : "lg:w-60"}`}
      >
        <div className="mb-6 flex items-center justify-between px-2">
          <Link href="/dashboard" className="flex items-center gap-2 text-lg font-bold">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand text-mint">
              <Leaf size={17} />
            </span>
            <span className={hide}>Verdant</span>
          </Link>
          <button aria-label="Close menu" className="lg:hidden" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <nav className="space-y-1" aria-label="Primary navigation">
          {visibleNav.map(({ href, label, icon: Icon }) => {
            const targetHref = href === "/settings" && role === "enterprise_reviewer" ? "/settings/profile" : href;
            const active = path === href || path.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={targetHref}
                onClick={onClose}
                title={label}
                aria-label={label}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${
                  active ? "bg-mint font-semibold text-brand" : "text-muted hover:bg-surface"
                } ${collapsed ? "lg:justify-center" : ""}`}
              >
                <Icon size={18} className="shrink-0" /> <span className={hide}>{label}</span>
              </Link>
            );
          })}
        </nav>

        {role === "enterprise_admin" && (
          <div className={`mt-auto rounded-xl bg-mint-2 p-4 ${hide}`}>
            <p className="text-sm font-semibold">Collect supplier data</p>
            <p className="mt-1 text-xs text-muted">Send a new request in four steps.</p>
            <Link
              href="/requests/new"
              onClick={onClose}
              className="mt-3 inline-flex items-center gap-1 rounded-full bg-brand px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-btn"
            >
              New request <ArrowRight size={13} />
            </Link>
          </div>
        )}

        <button
          onClick={onToggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={`mt-3 hidden items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface lg:flex ${
            collapsed ? "mt-auto justify-center" : ""
          } ${role !== "enterprise_admin" ? "mt-auto" : ""}`}
        >
          {collapsed ? <PanelLeftOpen size={18} /> : <><PanelLeftClose size={18} /> Collapse</>}
        </button>
      </aside>
    </>
  );
}
