"use client";
import { useState } from "react";
import type { UserRole } from "@/types/database";
import Sidebar from "./Sidebar";
import TopNav from "./TopNav";

export interface ShellUser {
  id: string | null;
  fullName: string;
  email: string;
  role: UserRole;
  avatarUrl?: string | null;
}

export interface ShellOrg {
  id: string | null;
  name: string;
  logoUrl?: string | null;
}

export interface ShellNotification {
  id: string;
  title: string;
  link: string;
  isRead: boolean;
}

export default function AppShell({
  children,
  user,
  organization,
  notifications = [],
  supabaseConfigured = false,
}: {
  children: React.ReactNode;
  user: ShellUser;
  organization: ShellOrg;
  notifications?: ShellNotification[];
  supabaseConfigured?: boolean;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen">
      <Sidebar
        collapsed={collapsed}
        onToggle={() => setCollapsed((v) => !v)}
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        role={user.role}
      />
      <div className="min-w-0 flex-1">
        <TopNav
          onMenu={() => setMobileOpen(true)}
          user={user}
          organization={organization}
          initialNotifications={notifications}
          supabaseConfigured={supabaseConfigured}
        />
        <main className="mx-auto max-w-[1400px] p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
