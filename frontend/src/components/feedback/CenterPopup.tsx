"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { dismissPopup, getPopup, subscribePopup, type PopupVariant } from "@/lib/popup";

const EXIT_MS = 260;

/**
 * Colours per outcome. Success celebrates in brand teal. Failure follows the usual error style:
 * a soft rose tint with one red accent (the icon) and the message in normal text, which reads
 * calmly and is easier on the eyes than large areas of saturated red.
 */
const VARIANT_STYLES: Record<
  PopupVariant,
  {
    band: string;
    /** White grid texture; only shows on the dark band. */
    grid: boolean;
    border: string;
    ring: string;
    badge: string;
    accent: string;
    Icon: typeof Check;
  }
> = {
  success: {
    band: "from-primary via-primary to-teal-800",
    grid: true,
    border: "border-border/70",
    ring: "bg-primary/25",
    badge: "bg-primary text-primary-foreground",
    accent: "text-primary",
    Icon: Check,
  },
  error: {
    band: "from-rose-50 via-rose-50 to-rose-100",
    grid: false,
    border: "border-rose-200",
    ring: "bg-rose-200/60",
    badge: "bg-rose-100 text-rose-600",
    accent: "text-rose-600",
    Icon: X,
  },
};

/**
 * Host for the centered pop-up (see lib/popup). Mounted once at the app root, so a message
 * survives page changes. It never blocks the page (only the card itself is clickable, to
 * dismiss early; Esc works too), success is announced politely and failure assertively,
 * and reduced-motion users get it without the animation (globals.css).
 */
export function CenterPopup() {
  const popup = useSyncExternalStore(subscribePopup, getPopup, () => null);
  const [leavingId, setLeavingId] = useState<number | null>(null);

  useEffect(() => {
    if (!popup) return;
    const { id, durationMs } = popup;
    setLeavingId(null);
    const leave = window.setTimeout(() => setLeavingId(id), durationMs);
    const remove = window.setTimeout(() => dismissPopup(id), durationMs + EXIT_MS);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismissPopup(id);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(leave);
      window.clearTimeout(remove);
      window.removeEventListener("keydown", onKey);
    };
  }, [popup]);

  if (!popup) return null;

  const leaving = leavingId === popup.id;
  const isError = popup.variant === "error";
  const style = VARIANT_STYLES[popup.variant];
  const Icon = style.Icon;

  return (
    <div
      aria-live={isError ? "assertive" : "polite"}
      className="pointer-events-none fixed inset-0 z-[100] flex items-center justify-center p-4"
    >
      <div
        aria-hidden="true"
        className={cn(
          "absolute inset-0 bg-foreground/10 backdrop-blur-[2px]",
          leaving ? "animate-welcome-fade-out" : "animate-welcome-fade-in"
        )}
      />
      <div
        key={popup.id}
        role={isError ? "alert" : "status"}
        onClick={() => dismissPopup(popup.id)}
        title="Click to dismiss"
        className={cn(
          "pointer-events-auto relative w-full max-w-sm cursor-pointer overflow-hidden rounded-3xl border bg-card text-center shadow-card-hover",
          style.border,
          leaving ? "animate-welcome-out" : "animate-welcome-in"
        )}
      >
        <div className={cn("relative h-20 bg-gradient-to-br", style.band)}>
          {style.grid && <div aria-hidden="true" className="auth-grid absolute inset-0" />}
        </div>
        <span className="relative -mt-9 inline-flex h-[4.5rem] w-[4.5rem] items-center justify-center">
          <span className={cn("absolute inset-0 animate-welcome-ring rounded-full", style.ring)} />
          <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-card shadow-md ring-4 ring-card">
            <span
              className={cn("flex h-12 w-12 items-center justify-center rounded-full", style.badge)}
            >
              <Icon className="h-6 w-6 animate-welcome-check" strokeWidth={3} aria-hidden="true" />
            </span>
          </span>
        </span>
        <div className="px-7 pb-7 pt-3">
          {isError ? (
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-rose-600">
              Something went wrong
            </p>
          ) : (
            <p className="sr-only">Success:</p>
          )}
          <p
            className={cn(
              "text-balance tracking-tight text-foreground",
              isError ? "text-base font-semibold" : "text-lg font-bold"
            )}
          >
            {popup.title}
            {popup.name && (
              <>
                , <span className={style.accent}>{popup.name}</span>!
              </>
            )}
          </p>
          {popup.subtitle && (
            <p className="mt-1.5 text-sm text-muted-foreground">{popup.subtitle}</p>
          )}
        </div>
      </div>
    </div>
  );
}
