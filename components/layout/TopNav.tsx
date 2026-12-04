"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bell, ChevronDown, CircleHelp, LogOut, Menu, Search, Settings, User } from "lucide-react";
import { toast } from "sonner";
import { PERIODS, requests as demoRequests, suppliers as demoSuppliers } from "@/lib/data";
import { formatDate, getDashboard } from "@/lib/calculations/dashboard";
import { createClient } from "@/lib/supabase/client";
import type { ShellNotification, ShellOrg, ShellUser } from "./AppShell";

type Panel = "search" | "bell" | "help" | "user" | null;
type SearchHit = { href: string; label: string; kind: string };

const pop = "absolute right-0 top-full z-20 mt-2 rounded-xl border border-line bg-card p-2 shadow-lg";
const item = "flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-surface";
const iconBtn = "grid size-9 place-items-center rounded-lg hover:bg-surface";

const ROLE_LABELS = {
  enterprise_admin: "Enterprise Admin",
  enterprise_reviewer: "Reviewer",
  supplier: "Supplier",
} as const;

export default function TopNav({
  onMenu,
  user,
  organization,
  initialNotifications = [],
  supabaseConfigured = false,
}: {
  onMenu: () => void;
  user: ShellUser;
  organization: ShellOrg;
  initialNotifications?: ShellNotification[];
  supabaseConfigured?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<Panel>(null);
  const [query, setQuery] = useState("");
  const [liveResults, setLiveResults] = useState<SearchHit[]>([]);
  const [notifications, setNotifications] = useState<ShellNotification[]>(initialNotifications);
  const [signingOut, setSigningOut] = useState(false);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (!q || !supabaseConfigured) {
      setLiveResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const supabase = createClient();
        const [{ data: supRows }, { data: reqRows }] = await Promise.all([
          supabase
            .from("suppliers")
            .select("id, name, code")
            .or(`name.ilike.%${q}%,code.ilike.%${q}%`)
            .limit(4),
          supabase
            .from("data_requests")
            .select("id, title")
            .ilike("title", `%${q}%`)
            .limit(4),
        ]);

        const hits: SearchHit[] = [
          ...(supRows ?? []).map((s) => ({ href: `/suppliers/${s.id}`, label: `${s.name} (${s.code})`, kind: "Supplier" })),
          ...(reqRows ?? []).map((r) => ({ href: `/requests/${r.id}`, label: r.title, kind: "Request" })),
        ].slice(0, 6);
        setLiveResults(hits);
      } catch {
        setLiveResults([]);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [query, supabaseConfigured]);

  const demoNotices = useMemo(() => {
    if (supabaseConfigured) return [];
    const d = getDashboard(PERIODS[0]);
    return [
      ...d.reviews.slice(-2).map((x) => ({
        id: x.submission!.id,
        link: `/submissions/${x.submission!.id}`,
        title: `${x.supplier.name} is awaiting review`,
        isRead: false,
      })),
      ...d.nearing.map((x) => ({
        id: x.request.id,
        link: `/requests/${x.request.id}`,
        title: `${x.request.title} is due ${formatDate(x.request.due)}`,
        isRead: false,
      })),
    ];
  }, [supabaseConfigured]);

  const activeNotices = supabaseConfigured ? notifications : demoNotices;
  const unreadCount = activeNotices.filter((n) => !n.isRead).length;

  const q = query.trim().toLowerCase();
  const results: SearchHit[] = supabaseConfigured
    ? liveResults
    : q
      ? [
          ...demoSuppliers
            .filter((s) => `${s.name} ${s.code}`.toLowerCase().includes(q))
            .map((s) => ({ href: `/suppliers/${s.id}`, label: s.name, kind: "Supplier" })),
          ...demoRequests
            .filter((r) => r.title.toLowerCase().includes(q))
            .map((r) => ({ href: `/requests/${r.id}`, label: r.title, kind: "Request" })),
        ].slice(0, 6)
      : [];

  const toggle = (p: Panel) => setOpen((cur) => (cur === p ? null : p));
  const go = (href: string) => {
    setOpen(null);
    setQuery("");
    router.push(href);
  };

  async function markNotificationsRead() {
    if (!supabaseConfigured || !user.id || unreadCount === 0) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    try {
      const supabase = createClient();
      await supabase.from("notifications").update({ is_read: true }).eq("user_id", user.id).eq("is_read", false);
    } catch {
      // Non-fatal UI update
    }
  }

  async function handleSignOut() {
    if (!supabaseConfigured) {
      go("/login");
      return;
    }
    setSigningOut(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signOut();
      if (error) {
        toast.error(error.message);
        return;
      }
      setOpen(null);
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  const initials = (user.fullName || user.email || "U")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  return (
    <header
      ref={ref}
      className="sticky top-0 z-20 flex items-center gap-2 border-b border-line bg-card/95 px-4 py-3 backdrop-blur sm:gap-4 sm:px-6"
    >
      <button aria-label="Open menu" className={`${iconBtn} lg:hidden`} onClick={onMenu}>
        <Menu size={20} />
      </button>

      <div className="hidden items-center gap-2 md:flex">
        {organization.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={organization.logoUrl} alt={organization.name} className="size-6 rounded object-cover" />
        )}
        <span className="whitespace-nowrap text-sm font-semibold text-ink">{organization.name}</span>
      </div>

      <form
        className="relative min-w-0 max-w-md flex-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (results[0]) go(results[0].href);
        }}
      >
        <Search size={16} className="absolute left-3 top-2.5 text-muted" />
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen("search");
          }}
          aria-label="Search"
          placeholder="Search suppliers or requests"
          className="w-full rounded-lg border border-line bg-surface py-2 pl-9 pr-3 text-sm placeholder:text-muted"
        />
        {open === "search" && q && (
          <div className={`${pop} left-0`}>
            {results.length ? (
              results.map((r) => (
                <button
                  type="button"
                  key={r.href}
                  onClick={() => go(r.href)}
                  className={`${item} w-full justify-between text-left`}
                >
                  <span className="truncate">{r.label}</span>
                  <span className="text-xs text-muted">{r.kind}</span>
                </button>
              ))
            ) : (
              <p className="px-3 py-2 text-sm text-muted">No matches for “{query}”.</p>
            )}
          </div>
        )}
      </form>

      <div className="ml-auto flex items-center gap-1">
        <div className="sm:relative">
          <button
            aria-label="Notifications"
            aria-expanded={open === "bell"}
            className={`${iconBtn} relative`}
            onClick={() => {
              toggle("bell");
              void markNotificationsRead();
            }}
          >
            <Bell size={18} />
            {unreadCount > 0 && <span className="absolute right-2 top-2 size-2 rounded-full bg-red" />}
          </button>
          {open === "bell" && (
            <div className={`${pop} w-72`}>
              {activeNotices.length ? (
                activeNotices.map((n) => (
                  <Link key={n.id} href={n.link || "/dashboard"} onClick={() => setOpen(null)} className={item}>
                    <span className="truncate">{n.title}</span>
                  </Link>
                ))
              ) : (
                <p className="p-3 text-sm text-muted">No notifications.</p>
              )}
            </div>
          )}
        </div>

        <div className="sm:relative">
          <button
            aria-label="Help"
            aria-expanded={open === "help"}
            className={iconBtn}
            onClick={() => toggle("help")}
          >
            <CircleHelp size={18} />
          </button>
          {open === "help" && (
            <div className={`${pop} w-64 p-4`}>
              <p className="text-sm font-semibold">Need help?</p>
              <p className="mt-1 text-xs text-muted">
                Completion rate = submitted assignments ÷ all assignments. An assignment is one supplier on one request.
              </p>
            </div>
          )}
        </div>

        <div className="sm:relative">
          <button
            aria-label="User menu"
            aria-expanded={open === "user"}
            className="flex items-center gap-2 rounded-lg p-1 hover:bg-surface"
            onClick={() => toggle("user")}
          >
            {user.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.avatarUrl} alt={user.fullName} className="size-8 rounded-full object-cover" />
            ) : (
              <span className="grid size-8 place-items-center rounded-full bg-canvas text-xs font-semibold">
                {initials}
              </span>
            )}
            <span className="hidden text-left leading-tight sm:block">
              <span className="block text-sm font-semibold">{user.fullName}</span>
              <span className="block text-xs text-muted">{ROLE_LABELS[user.role]}</span>
            </span>
            <ChevronDown size={15} className="hidden sm:block" />
          </button>

          {open === "user" && (
            <div className={`${pop} w-56`}>
              <div className="border-b border-line px-3 py-2">
                <p className="truncate text-xs font-semibold text-ink">{user.fullName}</p>
                <p className="truncate text-xs text-muted">{user.email}</p>
              </div>
              <div className="pt-1">
                <Link className={item} href="/settings/profile" onClick={() => setOpen(null)}>
                  <User size={15} className="text-muted" /> My Profile
                </Link>
                {user.role === "enterprise_admin" && (
                  <Link className={item} href="/settings/organization" onClick={() => setOpen(null)}>
                    <Settings size={15} className="text-muted" /> Workspace Settings
                  </Link>
                )}
                <button
                  type="button"
                  disabled={signingOut}
                  className={`${item} w-full text-left text-red disabled:opacity-50`}
                  onClick={handleSignOut}
                >
                  <LogOut size={15} /> {signingOut ? "Signing out..." : "Sign Out"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
