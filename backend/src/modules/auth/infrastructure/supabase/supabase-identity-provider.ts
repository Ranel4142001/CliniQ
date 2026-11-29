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

/** Marks an invited account until its owner creates a password (kept in app_metadata, admin-only). */
const INVITE_PENDING = "invite_pending";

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

  async inviteUser({ email, fullName, redirectTo }) {
    const admin = createAdminClient();
    const data = { full_name: fullName };
    const invited = await admin.auth.admin.inviteUserByEmail(email, { data, redirectTo });
    if (!invited.error && invited.data.user) {
      await markInvitePending(invited.data.user.id);
      return { ok: true, identityId: invited.data.user.id, emailSent: true };
    }
    if (isEmailTaken(invited.error)) return { ok: false, reason: "email_taken" };

    // The email could not be sent (e.g. the provider's sending limits). Create the invite
    // without an email; the admin shares the setup link instead.
    const generated = await admin.auth.admin.generateLink({
      type: "invite",
      email,
      options: { data, redirectTo },
    });
    if (!generated.error && generated.data.user) {
      await markInvitePending(generated.data.user.id);
      return { ok: true, identityId: generated.data.user.id, emailSent: false };
    }
    return { ok: false, reason: isEmailTaken(generated.error) ? "email_taken" : "failed" };
  },

  async createSetupLink(email, pagePath) {
    const { data, error } = await createAdminClient().auth.admin.generateLink({
      type: "recovery",
      email,
    });
    const tokenHash = data?.properties?.hashed_token;
    if (error || !tokenHash) return null;
    // The code rides in the #fragment: browsers never send it to any server or log.
    return `${pagePath}#token_hash=${encodeURIComponent(tokenHash)}&type=recovery`;
  },

  async startSessionFromLink(proof) {
    const auth = createClient().auth;
    // Both calls check the proof with the provider before storing the session cookies.
    const { data, error } =
      "tokenHash" in proof
        ? await auth.verifyOtp({ token_hash: proof.tokenHash, type: proof.type })
        : await auth.setSession({
            access_token: proof.accessToken,
            refresh_token: proof.refreshToken,
          });
    return error || !data.user ? null : toIdentity(data.user);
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
    const results = await Promise.all(
      identityIds.map(async (id) => {
        const { data } = await admin.auth.admin.getUserById(id);
        return data.user?.app_metadata?.[INVITE_PENDING] === true ? id : null;
      })
    );
    return new Set(results.filter((id): id is string => id !== null));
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
      app_metadata: { [INVITE_PENDING]: false },
    });
    return !error;
  },
};
