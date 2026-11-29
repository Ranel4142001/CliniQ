"use client";

import React, { useState, ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Sidebar, SidebarToggle } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { MobileNavDrawer } from "@/components/layout/MobileNavDrawer";
import { Role } from "@backend/contracts";
import { cn } from "@/lib/utils";
import { useSidebarCollapsed } from "@/hooks/useSidebarCollapsed";
import {
  SIDEBAR_COLLAPSED_WIDTH,
  SIDEBAR_EASE,
  SIDEBAR_EXPANDED_WIDTH,
} from "@/components/layout/sidebar-motion";

interface AppShellProps {
  children: ReactNode;
  user?: {
    fullName?: string | null;
    email?: string | null;
    role?: Role | null;
  } | null;
  onLogout?: () => void;
  /** Unread counts keyed by nav href, shown as sidebar badges. */
  navBadges?: Partial<Record<string, number>>;
}

/** The feature a path belongs to ("/messages/abc" → "messages"): switching features animates. */
function featureOf(pathname: string): string {
  return pathname.split("/")[1] ?? "";
}

export function AppShell({ children, user, onLogout, navBadges }: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { isCollapsed, toggle, canAnimate } = useSidebarCollapsed();
  const pathname = usePathname();

  return (
    <div className="relative flex h-dvh w-full overflow-hidden bg-background">
      {/* Desktop sidebar: only its width animates; the toggle rides on its right edge. */}
      <div
        className={cn(
          "relative z-40 hidden md:flex md:shrink-0",
          canAnimate && cn("transition-[width] duration-300", SIDEBAR_EASE),
          isCollapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_EXPANDED_WIDTH
        )}
      >
        <Sidebar
          role={user?.role}
          user={user}
          className="w-full"
          isCollapsed={isCollapsed}
          badges={navBadges}
        />
        <SidebarToggle
          isCollapsed={isCollapsed}
          onToggle={toggle}
          className="absolute -right-3.5 top-[1.125rem]"
        />
      </div>

      {/* Mobile drawer */}
      <MobileNavDrawer open={mobileOpen} onOpenChange={setMobileOpen}>
        <Sidebar
          role={user?.role}
          user={user}
          className="h-full w-full border-none"
          onNavigate={() => setMobileOpen(false)}
          onClose={() => setMobileOpen(false)}
          badges={navBadges}
        />
      </MobileNavDrawer>

      {/* Main app body */}
      <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar
          onOpenMobileMenu={() => setMobileOpen(true)}
          hasNavBadge={Object.values(navBadges ?? {}).some((count) => (count ?? 0) > 0)}
          user={user}
          onLogout={onLogout}
        />
        <main className="relative flex-1 overflow-y-auto bg-canvas p-4 sm:p-6 lg:p-8">
          {/* Re-keyed per feature, so each feature fades in when you switch to it. */}
          <div
            key={featureOf(pathname)}
            className="mx-auto w-full max-w-screen-2xl animate-page-in"
          >
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
