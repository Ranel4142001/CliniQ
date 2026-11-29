import { describe, it, expect, vi } from "vitest";
import { createAuthService } from "@backend/modules/auth/application/services/auth.service";
import type { ProfileRepositoryPort } from "@backend/modules/auth/application/ports/outbound/profile-repository.port";
import type { IdentityProviderPort } from "@backend/modules/auth/application/ports/outbound/identity-provider.port";
import {
  ValidationError,
  ForbiddenError,
  ConflictError,
  UnauthorizedError,
} from "@backend/shared/domain/errors/app-error";

const baseProfile = {
  id: "prof-1",
  authId: "auth-1",
  email: "patient@test.local",
  fullName: "Test Patient",
  role: "PATIENT" as const,
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
};

function setup(
  overrides: {
    repo?: Partial<ProfileRepositoryPort>;
    identity?: Partial<IdentityProviderPort>;
  } = {}
) {
  const authRepository = {
    findByAuthId: vi.fn().mockResolvedValue(null),
    findById: vi.fn().mockResolvedValue(null),
    findByEmail: vi.fn().mockResolvedValue(null),
    createProfile: vi.fn().mockResolvedValue(baseProfile),
    updateProfile: vi.fn(),
    listProfiles: vi.fn().mockResolvedValue([]),
    countProfiles: vi.fn().mockResolvedValue(0),
    listActiveClinicians: vi.fn().mockResolvedValue([]),
    ...overrides.repo,
  } satisfies ProfileRepositoryPort;
  const identityProvider = {
    getSessionIdentity: vi.fn().mockResolvedValue(null),
    signIn: vi.fn().mockResolvedValue({ ok: false, reason: "invalid_credentials" }),
    signUp: vi.fn().mockResolvedValue(null),
    signOut: vi.fn().mockResolvedValue(undefined),
    inviteUser: vi.fn().mockResolvedValue({ ok: true, identityId: "auth-invited" }),
    issueInviteLink: vi
      .fn()
      .mockResolvedValue("https://app.example/accept-invite#invite=auth-invited.s"),
    startSessionFromLink: vi.fn().mockResolvedValue(null),
    getSessionSignInMethods: vi.fn().mockResolvedValue([]),
    identityExists: vi.fn().mockResolvedValue(true),
    findPendingInvites: vi.fn().mockResolvedValue(new Map()),
    verifyPassword: vi.fn().mockResolvedValue(true),
    requestEmailChange: vi.fn().mockResolvedValue({ ok: true }),
    setPassword: vi.fn().mockResolvedValue(true),
    ...overrides.identity,
  } satisfies IdentityProviderPort;
  return {
    service: createAuthService({ authRepository, identityProvider }),
    authRepository,
    identityProvider,
  };
}

describe("Auth Service Business Rules", () => {
  it("prevents an administrator from deactivating their own account", async () => {
    const { service } = setup();
    await expect(
      service.updateUser({ id: "admin-1", role: "ADMIN" }, "admin-1", { isActive: false })
    ).rejects.toThrow(ValidationError);
  });

  it("prevents an administrator from changing their own role", async () => {
    const { service } = setup();
    await expect(
      service.updateUser({ id: "admin-1", role: "ADMIN" }, "admin-1", { role: "STAFF" })
    ).rejects.toThrow(ValidationError);
  });

  it("blocks non-admins from managing user accounts", async () => {
    const { service } = setup();
    await expect(service.listUsers({ role: "CLINICIAN" }, {})).rejects.toThrow(ForbiddenError);
  });

  it("assigns PATIENT role to self-provisioned profiles, even if the email contains 'admin'", async () => {
    const { service, authRepository } = setup();
    await service.getOrCreateProfile({ id: "auth-new", email: "admin.attacker@test.local" });
    expect(authRepository.createProfile).toHaveBeenCalledWith(
      expect.objectContaining({ role: "PATIENT" })
    );
  });

  it("never attaches a new auth identity to an existing profile with the same email", async () => {
    const { service, authRepository } = setup({
      repo: { findByEmail: vi.fn().mockResolvedValue({ ...baseProfile, role: "CLINICIAN" }) },
    });
    await expect(
      service.getOrCreateProfile({ id: "auth-other", email: baseProfile.email })
    ).rejects.toThrow(ConflictError);
    expect(authRepository.createProfile).not.toHaveBeenCalled();
  });

  it("rejects deactivated profiles", async () => {
    const { service } = setup({
      repo: {
        findByAuthId: vi.fn().mockResolvedValue({ ...baseProfile, isActive: false, patient: null }),
      },
    });
    await expect(
      service.getOrCreateProfile({ id: baseProfile.authId, email: baseProfile.email })
    ).rejects.toThrow(ForbiddenError);
  });

  it("requires a session to resolve the current profile", async () => {
    const { service } = setup();
    await expect(service.getSessionProfile()).rejects.toThrow(UnauthorizedError);
  });

  it("signs the user out again if their profile cannot be used after login", async () => {
    const { service, identityProvider } = setup({
      identity: {
        signIn: vi.fn().mockResolvedValue({
          ok: true,
          identity: { id: baseProfile.authId, email: baseProfile.email },
        }),
      },
      repo: {
        findByAuthId: vi.fn().mockResolvedValue({ ...baseProfile, isActive: false, patient: null }),
      },
    });
    await expect(service.login({ email: baseProfile.email, password: "x" })).rejects.toThrow(
      ForbiddenError
    );
    expect(identityProvider.signOut).toHaveBeenCalled();
  });

  it("tells the user to confirm their email instead of claiming the password is wrong", async () => {
    const { service } = setup({
      identity: { signIn: vi.fn().mockResolvedValue({ ok: false, reason: "email_not_confirmed" }) },
    });
    await expect(service.login({ email: baseProfile.email, password: "x" })).rejects.toThrow(
      /confirm your email/
    );
  });

  it("rejects wrong credentials with a generic message", async () => {
    const { service } = setup();
    await expect(service.login({ email: baseProfile.email, password: "x" })).rejects.toThrow(
      "Invalid email or password"
    );
  });
});

