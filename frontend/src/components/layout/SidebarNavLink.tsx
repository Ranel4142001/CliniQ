import React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { formatBadgeCount } from "@/lib/format";
import { featureTile } from "@/config/feature-colors";
import type { NavItem } from "@/config/navigation";
import { sidebarFade } from "@/components/layout/sidebar-motion";

interface SidebarNavLinkProps {
  item: NavItem;
  isActive: boolean;
  isCollapsed: boolean;
  badgeCount?: number;
  onNavigate?: () => void;
}

export function SidebarNavLink({
  item,
  isActive,
  isCollapsed,
  badgeCount = 0,
  onNavigate,
}: SidebarNavLinkProps) {
  const Icon = item.icon;
  const hasBadge = badgeCount > 0;
  const label = hasBadge ? `${item.title} (${badgeCount} unread)` : item.title;

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      title={isCollapsed ? label : undefined}
      aria-label={isCollapsed ? label : undefined}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "group relative flex min-h-11 items-center gap-3 rounded-xl px-2 py-1.5 text-[15px] font-medium transition-colors duration-150",
        isActive
          ? "bg-primary/10 font-semibold text-primary"
          : "text-muted-foreground hover:bg-muted hover:text-foreground"
      )}
    >
      <span
        className={cn(
          "relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-transform duration-150",
          isActive ? "bg-primary text-primary-foreground shadow-sm" : featureTile(item.href),
          !isActive && "group-hover:scale-105"
        )}
      >
        <Icon className="h-[18px] w-[18px]" />
        {hasBadge && (
          <span
            className={cn(
              "absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-card transition-opacity duration-200",
              isCollapsed ? "opacity-100" : "opacity-0"
            )}
          />
        )}
      </span>
      <span className={sidebarFade(isCollapsed, "truncate")}>{item.title}</span>
      {hasBadge && (
        <span
          className={sidebarFade(
            isCollapsed,
            cn(
              "ml-auto flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold",
              isActive ? "bg-primary text-primary-foreground" : "bg-rose-500 text-white"
            )
          )}
        >
          {formatBadgeCount(badgeCount)}
        </span>
      )}
    </Link>
  );
}
