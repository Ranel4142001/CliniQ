/** A user as known to the external identity provider (Supabase Auth). */
export interface AuthIdentity {
  id: string;
  email?: string | null;
  fullName?: string | null;
}

/** Outcome of a password sign-in. Failures say why, so the UI can guide the user. */
export type SignInResult =
  | { ok: true; identity: AuthIdentity }
  | { ok: false; reason: "invalid_credentials" | "email_not_confirmed" };

/** What an emailed or shared sign-in link delivers to the create-password page. */
export type LinkProof =
  | { accessToken: string; refreshToken: string }
  | { tokenHash: string; type: "invite" | "recovery" | "signup" | "magiclink" | "email" };

/** Authentication operations, independent of the provider used to perform them. */
export interface IdentityProviderPort {
  /** The identity behind the current request's session, or null when signed out. */
  getSessionIdentity(): Promise<AuthIdentity | null>;
  /** Signs in and starts a session. */
  signIn(email: string, password: string): Promise<SignInResult>;
  /** Registers a user. `hasSession` is false when email confirmation is required first. */
  signUp(input: {
    email: string;
    password: string;
    fullName: string;
  }): Promise<{ identity: AuthIdentity; hasSession: boolean } | null>;
  signOut(): Promise<void>;
  /**
   * Invites a user by email (admin action): creates the identity without a password and
   * emails a link to set one. When the email cannot be sent the identity is still created
   * (`emailSent: false`), so the admin can share a setup link instead.
   */
  inviteUser(input: {
    email: string;
    fullName: string;
    redirectTo: string;
  }): Promise<
    | { ok: true; identityId: string; emailSent: boolean }
    | { ok: false; reason: "email_taken" | "failed" }
  >;
  /**
   * A one-time link straight to `pagePath` (our create-password page) carrying a one-time
   * code in the URL fragment. It does not pass through the provider's redirect, so it works
   * whatever the provider's site URL is set to. Null on failure.
   */
  createSetupLink(email: string, pagePath: string): Promise<string | null>;
  /**
   * Starts a session from what a link delivers: either the tokens of a provider-sent link,
   * or the one-time code of a setup link. Null when they are invalid or already used.
   */
  startSessionFromLink(proof: LinkProof): Promise<AuthIdentity | null>;
  /** How the current session was signed in (e.g. "password", "invite", "recovery") and when. */
  getSessionSignInMethods(): Promise<Array<{ method: string; at: number }>>;
  /** Of the given identities, those invited who have not yet created their password. */
  findPendingInvites(identityIds: string[]): Promise<Set<string>>;
  /** Whether the identity still exists at the provider (it may have been deleted). */
  identityExists(identityId: string): Promise<boolean>;
  /** Checks a password without starting or changing any session. */
  verifyPassword(email: string, password: string): Promise<boolean>;
  /**
   * Starts an email change for the signed-in user. The provider emails a confirmation
   * link; the address changes only once it is followed.
   */
  requestEmailChange(
    newEmail: string
  ): Promise<{ ok: true } | { ok: false; reason: "email_taken" | "failed" }>;
  /**
   * Sets a new password for an identity (call only after verifying the current one, or from a
   * fresh setup-link session). Also completes a pending invitation.
   */
  setPassword(identityId: string, newPassword: string): Promise<boolean>;
}
