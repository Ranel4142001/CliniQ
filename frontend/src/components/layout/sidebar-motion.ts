import { cn } from "@/lib/utils";

/**
 * One motion language for the sidebar. Icons never move: the collapsed width is chosen so
 * the logo, menu icons and avatar sit at the same x in both states, and only the sidebar's
 * width and the text's opacity animate.
 */

/** Collapsed width: nav padding (12px) + link padding (8px) on each side of a 32px icon tile. */
export const SIDEBAR_COLLAPSED_WIDTH = "md:w-[4.5rem]";
export const SIDEBAR_EXPANDED_WIDTH = "md:w-64";

/** A decelerating ease (fast start, gentle settle), as used by modern OS sidebars. */
export const SIDEBAR_EASE = "ease-[cubic-bezier(0.32,0.72,0,1)]";

/**
 * Text that should fade with the sidebar. Closing: it fades out quickly, before the width gets
 * tight. Opening: it fades in once the sidebar has started to widen, so text never looks squashed.
 */
export function sidebarFade(isCollapsed: boolean, className?: string): string {
  return cn(
    "whitespace-nowrap transition-opacity",
    isCollapsed
      ? "pointer-events-none opacity-0 duration-100"
      : "opacity-100 duration-300 delay-100",
    className
  );
}
