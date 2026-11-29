/**
 * A one-time welcome message carried across the page change after signing in: the sign-in
 * page queues it, and the app shows it as a centered pop-up once, on arrival.
 * Storage can be unavailable (private mode, blocked site data); the welcome is then skipped.
 */
const KEY = "clinicbase.welcome";

export interface WelcomeMessage {
  /** e.g. "Welcome back" */
  title: string;
  /** Shown after the title in the brand colour. */
  name?: string;
  subtitle?: string;
}

export function queueWelcome(message: WelcomeMessage): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(message));
  } catch {
    // Not critical: the user simply isn't greeted.
  }
}

export function takeWelcome(): WelcomeMessage | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    sessionStorage.removeItem(KEY);
    const parsed = JSON.parse(raw) as WelcomeMessage;
    return typeof parsed?.title === "string" ? parsed : null;
  } catch {
    return null;
  }
}
