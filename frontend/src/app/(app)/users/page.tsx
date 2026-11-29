"use client";

import React, { useState } from "react";
import { ROUTES } from "@/constants/routes";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/feedback/ConfirmDialog";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { notify } from "@/lib/notify";
import { CheckCircle2, Copy, MailWarning, UserPlus } from "lucide-react";
import type { InviteUserInput, UserProfile } from "@backend/contracts";
import { UserTable } from "@/features/users/components/UserTable";

type InviteForm = InviteUserInput;

const EMPTY_INVITE: InviteForm = { fullName: "", email: "", role: "STAFF" };

/** A link shown to the admin to share with the invitee (by email, chat, etc.). */
interface SetupLinkResult {
  fullName: string;
  email: string;
  setupLink: string | null;
  /** Set for a new invitation: whether the invitation email went out. */
  emailSent?: boolean;
}

function useUsers(search?: string, page = 1) {
  return useQuery({
    queryKey: ["users", search, page],
    queryFn: async () => {
      const res = await apiClient.get<UserProfile[]>("/api/users", {
        params: { search, page, pageSize: 10 },
      });
      return {
        items: res.data ?? [],
        meta: (res.meta ?? { total: 0, page: 1, pageSize: 10, totalPages: 1 }) as {
          total: number;
          page: number;
          pageSize: number;
          totalPages: number;
        },
      };
    },
    staleTime: 1000 * 30,
    placeholderData: (prev) => prev,
  });
}

function useInviteUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: InviteForm) => {
      const res = await apiClient.post<{
        user: UserProfile;
        emailSent: boolean;
        setupLink: string | null;
      }>("/api/users/invite", input);
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
    onError: (err: Error) => notify.error(err.message || "Failed to send the invitation"),
  });
}

function useSetupLink() {
  return useMutation({
    mutationFn: async (userId: string) => {
      const res = await apiClient.post<{ setupLink: string }>(
        `/api/users/${userId}/setup-link`,
        {}
      );
      return res.data.setupLink;
    },
    onError: (err: Error) => notify.error(err.message || "Failed to create a setup link"),
  });
}

async function copyToClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    notify.success("Link copied. Paste it into an email or chat to the person.");
  } catch {
    notify.error("Couldn't copy automatically. Select the link and copy it.");
  }
}

function useUpdateUser(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { role?: string; isActive?: boolean }) => {
      const res = await apiClient.patch<UserProfile>(`/api/users/${id}`, input);
      return res.data;
    },
    onSuccess: () => {
      notify.success("User updated");
      qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (err: Error) => notify.error(err.message || "Failed to update user"),
  });
}

