import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createClient as createSupabaseClient, type User } from "@supabase/supabase-js";
import { getEnv } from "@backend/shared/infrastructure/config/env";
import { createClient } from "./server-client";
import { createAdminClient } from "./admin-client";
import type {
  AuthIdentity,
  IdentityProviderPort,
} from "@backend/modules/auth/application/ports/outbound/identity-provider.port";

function toIdentity(user: User): AuthIdentity {
  const fullName = user.user_metadata?.full_name;
  return {
    id: user.id,
    email: user.email,
    fullName: typeof fullName === "string" ? fullName : null,
  };
}

/**
 * Invitation state, kept in the account's app_metadata (only the service role can write it):
 * pending until the owner creates a password, plus the current link's fingerprint and expiry.
 * Only a SHA-256 of the link's secret is stored, so the link can't be rebuilt from it.
 */
const INVITE_PENDING = "invite_pending";
const INVITE_LINK_HASH = "invite_link_hash";
const INVITE_LINK_EXPIRES_AT = "invite_link_expires_at";

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/** Redeems a ClinicBase invitation link ("<identityId>.<secret>"): returns the account's email. */
async function redeemInviteToken(inviteToken: string): Promise<string | null> {
  const dot = inviteToken.indexOf(".");
  if (dot <= 0) return null;
  const identityId = inviteToken.slice(0, dot);
  const secret = inviteToken.slice(dot + 1);

  const admin = createAdminClient().auth.admin;
  const { data } = await admin.getUserById(identityId);
  const user = data?.user;
  const storedHash = user?.app_metadata?.[INVITE_LINK_HASH];
  const expiresAt = Date.parse(String(user?.app_metadata?.[INVITE_LINK_EXPIRES_AT] ?? ""));
  if (!user?.email || typeof storedHash !== "string" || !secret) return null;

  const expected = Buffer.from(storedHash, "hex");
  const actual = sha256(secret);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  if (!(expiresAt > Date.now())) return null;

  // Single use: burn the link before signing in with it.
  await admin.updateUserById(identityId, {
    app_metadata: { [INVITE_LINK_HASH]: null, [INVITE_LINK_EXPIRES_AT]: null },
  });
  return user.email;
}

async function markInvitePending(identityId: string): Promise<void> {
  await createAdminClient().auth.admin.updateUserById(identityId, {
    app_metadata: { [INVITE_PENDING]: true },
  });
}

function isEmailTaken(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "email_exists" ||
    error.code === "user_already_exists" ||
    /already (been )?registered|already exists/i.test(error.message ?? "")
  );
}

