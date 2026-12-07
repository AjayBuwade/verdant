"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Bell,
  Building2,
  ChevronDown,
  CircleHelp,
  FileText,
  LayoutDashboard,
  Leaf,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { PortalNotification } from "@/lib/supplier/portal-types";

export interface SupplierShellProps {
  user: {
    id: string | null;
    fullName: string;
    email: string;
  };
  supplierName: string;
  supplierCode: string;
  enterpriseName: string;
  initialNotifications: PortalNotification[];
  supabaseConfigured: boolean;
  children: React.ReactNode;
}

const NAV_LINKS = [
  { href: "/supplier/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/supplier/documents", label: "Documents", icon: FileText },
];

type PopPanel = "bell" | "help" | "user" | null;

export default function SupplierShell({
  user,
  supplierName,
  supplierCode,
  enterpriseName,
  initialNotifications,
  supabaseConfigured,
  children,
}: SupplierShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openPanel, setOpenPanel] = useState<PopPanel>(null);
  const [notifications, setNotifications] = useState<PortalNotification[]>(initialNotifications);
  const [signingOut, setSigningOut] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (!headerRef.current?.contains(e.target as Node)) setOpenPanel(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenPanel(null);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const initials =
    user.fullName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "SP";

  async function markAllRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    if (!supabaseConfigured || !user.id) return;
    try {
      const supabase = createClient();
      await supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("user_id", user.id)
        .eq("is_read", false);
    } catch {
      // Non-blocking
    }
  }

  async function handleNotificationClick(notice: PortalNotification) {
    setOpenPanel(null);
    setNotifications((prev) =>
      prev.map((n) => (n.id === notice.id ? { ...n, isRead: true } : n)),
    );
    if (supabaseConfigured && user.id && !notice.isRead) {
      try {
        const supabase = createClient();
        await supabase.from("notifications").update({ is_read: true }).eq("id", notice.id);
      } catch {
        // Non-blocking
      }
    }
    if (notice.link) {
      router.push(notice.link);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      if (supabaseConfigured) {
        const supabase = createClient();
        await supabase.auth.signOut();
      }
      toast.success("Signed out.");
      router.push("/login");
      router.refresh();
    } catch {
      toast.error("Unable to sign out right now.");
      setSigningOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-surface text-ink">
      <header ref={headerRef} className="sticky top-0 z-30 border-b border-line bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3 sm:gap-6">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="grid size-9 place-items-center rounded-lg hover:bg-surface md:hidden"
            >
              {mobileMenuOpen ? <X size={19} /> : <Menu size={19} />}
            </button>

            <Link href="/supplier/dashboard" className="flex items-center gap-2.5">
              <span className="grid size-8 place-items-center rounded-lg bg-brand text-mint">
                <Leaf size={17} />
              </span>
              <div className="leading-tight">
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold tracking-tight">Verdant</span>
                  <span className="rounded-md bg-mint-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
                    Supplier Portal
                  </span>
                </div>
                <p className="hidden text-[11px] text-muted sm:block">
                  Reporting to {enterpriseName}
                </p>
              </div>
            </Link>

            <nav className="hidden items-center gap-1 md:flex" aria-label="Supplier navigation">
              {NAV_LINKS.map(({ href, label, icon: Icon }) => {
                const active =
                  pathname === href ||
                  pathname.startsWith(`${href}/`) ||
                  (href === "/supplier/dashboard" &&
                    (pathname.startsWith("/supplier/requests") ||
                      pathname.startsWith("/supplier/submissions")));
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${
                      active
                        ? "bg-mint font-semibold text-brand"
                        : "text-muted hover:bg-surface hover:text-ink"
                    }`}
                  >
                    <Icon size={16} />
                    {label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="relative flex items-center gap-2">
            <div className="hidden items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs md:flex">
              <Building2 size={14} className="text-accent" />
              <span className="font-medium text-ink">{supplierName}</span>
              <span className="text-muted">({supplierCode})</span>
            </div>

            {!supabaseConfigured && (
              <span className="hidden rounded-full bg-tint-amber px-2.5 py-1 text-[11px] font-medium text-amber sm:inline-flex">
                Demo Mode
              </span>
            )}

            <button
              type="button"
              aria-label="Supplier Help"
              onClick={() => setOpenPanel(openPanel === "help" ? null : "help")}
              className="grid size-9 place-items-center rounded-lg hover:bg-surface"
            >
              <CircleHelp size={18} className="text-muted" />
            </button>

            <button
              type="button"
              aria-label="Notifications"
              onClick={() => setOpenPanel(openPanel === "bell" ? null : "bell")}
              className="relative grid size-9 place-items-center rounded-lg hover:bg-surface"
            >
              <Bell size={18} className="text-muted" />
              {unreadCount > 0 && (
                <span className="absolute right-1.5 top-1.5 grid size-4 place-items-center rounded-full bg-accent text-[10px] font-semibold text-white">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setOpenPanel(openPanel === "user" ? null : "user")}
              className="flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 hover:bg-surface"
            >
              <span className="grid size-8 place-items-center rounded-full bg-brand text-xs font-semibold text-mint">
                {initials}
              </span>
              <span className="hidden text-left text-xs sm:block">
                <span className="block font-medium text-ink">{user.fullName}</span>
                <span className="block text-[11px] text-muted">Supplier User</span>
              </span>
              <ChevronDown size={14} className="text-muted" />
            </button>

            {openPanel === "help" && (
              <div className="absolute right-0 top-full z-20 mt-2 w-80 rounded-xl border border-line bg-card p-3 shadow-lg">
                <p className="text-sm font-semibold text-ink">Supplier Reporting Guide</p>
                <ul className="mt-2 space-y-1.5 text-xs text-muted">
                  <li>1. Open an assigned request from your dashboard.</li>
                  <li>2. Enter activity values and upload PDF/image utility evidence.</li>
                  <li>3. Confirm any extracted figures and submit for review.</li>
                  <li>4. If changes are requested, edit highlighted fields and resubmit.</li>
                </ul>
              </div>
            )}

            {openPanel === "bell" && (
              <div className="absolute right-0 top-full z-20 mt-2 w-80 rounded-xl border border-line bg-card p-2 shadow-lg">
                <div className="flex items-center justify-between px-3 py-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Notifications
                  </p>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="text-xs font-medium text-accent hover:underline"
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                {notifications.length === 0 ? (
                  <p className="px-3 py-4 text-center text-xs text-muted">No notifications yet.</p>
                ) : (
                  <div className="max-h-72 space-y-1 overflow-y-auto">
                    {notifications.map((notice) => (
                      <button
                        key={notice.id}
                        type="button"
                        onClick={() => handleNotificationClick(notice)}
                        className={`w-full rounded-lg px-3 py-2 text-left text-xs transition-colors hover:bg-surface ${
                          notice.isRead ? "text-muted" : "bg-mint-soft/50 font-medium text-ink"
                        }`}
                      >
                        <p className="line-clamp-1">{notice.title}</p>
                        {notice.message && (
                          <p className="mt-0.5 line-clamp-2 text-[11px] font-normal text-muted">
                            {notice.message}
                          </p>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {openPanel === "user" && (
              <div className="absolute right-0 top-full z-20 mt-2 w-64 rounded-xl border border-line bg-card p-2 shadow-lg">
                <div className="border-b border-line px-3 py-2">
                  <p className="text-sm font-medium text-ink">{user.fullName}</p>
                  <p className="truncate text-xs text-muted">{user.email}</p>
                  <p className="mt-1 text-[11px] font-medium text-accent">
                    {supplierName} · {supplierCode}
                  </p>
                </div>
                <div className="mt-1 space-y-0.5">
                  <Link
                    href="/supplier/dashboard"
                    onClick={() => setOpenPanel(null)}
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink hover:bg-surface"
                  >
                    <LayoutDashboard size={15} className="text-muted" />
                    Supplier Dashboard
                  </Link>
                  <Link
                    href="/supplier/documents"
                    onClick={() => setOpenPanel(null)}
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink hover:bg-surface"
                  >
                    <FileText size={15} className="text-muted" />
                    Document Library
                  </Link>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    disabled={signingOut}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red hover:bg-tint-red"
                  >
                    <LogOut size={15} />
                    {signingOut ? "Signing out..." : "Sign Out"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="border-t border-line bg-card px-4 py-3 md:hidden">
            <div className="mb-3 flex items-center gap-2 rounded-lg bg-surface px-3 py-2 text-xs">
              <Building2 size={14} className="text-accent" />
              <span className="font-medium">{supplierName}</span>
              <span className="text-muted">({supplierCode})</span>
            </div>
            <nav className="space-y-1">
              {NAV_LINKS.map(({ href, label, icon: Icon }) => {
                const active = pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm ${
                      active ? "bg-mint font-semibold text-brand" : "text-muted hover:bg-surface"
                    }`}
                  >
                    <Icon size={16} />
                    {label}
                  </Link>
                );
              })}
            </nav>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-[1280px] p-4 sm:p-6">{children}</main>
    </div>
  );
}
