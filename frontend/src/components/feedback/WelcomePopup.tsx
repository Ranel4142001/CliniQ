"use client";

import React, { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { takeWelcome, type WelcomeMessage } from "@/lib/welcome";

const VISIBLE_MS = 2200;
const EXIT_MS = 260;

/**
 * Centered welcome card that pops in after signing in, then fades away on its own.
 * It never blocks the page underneath (pointer-events: none) and is announced politely
 * to screen readers. Reduced-motion users get it without the animation (globals.css).
 */
export function WelcomePopup() {
  const [message, setMessage] = useState<WelcomeMessage | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const queued = takeWelcome();
    if (!queued) return;
    setMessage(queued);
    const leave = window.setTimeout(() => setLeaving(true), VISIBLE_MS);
    const remove = window.setTimeout(() => setMessage(null), VISIBLE_MS + EXIT_MS);
    return () => {
      window.clearTimeout(leave);
      window.clearTimeout(remove);
    };
  }, []);

  if (!message) return null;

  return (
    <div
      aria-live="polite"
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
        role="status"
        className={cn(
          "relative flex w-full max-w-sm flex-col items-center rounded-3xl border border-border/70 bg-card px-8 py-8 text-center shadow-card-hover",
          leaving ? "animate-welcome-out" : "animate-welcome-in"
        )}
      >
        <span className="relative flex h-16 w-16 items-center justify-center">
          <span className="absolute inset-0 animate-welcome-ring rounded-full bg-primary/20" />
          <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md">
            <Check className="h-7 w-7 animate-welcome-check" strokeWidth={3} aria-hidden="true" />
          </span>
        </span>
        <p className="mt-5 text-balance text-xl font-bold tracking-tight text-foreground">
          {message.title}
        </p>
        {message.subtitle && (
          <p className="mt-1.5 text-sm text-muted-foreground">{message.subtitle}</p>
        )}
      </div>
    </div>
  );
}