/** Supabase Auth implementation of the identity provider port. Sessions live in request cookies. */
export const supabaseIdentityProvider: IdentityProviderPort = {
  async getSessionIdentity() {
    // getClaims() refreshes an expired session, then verifies the access token's signature
    // locally against the project's cached public keys (ES256): no network round trip per request.
    // Trade-off: a session revoked elsewhere stays valid until the token expires (≤1 hour);
    // deactivated accounts are still blocked immediately by the profile's isActive check.
    const { data, error } = await createClient().auth.getClaims();
    if (error || !data?.claims.sub) return null;
    const { sub, email, user_metadata: metadata } = data.claims;
    const fullName = metadata?.full_name;
    return { id: sub, email, fullName: typeof fullName === "string" ? fullName : null };
  },

  async signIn(email, password) {
    const { data, error } = await createClient().auth.signInWithPassword({ email, password });
    if (error?.code === "email_not_confirmed") return { ok: false, reason: "email_not_confirmed" };
    if (error || !data.user) return { ok: false, reason: "invalid_credentials" };
    return { ok: true, identity: toIdentity(data.user) };
  },

  async signUp({ email, password, fullName }) {
    const { data, error } = await createClient().auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    });
    if (error || !data.user) return null;
    return { identity: toIdentity(data.user), hasSession: Boolean(data.session) };
  },

  async signOut() {
    await createClient().auth.signOut();
  },

  async inviteUser({ email, fullName }) {
    // generateLink creates the account without sending Supabase's own email (its links expire
    // within hours); the admin sends ClinicBase's 7-day invitation link instead.
    const { data, error } = await createAdminClient().auth.admin.generateLink({
      type: "invite",
      email,
      options: { data: { full_name: fullName } },
    });
    if (error || !data.user) {
      return { ok: false, reason: isEmailTaken(error) ? "email_taken" : "failed" };
    }
    await markInvitePending(data.user.id);
    return { ok: true, identityId: data.user.id };
  },

  async issueInviteLink({ identityId, pagePath, expiresAt }) {
    const secret = randomBytes(32).toString("base64url");
    const { error } = await createAdminClient().auth.admin.updateUserById(identityId, {
      app_metadata: {
        [INVITE_LINK_HASH]: sha256(secret).toString("hex"),
        [INVITE_LINK_EXPIRES_AT]: expiresAt.toISOString(),
      },
    });
    // The secret rides in the #fragment: browsers never send it to any server or log.
    return error ? null : `${pagePath}#invite=${identityId}.${secret}`;
  },

  async startSessionFromLink(proof) {
    const auth = createClient().auth;
    let result;
    if ("inviteToken" in proof) {
      const email = await redeemInviteToken(proof.inviteToken);
      if (!email) return null;
      // Sign in through Supabase itself: a fresh one-time code, redeemed straight away.
      const generated = await createAdminClient().auth.admin.generateLink({
        type: "recovery",
        email,
      });
      const tokenHash = generated.data?.properties?.hashed_token;
      if (generated.error || !tokenHash) return null;
      result = await auth.verifyOtp({ token_hash: tokenHash, type: "recovery" });
    } else if ("tokenHash" in proof) {
      result = await auth.verifyOtp({ token_hash: proof.tokenHash, type: proof.type });
    } else {
      result = await auth.setSession({
        access_token: proof.accessToken,
        refresh_token: proof.refreshToken,
      });
    }
    // Each path checks the proof with the provider before storing the session cookies.
    return result.error || !result.data.user ? null : toIdentity(result.data.user);
  },

  async getSessionSignInMethods() {
    const { data } = await createClient().auth.getClaims();
    const amr: unknown = data?.claims.amr;
    if (!Array.isArray(amr)) return [];
    return amr
      .filter((entry): entry is { method: string; timestamp: number } =>
        Boolean(entry && typeof entry.method === "string" && typeof entry.timestamp === "number")
      )
      .map(({ method, timestamp }) => ({ method, at: timestamp }));
  },

  async findPendingInvites(identityIds) {
    const admin = createAdminClient();
    const pending = new Map<string, { linkExpiresAt: Date | null }>();
    await Promise.all(
      identityIds.map(async (id) => {
        const { data } = await admin.auth.admin.getUserById(id);
        const meta = data.user?.app_metadata;
        if (meta?.[INVITE_PENDING] !== true) return;
        const expires = meta[INVITE_LINK_EXPIRES_AT];
        pending.set(id, { linkExpiresAt: typeof expires === "string" ? new Date(expires) : null });
      })
    );
    return pending;
  },

  async identityExists(identityId) {
    const { data, error } = await createAdminClient().auth.admin.getUserById(identityId);
    return !error && Boolean(data.user);
  },

  async verifyPassword(email, password) {
    // A throwaway client with no cookie storage, so the check never touches the live session.
    const { SUPABASE_URL, SUPABASE_ANON_KEY } = getEnv();
    const client = createSupabaseClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (data.session) await client.auth.signOut({ scope: "local" });
    return !error && Boolean(data.user);
  },

  async requestEmailChange(newEmail) {
    const { error } = await createClient().auth.updateUser({ email: newEmail });
    if (!error) return { ok: true };
    return { ok: false, reason: error.code === "email_exists" ? "email_taken" : "failed" };
  },

  async setPassword(identityId, newPassword) {
    const { error } = await createAdminClient().auth.admin.updateUserById(identityId, {
      password: newPassword,
      app_metadata: {
        [INVITE_PENDING]: false,
        [INVITE_LINK_HASH]: null,
        [INVITE_LINK_EXPIRES_AT]: null,
      },
    });
    return !error;
  },
};
