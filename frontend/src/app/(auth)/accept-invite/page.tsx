"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { KeyRound, LinkIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/form/PasswordInput";
import { LoadingState } from "@/components/feedback/LoadingState";
import { apiClient } from "@/lib/api-client";
import { notify } from "@/lib/notify";
import { queueWelcome } from "@/lib/welcome";
import { ROUTES } from "@/constants/routes";
import { QUERY_KEYS } from "@/constants/query-keys";
import {
  setInitialPasswordSchema,
  type SetInitialPasswordInput,
  type UserProfile,
} from "@backend/contracts";

type Stage =
  | { kind: "checking" }
  | { kind: "invalid"; message: string }
  | { kind: "ready"; fullName: string; email: string };

const INVALID_LINK =
  "This link is invalid or has expired. Please ask your clinic administrator to send you a new one.";

/**
 * Reads what the link put in the address (it arrives in the #fragment, so it never reaches any
 * server log), then removes it from the address bar and history straight away. Two shapes:
 * a setup link's one-time code (`token_hash`), or a provider-sent link's session tokens.
 */
function takeLinkParams() {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  const query = new URLSearchParams(window.location.search);
  if (window.location.hash || window.location.search) {
    window.history.replaceState(null, "", window.location.pathname);
  }
  const type = fragment.get("type");
  const inviteToken = fragment.get("invite");
  const tokenHash = fragment.get("token_hash");
  const accessToken = fragment.get("access_token");
  const refreshToken = fragment.get("refresh_token");
  return {
    type,
    error: fragment.get("error_description") ?? query.get("error_description"),
    proof: inviteToken
      ? { inviteToken }
      : tokenHash
        ? { tokenHash, type: type ?? "recovery" }
        : accessToken && refreshToken
          ? { accessToken, refreshToken }
          : null,
  };
}

/** Where emailed links land: invited team members (and resets) create their password here. */
export default function AcceptInvitePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [stage, setStage] = useState<Stage>({ kind: "checking" });
  const started = useRef(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SetInitialPasswordInput>({ resolver: zodResolver(setInitialPasswordSchema) });

  useEffect(() => {
    if (started.current) return; // React dev mode runs effects twice; the tokens are single-use.
    started.current = true;

    const { proof, type, error } = takeLinkParams();
    if (error || !proof) {
      setStage({
        kind: "invalid",
        message: error ? INVALID_LINK : "Open this page from the link in your email.",
      });
      return;
    }

    apiClient
      .post<UserProfile>("/api/auth/link-session", proof)
      .then(({ data: profile }) => {
        queryClient.setQueryData(QUERY_KEYS.CURRENT_USER, profile);
        // An email-confirmation link from registration: the password already exists.
        if (type === "signup") {
          queueWelcome({
            title: "Welcome to ClinicBase",
            name: profile.fullName,
            subtitle: "Your email is confirmed.",
          });
          router.replace(ROUTES.DASHBOARD);
          return;
        }
        setStage({ kind: "ready", fullName: profile.fullName, email: profile.email });
      })
      .catch((err: unknown) =>
        setStage({ kind: "invalid", message: err instanceof Error ? err.message : INVALID_LINK })
      );
  }, [queryClient, router]);

  const onSubmit = async (values: SetInitialPasswordInput) => {
    try {
      await apiClient.post("/api/me/password/setup", values);
      queueWelcome({
        title: "Welcome to ClinicBase",
        name: stage.kind === "ready" ? stage.fullName : undefined,
        subtitle: "Your password is set. You're all signed in.",
      });
      await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.CURRENT_USER });
      router.replace(ROUTES.DASHBOARD);
    } catch (err: unknown) {
      notify.error(err instanceof Error ? err.message : "Could not save your password.");
    }
  };

  if (stage.kind === "checking") {
    return <LoadingState message="Opening your invitation…" className="py-12" />;
  }

  if (stage.kind === "invalid") {
    return (
      <div className="space-y-5 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
          <LinkIcon className="h-6 w-6" aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">This link can&apos;t be used</h1>
          <p className="mt-2 text-sm text-muted-foreground">{stage.message}</p>
        </div>
        <Button asChild variant="outline" className="w-full">
          <Link href={ROUTES.LOGIN}>Go to sign in</Link>
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className="mb-6 text-center">
        <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <KeyRound className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="text-2xl font-bold tracking-tight">Create your password</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Welcome, {stage.fullName}. You&apos;ll sign in with{" "}
          <span className="font-medium text-foreground">{stage.email}</span>.
        </p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {/* Lets password managers save the new password against the right account. */}
        <input type="email" autoComplete="username" value={stage.email} readOnly hidden />

        <div className="space-y-1.5">
          <Label htmlFor="newPassword">New password</Label>
          <PasswordInput
            id="newPassword"
            autoComplete="new-password"
            {...register("newPassword")}
          />
          {errors.newPassword ? (
            <p className="text-xs text-destructive">{errors.newPassword.message}</p>
          ) : (
            <p className="text-[11px] text-muted-foreground">
              Minimum 8 characters with at least 1 uppercase letter and 1 number.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="confirmPassword">Confirm password</Label>
          <PasswordInput
            id="confirmPassword"
            autoComplete="new-password"
            {...register("confirmPassword")}
          />
          {errors.confirmPassword && (
            <p className="text-xs text-destructive">{errors.confirmPassword.message}</p>
          )}
        </div>

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? "Saving…" : "Save password and continue"}
        </Button>
      </form>
    </>
  );
}
