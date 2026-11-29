import { Role } from "@prisma/client";
import { can } from "@backend/shared/domain/permissions";
import type { ProfileRepositoryPort } from "@backend/modules/auth/application/ports/outbound/profile-repository.port";
import type {
  AuthIdentity,
  IdentityProviderPort,
} from "@backend/modules/auth/application/ports/outbound/identity-provider.port";
import {
  NotFoundError,
  ForbiddenError,
  ConflictError,
  ValidationError,
  UnauthorizedError,
  AppError,
} from "@backend/shared/domain/errors/app-error";
import {
  getPaginationSkipTake,
  buildPaginatedResponse,
} from "@backend/shared/application/pagination";
import {
  ChangeEmailInput,
  ChangePasswordInput,
  INVITE_LINK_VALID_DAYS,
  InviteUserInput,
  LinkSessionInput,
  LoginInput,
  SetInitialPasswordInput,
  UpdateOwnProfileInput,
  RegisterInput,
  UpdateUserInput,
} from "@backend/modules/auth/application/dto/auth.schema";
import { UserProfile } from "@backend/modules/auth/application/dto/auth.types";

const DEACTIVATED_MESSAGE = "Your account has been deactivated. Please contact an administrator.";

function assertActive(profile: UserProfile): UserProfile {
  if (!profile.isActive) throw new ForbiddenError(DEACTIVATED_MESSAGE);
  return profile;
}

function assertCanManageUsers(role: Role) {
  if (!can(role, "manage_users")) {
    throw new ForbiddenError("You do not have permission to manage user accounts");
  }
}

const WRONG_PASSWORD_MESSAGE = "Your current password is incorrect.";

/**
 * Sign-in methods that prove the user just opened an emailed link (Supabase records setup and
 * recovery links as "otp"), and how long such a session may set a password.
 */
const SETUP_LINK_METHODS = new Set(["otp", "invite", "recovery", "magiclink"]);
const SETUP_LINK_SESSION_MAX_AGE_SECONDS = 2 * 60 * 60;
const EXPIRED_LINK_MESSAGE =
  "This link is invalid or has expired. Please ask your administrator for a new one.";

function providerError(message: string): AppError {
  return new AppError(message, 502, "AUTH_PROVIDER_ERROR");
}

export interface AuthServiceDeps {
  authRepository: ProfileRepositoryPort;
  identityProvider: IdentityProviderPort;
}

export type AuthService = ReturnType<typeof createAuthService>;