export default function UsersPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [linkResult, setLinkResult] = useState<SetupLinkResult | null>(null);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [deactivatingUser, setDeactivatingUser] = useState<UserProfile | null>(null);
  const [form, setForm] = useState<InviteForm>(EMPTY_INVITE);

  const { data, isLoading, error, refetch } = useUsers(search, page);
  const users = data?.items ?? [];
  const meta = data?.meta;
  const inviteMutation = useInviteUser();
  const setupLinkMutation = useSetupLink();
  const updateMutation = useUpdateUser(editingUser?.id || "");
  const deactivateMutation = useUpdateUser(deactivatingUser?.id || "");

  const handleInvite = async () => {
    if (!form.fullName.trim() || !form.email.trim()) {
      notify.error("Please enter the person's name and email");
      return;
    }
    const result = await inviteMutation.mutateAsync(form);
    setIsInviteOpen(false);
    setForm(EMPTY_INVITE);
    setLinkResult({
      fullName: result.user.fullName,
      email: result.user.email,
      setupLink: result.setupLink,
      emailSent: result.emailSent,
    });
  };

  const handleGetSetupLink = async (user: UserProfile) => {
    const setupLink = await setupLinkMutation.mutateAsync(user.id);
    setLinkResult({ fullName: user.fullName, email: user.email, setupLink });
  };

  const handleUpdateRole = async (newRole: string) => {
    if (!editingUser) return;
    await updateMutation.mutateAsync({ role: newRole });
    setEditingUser(null);
  };

  const handleToggleActive = async () => {
    if (!deactivatingUser) return;
    await deactivateMutation.mutateAsync({ isActive: !deactivatingUser.isActive });
    setDeactivatingUser(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        feature={ROUTES.USERS}
        title="User Management"
        description="Invite clinicians, staff and admins. Patients create their own accounts."
        actions={
          <Button onClick={() => setIsInviteOpen(true)} className="gap-2">
            <UserPlus className="h-4 w-4" /> Invite team member
          </Button>
        }
      />

      {/* Search */}
      <div className="flex items-center gap-3">
        <Input
          placeholder="Search by name or email…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="max-w-sm"
        />
      </div>

      <UserTable
        users={users ?? []}
        isLoading={isLoading}
        error={error as Error | null}
        onRetry={refetch}
        pagination={{
          page,
          pageSize: meta?.pageSize ?? 10,
          total: meta?.total ?? 0,
          totalPages: meta?.totalPages ?? 1,
          onPageChange: setPage,
        }}
        onEditRole={setEditingUser}
        onToggleActive={setDeactivatingUser}
        onGetSetupLink={handleGetSetupLink}
      />

      {/* Invite Dialog */}
      <Dialog open={isInviteOpen} onOpenChange={setIsInviteOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Invite a team member</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            They&apos;ll get a link to sign in and create their own password. You&apos;ll also get
            the link to share yourself.
          </p>
          <div className="space-y-4 pt-1">
            <div className="space-y-1">
              <Label htmlFor="invite-name">Full name *</Label>
              <Input
                id="invite-name"
                placeholder="e.g. Dr. Juan Dela Cruz"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="invite-email">Email address *</Label>
              <Input
                id="invite-email"
                type="email"
                placeholder="name@gmail.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Role *</Label>
              <Select
                value={form.role}
                onValueChange={(v) => setForm({ ...form, role: v as InviteForm["role"] })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CLINICIAN">Clinician (doctor)</SelectItem>
                  <SelectItem value="STAFF">Staff (front desk)</SelectItem>
                  <SelectItem value="ADMIN">Admin</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsInviteOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleInvite} disabled={inviteMutation.isPending}>
              {inviteMutation.isPending ? "Sending…" : "Send invitation"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Setup link result */}
      <Dialog open={Boolean(linkResult)} onOpenChange={(open) => !open && setLinkResult(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {linkResult?.emailSent === undefined ? "Setup link" : "Invitation created"}
            </DialogTitle>
          </DialogHeader>
          {linkResult && (
            <div className="space-y-4">
              {linkResult.emailSent === true && (
                <p className="flex gap-2 text-sm">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    An invitation email was sent to <strong>{linkResult.email}</strong>. If it
                    doesn&apos;t arrive, send them the link below.
                  </span>
                </p>
              )}
              {linkResult.emailSent === false && (
                <p className="flex gap-2 text-sm">
                  <MailWarning className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    The account for <strong>{linkResult.email}</strong> is ready, but the email
                    couldn&apos;t be sent. Send them the link below yourself.
                  </span>
                </p>
              )}
              {linkResult.emailSent === undefined && (
                <p className="text-sm text-muted-foreground">
                  Send this link to{" "}
                  <strong className="text-foreground">{linkResult.fullName}</strong> (
                  {linkResult.email}). It lets them sign in once and set a new password.
                </p>
              )}
              {linkResult.setupLink ? (
                <div className="space-y-2">
                  <Input
                    readOnly
                    value={linkResult.setupLink}
                    onFocus={(e) => e.currentTarget.select()}
                    className="font-mono text-xs"
                    aria-label="Setup link"
                  />
                  <Button
                    className="w-full gap-2"
                    onClick={() => copyToClipboard(linkResult.setupLink!)}
                  >
                    <Copy className="h-4 w-4" /> Copy link
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    Works once and expires after a while. Use &ldquo;Setup link&rdquo; on their row
                    to make a new one.
                  </p>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No link could be made right now. Use &ldquo;Setup link&rdquo; on their row to try
                  again.
                </p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Role Dialog */}
      {editingUser && (
        <Dialog open={Boolean(editingUser)} onOpenChange={() => setEditingUser(null)}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Change Role</DialogTitle>
            </DialogHeader>
            <div className="space-y-3 pt-2">
              <p className="text-sm text-muted-foreground">
                Changing role for:{" "}
                <span className="font-medium text-foreground">{editingUser.fullName}</span>
              </p>
              <Select defaultValue={editingUser.role} onValueChange={(v) => handleUpdateRole(v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ADMIN">Admin</SelectItem>
                  <SelectItem value="CLINICIAN">Clinician</SelectItem>
                  <SelectItem value="STAFF">Staff</SelectItem>
                  <SelectItem value="PATIENT">Patient</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditingUser(null)}>
                Cancel
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Deactivate/Activate Confirm */}
      <ConfirmDialog
        open={Boolean(deactivatingUser)}
        onOpenChange={() => setDeactivatingUser(null)}
        title={deactivatingUser?.isActive ? "Deactivate User" : "Activate User"}
        description={
          deactivatingUser?.isActive
            ? `Are you sure you want to deactivate ${deactivatingUser?.fullName}? They will no longer be able to log in.`
            : `Reactivate ${deactivatingUser?.fullName}? They will regain login access.`
        }
        confirmLabel={deactivatingUser?.isActive ? "Deactivate" : "Activate"}
        variant={deactivatingUser?.isActive ? "destructive" : "default"}
        onConfirm={handleToggleActive}
        isLoading={deactivateMutation.isPending}
      />
    </div>
  );
}