describe("Account settings (own account, every role)", () => {
  const clinician = { ...baseProfile, role: "CLINICIAN" as const, email: "dr@test.local" };

  it("renames only the caller's own profile", async () => {
    const { service, authRepository } = setup();
    await service.updateOwnProfile(clinician, { fullName: "Dr. New Name" });
    expect(authRepository.updateProfile).toHaveBeenCalledWith("prof-1", {
      fullName: "Dr. New Name",
    });
  });

  it("refuses an email change when the current password is wrong", async () => {
    const { service, identityProvider } = setup({
      identity: { verifyPassword: vi.fn().mockResolvedValue(false) },
    });
    await expect(
      service.changeEmail(clinician, { newEmail: "new@test.local", currentPassword: "bad" })
    ).rejects.toThrow(ValidationError);
    expect(identityProvider.requestEmailChange).not.toHaveBeenCalled();
  });

  it("refuses an email another account already uses", async () => {
    const { service, identityProvider } = setup({
      repo: { findByEmail: vi.fn().mockResolvedValue({ ...baseProfile, id: "other" }) },
    });
    await expect(
      service.changeEmail(clinician, { newEmail: "taken@test.local", currentPassword: "ok" })
    ).rejects.toThrow(ConflictError);
    expect(identityProvider.requestEmailChange).not.toHaveBeenCalled();
  });

  it("starts the email change but leaves the profile email until it is confirmed", async () => {
    const { service, authRepository } = setup();
    const result = await service.changeEmail(clinician, {
      newEmail: "new@test.local",
      currentPassword: "ok",
    });
    expect(result).toEqual({ pendingEmail: "new@test.local" });
    expect(authRepository.updateProfile).not.toHaveBeenCalled();
  });

  it("copies a confirmed email change onto the profile at the next request", async () => {
    const { service, authRepository } = setup({
      repo: { findByAuthId: vi.fn().mockResolvedValue({ ...clinician, patient: null }) },
    });
    const profile = await service.getOrCreateProfile({ id: "auth-1", email: "New@Test.local" });
    expect(authRepository.updateProfile).toHaveBeenCalledWith("prof-1", {
      email: "new@test.local",
    });
    expect(profile.email).toBe("new@test.local");
  });

  it("changes the password only after checking the current one", async () => {
    const { service, identityProvider } = setup();
    await service.changePassword(clinician, {
      currentPassword: "Old-pass1",
      newPassword: "New-pass1",
      confirmPassword: "New-pass1",
    });
    expect(identityProvider.verifyPassword).toHaveBeenCalledWith("dr@test.local", "Old-pass1");
    expect(identityProvider.setPassword).toHaveBeenCalledWith("auth-1", "New-pass1");
  });

  it("does not change the password when the current one is wrong", async () => {
    const { service, identityProvider } = setup({
      identity: { verifyPassword: vi.fn().mockResolvedValue(false) },
    });
    await expect(
      service.changePassword(clinician, {
        currentPassword: "wrong",
        newPassword: "New-pass1",
        confirmPassword: "New-pass1",
      })
    ).rejects.toThrow(ValidationError);
    expect(identityProvider.setPassword).not.toHaveBeenCalled();
  });
});

