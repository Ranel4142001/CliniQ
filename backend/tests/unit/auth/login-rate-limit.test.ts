import { describe, it, expect, beforeAll } from "vitest";
import type { Hono } from "hono";

// The real login route, wired end to end. Supabase points at a closed port, so every
// sign-in fails as "invalid credentials" without any network access.
describe("POST /api/auth/login attempt limits", () => {
  let app: Hono;

  beforeAll(async () => {
    process.env.DATABASE_URL = "postgresql://user:pass@127.0.0.1:1/db";
    process.env.SUPABASE_URL = "http://127.0.0.1:1";
    process.env.SUPABASE_ANON_KEY = "test";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test";
    const { createApplication } = await import("@backend/bootstrap/application.factory");
    app = createApplication();
  });

  // Everyone arrives from one address, as happens behind a shared proxy or clinic network.
  const login = (email: string) =>
    app.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7" },
      body: JSON.stringify({ email, password: "Wrong123" }),
    });

  it("still reads the body after the limiter, so a wrong password gets the normal answer", async () => {
    const res = await login("first@example.com");
    expect(res.status).toBe(401);
  });

  it("locks one account after 10 attempts without locking out others on the same address", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await login("target@example.com")).status);
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses[10]).toBe(429);

    const other = await login("colleague@example.com");
    expect(other.status).toBe(401);
  });
});
