"use client";

import React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/form/PasswordInput";
import { Label } from "@/components/ui/label";
import { notify } from "@/lib/notify";
import { apiClient } from "@/lib/api-client";
import { ApiError } from "@/lib/api-client";
import { ROUTES } from "@/constants/routes";
import { registerSchema, type RegisterInput } from "@backend/contracts";

export default function RegisterPage() {
  const router = useRouter();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterInput>({ resolver: zodResolver(registerSchema) });

  const onSubmit = async (values: RegisterInput) => {
    try {
      const res = await apiClient.post<unknown>("/api/auth/register", values);
      if (res.meta?.requiresEmailConfirmation) {
        notify.success("Account created! Check your email to confirm your address, then sign in.");
        router.push(ROUTES.LOGIN);
        return;
      }
      notify.success("Account created! Please complete your patient profile.");
      router.push(ROUTES.ONBOARDING);
      router.refresh();
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 400 && err.details) {
        const fieldErrors = (err.details as { fieldErrors?: Record<string, string[]> })
          ?.fieldErrors;
        if (fieldErrors) {
          const firstErr = Object.values(fieldErrors).flat()[0];
          if (firstErr) {
            notify.error(firstErr);
            return;
          }
        }
      }
      const msg = err instanceof Error ? err.message : "Registration failed. Please try again.";
      notify.error(msg);
    }
  };

  return (
    <>
      <div className="mb-6 text-center">
        <h1 className="text-2xl font-bold tracking-tight">Create Patient Account</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Register to book clinic consultations and access prescriptions
        </p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {/* Full Name */}
        <div className="space-y-1.5">
          <Label htmlFor="fullName">Full name</Label>
          <Input
            id="fullName"
            type="text"
            autoComplete="name"
            placeholder="Juan dela Cruz"
            {...register("fullName")}
          />
          {errors.fullName && <p className="text-xs text-destructive">{errors.fullName.message}</p>}
        </div>

        {/* Email */}
        <div className="space-y-1.5">
          <Label htmlFor="email">Email address</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            {...register("email")}
          />
          {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
        </div>

        {/* Password */}
        <div className="space-y-1.5">
          <Label htmlFor="password">Password</Label>
          <PasswordInput id="password" autoComplete="new-password" {...register("password")} />
          {errors.password ? (
            <p className="text-xs text-destructive">{errors.password.message}</p>
          ) : (
            <p className="text-[11px] text-muted-foreground">
              Minimum 8 characters with at least 1 uppercase letter and 1 number.
            </p>
          )}
        </div>

        {/* Confirm Password */}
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
          {isSubmitting ? "Creating account…" : "Create account"}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href={ROUTES.LOGIN} className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
