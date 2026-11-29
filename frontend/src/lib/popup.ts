/**
 * The app's centered pop-up: one at a time, shared by every success and failure message
 * (via `notify`) and the welcome after signing in. A tiny external store, so any code can
 * show a pop-up and the single <CenterPopup /> host (mounted at the app root) renders it.
 */

export type PopupVariant = "success" | "error";

export interface PopupMessage {
  variant: PopupVariant;
  title: string;
  /** Shown after the title in the variant's colour (e.g. a person's name). */
  name?: string;
  subtitle?: string;
}

export interface ActivePopup extends PopupMessage {
  /** Changes for every pop-up, so a new one restarts the animation. */
  id: number;
  /** How long it stays before fading out. */
  durationMs: number;
}

/** Failures stay longer: they need reading, and often acting on. */
const DURATION_MS: Record<PopupVariant, number> = { success: 1800, error: 4000 };

let current: ActivePopup | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function showPopup(message: PopupMessage, durationMs = DURATION_MS[message.variant]): void {
  current = { ...message, id: nextId++, durationMs };
  emit();
}

/** Removes the pop-up, but only if it is still the one the caller means. */
export function dismissPopup(id?: number): void {
  if (!current || (id !== undefined && current.id !== id)) return;
  current = null;
  emit();
}

export function subscribePopup(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPopup(): ActivePopup | null {
  return current;
}