describe("Inviting clinic team members", () => {
  const admin = { role: "ADMIN" as const };
  const redirect = "https://app.example/accept-invite";
  const invite = {
    fullName: "Dr. Ana Cruz",
    email: "ana@clinic.example",
    role: "CLINICIAN" as const,
  };

  it("creates the profile with the chosen role and returns a 7-day invitation link", async () => {
    const { service, authRepository, identityProvider } = setup();
    const before = Date.now();
    const result = await service.inviteUser(admin, invite, redirect);

    expect(identityProvider.inviteUser).toHaveBeenCalledWith(invite);
    expect(authRepository.createProfile).toHaveBeenCalledWith({
      authId: "auth-invited",
      email: invite.email,
      fullName: invite.fullName,
      role: "CLINICIAN",
    });
    expect(result.setupLink).toContain("#invite=");
    const days = (Date.parse(result.expiresAt) - before) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThan(7.01);
  });

  it("refuses an email that already has an account", async () => {
    const { service, identityProvider } = setup({
      repo: { findByEmail: vi.fn().mockResolvedValue(baseProfile) },
    });
    await expect(service.inviteUser(admin, invite, redirect)).rejects.toThrow(ConflictError);
    expect(identityProvider.inviteUser).not.toHaveBeenCalled();
  });

  it("only lets admins invite", async () => {
    const { service } = setup();
    await expect(service.inviteUser({ role: "STAFF" }, invite, redirect)).rejects.toThrow(
      ForbiddenError
    );
  });

  it("resends a fresh link to someone whose invitation is still pending", async () => {
    const staff = { ...baseProfile, role: "STAFF" as const };
    const { service, identityProvider } = setup({
      repo: { findById: vi.fn().mockResolvedValue(staff) },
      identity: {
        findPendingInvites: vi
          .fn()
          .mockResolvedValue(new Map([[staff.authId, { linkExpiresAt: null }]])),
      },
    });
    const result = await service.resendInviteLink(admin, staff.id, redirect);
    expect(result.setupLink).toContain("#invite=");
    expect(identityProvider.issueInviteLink).toHaveBeenCalledWith(
      expect.objectContaining({ identityId: staff.authId, pagePath: redirect })
    );
  });

  it("never issues a sign-in link for an account its owner already uses", async () => {
    const { service, identityProvider } = setup({
      repo: { findById: vi.fn().mockResolvedValue(baseProfile) },
    });
    await expect(service.resendInviteLink(admin, baseProfile.id, redirect)).rejects.toThrow(
      ConflictError
    );
    expect(identityProvider.issueInviteLink).not.toHaveBeenCalled();
  });
});

describe("Setting the first password from a setup link", () => {
  const nowSeconds = () => Math.floor(Date.now() / 1000);
  const staff = { ...baseProfile, role: "STAFF" as const };
  const input = { newPassword: "NewPass123", confirmPassword: "NewPass123" };

  it("allows it in a session the setup link just started", async () => {
    const { service, identityProvider } = setup({
      identity: {
        getSessionSignInMethods: vi
          .fn()
          .mockResolvedValue([{ method: "otp", at: nowSeconds() - 60 }]),
      },
    });
    await service.setInitialPassword(staff, input);
    expect(identityProvider.setPassword).toHaveBeenCalledWith(staff.authId, "NewPass123");
  });

  it("refuses it in an ordinary password session (that needs the current password)", async () => {
    const { service, identityProvider } = setup({
      identity: {
        getSessionSignInMethods: vi
          .fn()
          .mockResolvedValue([{ method: "password", at: nowSeconds() }]),
      },
    });
    await expect(service.setInitialPassword(staff, input)).rejects.toThrow(ForbiddenError);
    expect(identityProvider.setPassword).not.toHaveBeenCalled();
  });

  it("refuses it when the link session is older than two hours", async () => {
    const { service } = setup({
      identity: {
        getSessionSignInMethods: vi
          .fn()
          .mockResolvedValue([{ method: "otp", at: nowSeconds() - 3 * 60 * 60 }]),
      },
    });
    await expect(service.setInitialPassword(staff, input)).rejects.toThrow(ForbiddenError);
  });

  it("rejects an invalid or expired link", async () => {
    const { service } = setup();
    await expect(
      service.startLinkSession({ accessToken: "bad", refreshToken: "bad" })
    ).rejects.toThrow(UnauthorizedError);
  });
});

describe("Deleted accounts", () => {
  it("never re-creates a profile for an identity that no longer exists", async () => {
    const { service, authRepository } = setup({
      identity: { identityExists: vi.fn().mockResolvedValue(false) },
    });
    await expect(
      service.getOrCreateProfile({ id: "auth-deleted", email: "gone@test.local" })
    ).rejects.toThrow(UnauthorizedError);
    expect(authRepository.createProfile).not.toHaveBeenCalled();
  });
});

describe("Pending invitations in the user list", () => {
  it("flags team members who were invited but have not created a password", async () => {
    const done = { ...baseProfile, id: "p-1", authId: "a-1", role: "STAFF" as const };
    const pending = { ...baseProfile, id: "p-2", authId: "a-2", role: "CLINICIAN" as const };
    const { service } = setup({
      repo: {
        listProfiles: vi.fn().mockResolvedValue([done, pending]),
        countProfiles: vi.fn().mockResolvedValue(2),
      },
      identity: {
        findPendingInvites: vi
          .fn()
          .mockResolvedValue(
            new Map([["a-2", { linkExpiresAt: new Date("2026-12-06T00:00:00Z") }]])
          ),
      },
    });

    const result = await service.listUsers({ role: "ADMIN" }, {});
    expect(result.items.map((u) => u.invitePending)).toEqual([false, true]);
    expect(result.items[1].inviteLinkExpiresAt).toBe("2026-12-06T00:00:00.000Z");
  });
});
