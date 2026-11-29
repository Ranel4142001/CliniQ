import { Hono } from "hono";
import { requireAuth } from "@backend/modules/auth/adapters/inbound/http/require-auth";
import {
  changeEmailSchema,
  changePasswordSchema,
  inviteUserSchema,
  linkSessionSchema,
  loginSchema,
  registerSchema,
  setInitialPasswordSchema,
  SETUP_LINK_PATH,
  updateOwnProfileSchema,
  updateUserSchema,
} from "@backend/modules/auth/application/dto/auth.schema";
import { authService } from "@backend/modules/auth/auth.module";
import { withApiHandler } from "@backend/shared/adapters/http/api-handler";
import { getBodyEmail, rateLimit } from "@backend/shared/adapters/http/rate-limit";
import { getIdParam } from "@backend/shared/adapters/http/route-params";
import { paginationSchema } from "@backend/shared/application/pagination";
import { ROLES } from "@backend/shared/domain/roles";
import { getEnv } from "@backend/shared/infrastructure/config/env";
import { Role } from "@prisma/client";
import { z } from "zod";

const roleFilterSchema = z.nativeEnum(Role).optional();

export const authController = new Hono();

/** Where emailed setup links land: the frontend's create-password page. */
function setupLinkRedirect(req: Request): string {
  const origin = getEnv().APP_URL ?? req.headers.get("origin") ?? new URL(req.url).origin;
  return `${origin.replace(/\/+$/, "")}${SETUP_LINK_PATH}`;
}

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;

// Guessing is limited per targeted account; the per-address ceiling is only a generous backstop,
// because one address can be shared by a whole clinic (or by the hosting proxy).
const loginLimit = rateLimit({
  name: "login",
  windowMs: FIFTEEN_MINUTES,
  maxPerAccount: 10,
  maxPerAddress: 200,
  accountKeys: async (c) => {
    const email = await getBodyEmail(c);
    return [email && `email:${email}`];
  },
});
const registerLimit = rateLimit({ name: "register", windowMs: ONE_HOUR, maxPerAddress: 50 });
// Email and password changes re-check the current password, so they are guessable too.
const linkSessionLimit = rateLimit({
  name: "link-session",
  windowMs: FIFTEEN_MINUTES,
  maxPerAddress: 50,
});
const passwordCheckLimit = rateLimit({
  name: "password-check",
  windowMs: FIFTEEN_MINUTES,
  maxPerAddress: 50,
});

authController.post(
  "/api/auth/login",
  loginLimit,
  withApiHandler(async (req: Request) => {
    const input = loginSchema.parse(await req.json());
    const profile = await authService.login(input);
    return { data: profile };
  })
);

authController.post(
  "/api/auth/logout",
  withApiHandler(async () => {
    await authService.logout();
    return { data: { success: true } };
  })
);

authController.post(
  "/api/auth/register",
  registerLimit,
  withApiHandler(async (req: Request) => {
    const input = registerSchema.parse(await req.json());
    const profile = await authService.register(input);
    return { data: profile, meta: { requiresEmailConfirmation: profile === null } };
  })
);

authController.get(
  "/api/clinicians",
  withApiHandler(
    async () => {
      await requireAuth();
      const clinicians = await authService.listActiveClinicians();
      return { data: clinicians };
    },
    { cacheSeconds: 60 }
  )
);

authController.get(
  "/api/me",
  withApiHandler(async () => {
    const profile = await requireAuth();
    return { data: profile };
  })
);

// Account settings: any signed-in role, always the caller's own account.

authController.patch(
  "/api/me",
  withApiHandler(async (req: Request) => {
    const profile = await requireAuth();
    const input = updateOwnProfileSchema.parse(await req.json());
    return { data: await authService.updateOwnProfile(profile, input) };
  })
);

authController.post(
  "/api/me/email",
  passwordCheckLimit,
  withApiHandler(async (req: Request) => {
    const profile = await requireAuth();
    const input = changeEmailSchema.parse(await req.json());
    return { data: await authService.changeEmail(profile, input) };
  })
);

authController.post(
  "/api/me/password",
  passwordCheckLimit,
  withApiHandler(async (req: Request) => {
    const profile = await requireAuth();
    const input = changePasswordSchema.parse(await req.json());
    await authService.changePassword(profile, input);
    return { data: { success: true } };
  })
);

authController.get(
  "/api/users",
  withApiHandler(async (req: Request) => {
    const currentProfile = await requireAuth([ROLES.ADMIN]);
    const searchParams = Object.fromEntries(new URL(req.url).searchParams.entries());
    const query = paginationSchema.parse(searchParams);
    const role = roleFilterSchema.parse(searchParams.role || undefined);

    const paginated = await authService.listUsers(currentProfile, {
      page: query.page,
      pageSize: query.pageSize,
      search: query.search,
      role,
    });

    return { data: paginated.items, meta: paginated };
  })
);

// Clinic team members are invited with a 7-day link the admin sends; patients register themselves.
authController.post(
  "/api/users/invite",
  withApiHandler(async (req: Request) => {
    const currentProfile = await requireAuth([ROLES.ADMIN]);
    const input = inviteUserSchema.parse(await req.json());
    return { data: await authService.inviteUser(currentProfile, input, setupLinkRedirect(req)) };
  })
);

authController.post(
  "/api/users/:id/resend-link",
  withApiHandler(async (req: Request, context) => {
    const currentProfile = await requireAuth([ROLES.ADMIN]);
    const id = getIdParam(context);
    return { data: await authService.resendInviteLink(currentProfile, id, setupLinkRedirect(req)) };
  })
);

// The create-password page: start a session from the link's tokens, then set the password.
authController.post(
  "/api/auth/link-session",
  linkSessionLimit,
  withApiHandler(async (req: Request) => {
    const input = linkSessionSchema.parse(await req.json());
    return { data: await authService.startLinkSession(input) };
  })
);

authController.post(
  "/api/me/password/setup",
  passwordCheckLimit,
  withApiHandler(async (req: Request) => {
    const profile = await requireAuth();
    const input = setInitialPasswordSchema.parse(await req.json());
    await authService.setInitialPassword(profile, input);
    return { data: { success: true } };
  })
);

authController.patch(
  "/api/users/:id",
  withApiHandler(async (req: Request, context) => {
    const currentProfile = await requireAuth([ROLES.ADMIN]);
    const id = getIdParam(context);
    const body = await req.json();
    const input = updateUserSchema.parse(body);

    const updated = await authService.updateUser(currentProfile, id, input);
    return { data: updated };
  })
);
