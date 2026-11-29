"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { ChevronLeft, Stethoscope, X } from "lucide-react";
import { Role } from "@backend/contracts";
import { cn } from "@/lib/utils";
import { getNavigationForRole } from "@/config/navigation";
import { ROUTES } from "@/constants/routes";
import { SidebarNavLink } from "@/components/layout/SidebarNavLink";
import { SidebarUserCard } from "@/components/layout/SidebarUserCard";
import { sidebarFade, SIDEBAR_EASE } from "@/components/layout/sidebar-motion";

interface SidebarProps {
  role?: Role | null;
  user?: {
    fullName?: string | null;
    email?: string | null;
    role?: Role | null;
  } | null;
  className?: string;
  onNavigate?: () => void;
  /** Icons only (desktop). */
  isCollapsed?: boolean;
  /** Shows a close button in the header (mobile drawer). */
  onClose?: () => void;
  /** Unread counts keyed by nav href, e.g. { "/messages": 3 }. */
  badges?: Partial<Record<string, number>>;
}

/**
 * Round open/close button that sits on the sidebar's right edge (desktop). Its arrow turns
 * to point the way the sidebar will move. Rendered by the shell, outside the sidebar's clip.
 */
export function SidebarToggle({
  isCollapsed,
  onToggle,
  className,
}: {
  isCollapsed: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const label = isCollapsed ? "Open sidebar" : "Close sidebar";
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      aria-expanded={!isCollapsed}
      title={label}
      className={cn(
        "flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-sm transition-colors hover:border-primary/40 hover:bg-accent hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        className
      )}
    >
      <ChevronLeft
        className={cn(
          "h-4 w-4 transition-transform duration-300",
          SIDEBAR_EASE,
          isCollapsed && "rotate-180"
        )}
      />
    </button>
  );
}

function isActiveHref(pathname: string, href: string): boolean {
  return pathname === href || (href !== ROUTES.DASHBOARD && pathname.startsWith(href));
}

export function Sidebar({
  role,
  user,
  className = "",
  onNavigate,
  isCollapsed = false,
  onClose,
  badges,
}: SidebarProps) {
  const pathname = usePathname();
  const navItems = getNavigationForRole(role);
  const userRole = user?.role || role || "PATIENT";

  return (
    <aside
      className={cn(
        "flex h-full flex-col overflow-hidden border-r border-border/80 bg-card text-card-foreground",
        className
      )}
    >
      {/* Brand header: the logo stays put; the name fades with the sidebar. */}
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-border/80 px-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
          <Stethoscope className="h-5 w-5" />
        </div>
        <div className={sidebarFade(isCollapsed, "flex min-w-0 flex-1 flex-col")}>
          <span className="text-base font-bold tracking-tight text-foreground">ClinicBase</span>
          <span className="text-xs text-muted-foreground">Clinic management</span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Close menu"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 space-y-1.5 overflow-y-auto overflow-x-hidden px-3 py-4">
        <p
          aria-hidden={isCollapsed}
          className={sidebarFade(
            isCollapsed,
            "px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
          )}
        >
          Menu
        </p>
        {navItems.map((item) => (
          <SidebarNavLink
            key={item.href}
            item={item}
            isActive={isActiveHref(pathname, item.href)}
            isCollapsed={isCollapsed}
            badgeCount={badges?.[item.href]}
            onNavigate={onNavigate}
          />
        ))}
      </nav>

      {/* The signed-in person */}
      {user && (
        <div className="border-t border-border/80 p-3">
          <SidebarUserCard fullName={user.fullName} role={userRole} isCollapsed={isCollapsed} />
        </div>
      )}
    </aside>
  );
}
