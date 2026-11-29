"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { UserCheck } from "lucide-react";
import { PatientCredentialForm, useCreatePatient, PatientFormValues } from "@/features/patients";
import { ROLES, type CreatePatientInput } from "@backend/contracts";
import { useCurrentUser } from "@/features/auth/hooks/useCurrentUser";
import { LoadingState } from "@/components/feedback/LoadingState";
import { ROUTES } from "@/constants/routes";
import { QUERY_KEYS } from "@/constants/query-keys";

export default function OnboardingPage() {
  const router = useRouter();
  const { user, isLoading } = useCurrentUser();
  const queryClient = useQueryClient();
  const createPatientMutation = useCreatePatient();

  // The credential form is patient intake only: clinic team members, and patients who
  // already have a record, go straight to the app.
  const isExempt = Boolean(user && (user.role !== ROLES.PATIENT || user.patient));
  useEffect(() => {
    if (isExempt) router.replace(ROUTES.DASHBOARD);
  }, [isExempt, router]);

  const handleSubmit = async (formData: PatientFormValues) => {
    await createPatientMutation.mutateAsync(formData as unknown as CreatePatientInput);
    // Load the account with its new patient record first, so the app doesn't send the
    // patient straight back here from a stale "no record yet" copy.
    await queryClient.refetchQueries({ queryKey: QUERY_KEYS.CURRENT_USER });
    router.push(ROUTES.DASHBOARD);
    router.refresh();
  };

  if (isLoading || isExempt) {
    return (
      <div className="py-12">
        <LoadingState message="Checking account status..." />
      </div>
    );
  }

  return (
    <div data-wide="true" className="space-y-6">
      <div className="space-y-1 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <UserCheck className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Complete Patient Credential Form
        </h1>
        <p className="mx-auto max-w-md text-xs text-muted-foreground">
          Please provide your personal and emergency details to complete your clinic profile before
          booking appointments or accessing medical records.
        </p>
      </div>

      <div className="pt-2">
        <PatientCredentialForm
          mode="self-register"
          userRole={user?.role}
          onSubmit={handleSubmit}
          isSubmitting={createPatientMutation.isPending}
        />
      </div>
    </div>
  );
}