export function createAuthService({ authRepository, identityProvider }: AuthServiceDeps) {
  async function issueInviteLink(identityId: string, pagePath: string) {
    const expiresAt = new Date(Date.now() + INVITE_LINK_VALID_DAYS * 24 * 60 * 60 * 1000);
    const setupLink = await identityProvider.issueInviteLink({ identityId, pagePath, expiresAt });
    if (!setupLink) throw providerError("Could not create the invitation link. Please try again.");
    return { setupLink, expiresAt: expiresAt.toISOString() };
  }

  return {
    /**
     * Resolves the ClinicBase profile for a Supabase auth user, creating one on first login.
     * Self-provisioned profiles are always PATIENT; elevated roles are granted only by an admin.
     */
    async getOrCreateProfile(authUser: AuthIdentity): Promise<UserProfile> {
      const existing = await authRepository.findByAuthId(authUser.id);
      if (existing) return assertActive(await this.syncConfirmedEmail(existing, authUser));

      if (!authUser.email) {
        throw new UnauthorizedError("Your account has no email address on record");
      }

      // Never attach a new auth identity to an existing profile: that would let anyone
      // who registers a matching email take over a pre-provisioned (possibly privileged) account.
      if (await authRepository.findByEmail(authUser.email)) {
        throw new ConflictError("This email is already linked to another account");
      }

      // A deleted account's token stays valid until it expires; never re-create its profile.
      if (!(await identityProvider.identityExists(authUser.id))) {
        throw new UnauthorizedError("This account no longer exists");
      }

      return authRepository.createProfile({
        authId: authUser.id,
        email: authUser.email,
        fullName: authUser.fullName || authUser.email.split("@")[0],
        role: "PATIENT",
      });
    },

    /**
     * After a user confirms an email change, the identity provider reports the new address;
     * copy it onto the profile so the app shows (and signs in with) the same email.
     */
    async syncConfirmedEmail<T extends UserProfile>(
      profile: T,
      authUser: AuthIdentity
    ): Promise<T> {
      const confirmed = authUser.email?.toLowerCase();
      if (!confirmed || confirmed === profile.email) return profile;
      const owner = await authRepository.findByEmail(confirmed);
      if (owner && owner.id !== profile.id) return profile;
      await authRepository.updateProfile(profile.id, { email: confirmed });
      return { ...profile, email: confirmed };
    },

    /** The profile behind the current session. Throws when signed out or deactivated. */
    async getSessionProfile(): Promise<UserProfile> {
      const identity = await identityProvider.getSessionIdentity();
      if (!identity) {
        throw new UnauthorizedError("You must be logged in to access this resource");
      }
      return this.getOrCreateProfile(identity);
    },

    async login({ email, password }: LoginInput): Promise<UserProfile> {
      const result = await identityProvider.signIn(email, password);
      if (!result.ok) {
        // Supabase reports "not confirmed" only after the password checked out, so this reveals nothing to guessers.
        if (result.reason === "email_not_confirmed") {
          throw new ForbiddenError(
            "Please confirm your email address first. Check your inbox (and spam folder) for the link."
          );
        }
        throw new UnauthorizedError("Invalid email or password");
      }

      try {
        return await this.getOrCreateProfile(result.identity);
      } catch (err) {
        await identityProvider.signOut();
        throw err;
      }
    },

    async register({ email, password, fullName }: RegisterInput): Promise<UserProfile | null> {
      if (await authRepository.findByEmail(email)) {
        throw new ConflictError("An account with this email address already exists");
      }

      const result = await identityProvider.signUp({ email, password, fullName });
      if (!result) {
        throw new ConflictError("Registration failed. Please try again.");
      }

      // With email confirmation enabled there is no session yet; the profile is created on first login.
      return result.hasSession ? this.getOrCreateProfile(result.identity) : null;
    },

    async logout(): Promise<void> {
      await identityProvider.signOut();
    },

    async listUsers(
      currentProfile: { role: Role },
      params: { page?: number; pageSize?: number; search?: string; role?: Role }
    ) {
      assertCanManageUsers(currentProfile.role);

      const { page = 1, pageSize = 10, search, role } = params;
      const { skip, take } = getPaginationSkipTake(page, pageSize);

      const [profiles, total] = await Promise.all([
        authRepository.listProfiles({ skip, take, search, role }),
        authRepository.countProfiles({ search, role }),
      ]);
      const pending = await identityProvider.findPendingInvites(profiles.map((p) => p.authId));
      const items = profiles.map((p) => {
        const invite = pending.get(p.authId);
        return {
          ...p,
          invitePending: Boolean(invite),
          inviteLinkExpiresAt: invite?.linkExpiresAt?.toISOString() ?? null,
        };
      });

      return buildPaginatedResponse(items, total, page, pageSize);
    },

    async listActiveClinicians() {
      return authRepository.listActiveClinicians();
    },

    /**
     * Invites a clinic team member: the account is created without a password, and the admin
     * gets a 7-day, single-use invitation link to send them (e.g. from their own Gmail).
     */
    async inviteUser(currentProfile: { role: Role }, input: InviteUserInput, pagePath: string) {
      assertCanManageUsers(currentProfile.role);

      if (await authRepository.findByEmail(input.email)) {
        throw new ConflictError("A user with this email address already exists");
      }

      const invited = await identityProvider.inviteUser(input);
      if (!invited.ok) {
        if (invited.reason === "email_taken") {
          throw new ConflictError("A user with this email address already exists");
        }
        throw providerError("Could not create the invitation. Please try again.");
      }

      const user = await authRepository.createProfile({
        authId: invited.identityId,
        email: input.email,
        fullName: input.fullName,
        role: input.role,
      });
      return { user, ...(await issueInviteLink(invited.identityId, pagePath)) };
    },

    /**
     * A fresh 7-day invitation link for someone who hasn't finished setting up (theirs expired
     * or got lost). It cancels the previous link. Only for pending invitations: a link signs its
     * holder in, so it must never be issued for an account its owner already uses.
     */
    async resendInviteLink(currentProfile: { role: Role }, targetUserId: string, pagePath: string) {
      assertCanManageUsers(currentProfile.role);

      const target = await authRepository.findById(targetUserId);
      if (!target) throw new NotFoundError("Target user not found");
      const pending = await identityProvider.findPendingInvites([target.authId]);
      if (!pending.has(target.authId)) {
        throw new ConflictError("This person has already finished setting up their account.");
      }
      return issueInviteLink(target.authId, pagePath);
    },

    /** Signs in from a setup link's tokens and returns the account it belongs to. */
    async startLinkSession(tokens: LinkSessionInput): Promise<UserProfile> {
      const identity = await identityProvider.startSessionFromLink(tokens);
      if (!identity) throw new UnauthorizedError(EXPIRED_LINK_MESSAGE);
      return this.getOrCreateProfile(identity);
    },

    /**
     * Sets the first password of an invited user (or a reset). Allowed only in a session that
     * a setup link started recently, so a borrowed session can't silently take over the account.
     */
    async setInitialPassword(profile: UserProfile, input: SetInitialPasswordInput): Promise<void> {
      const nowSeconds = Date.now() / 1000;
      const methods = await identityProvider.getSessionSignInMethods();
      const fromFreshLink = methods.some(
        (m) =>
          SETUP_LINK_METHODS.has(m.method) &&
          nowSeconds - m.at <= SETUP_LINK_SESSION_MAX_AGE_SECONDS
      );
      if (!fromFreshLink) throw new ForbiddenError(EXPIRED_LINK_MESSAGE);

      if (!(await identityProvider.setPassword(profile.authId, input.newPassword))) {
        throw providerError("Could not save your password. Please try again.");
      }
    },

    async updateUser(
      currentProfile: { id: string; role: Role },
      targetUserId: string,
      input: UpdateUserInput
    ): Promise<UserProfile> {
      assertCanManageUsers(currentProfile.role);

      const isSelf = currentProfile.id === targetUserId;
      const isRoleChange = input.role !== undefined && input.role !== currentProfile.role;
      if (isSelf && (input.isActive === false || isRoleChange)) {
        throw new ValidationError(
          "Administrators cannot deactivate or change the role of their own account"
        );
      }

      const target = await authRepository.findById(targetUserId);
      if (!target) {
        throw new NotFoundError("Target user not found");
      }

      return authRepository.updateProfile(targetUserId, {
        role: input.role,
        isActive: input.isActive,
      });
    },

    // ---------- Account settings: every role, own account only ----------

    async updateOwnProfile(profile: UserProfile, input: UpdateOwnProfileInput) {
      return authRepository.updateProfile(profile.id, { fullName: input.fullName });
    },

    async assertCurrentPassword(profile: UserProfile, password: string): Promise<void> {
      if (!(await identityProvider.verifyPassword(profile.email, password))) {
        throw new ValidationError(WRONG_PASSWORD_MESSAGE);
      }
    },

    /** Sends a confirmation link to the new address; the email changes once it is followed. */
    async changeEmail(profile: UserProfile, { newEmail, currentPassword }: ChangeEmailInput) {
      if (newEmail === profile.email) {
        throw new ValidationError("That is already your email address.");
      }
      await this.assertCurrentPassword(profile, currentPassword);
      if (await authRepository.findByEmail(newEmail)) {
        throw new ConflictError("This email is already used by another account.");
      }

      const result = await identityProvider.requestEmailChange(newEmail);
      if (result.ok) return { pendingEmail: newEmail };
      if (result.reason === "email_taken") {
        throw new ConflictError("This email is already used by another account.");
      }
      throw providerError("Could not start the email change. Please try again.");
    },

    async changePassword(profile: UserProfile, input: ChangePasswordInput): Promise<void> {
      await this.assertCurrentPassword(profile, input.currentPassword);
      if (!(await identityProvider.setPassword(profile.authId, input.newPassword))) {
        throw providerError("Could not change the password. Please try again.");
      }
    },
  };
}
