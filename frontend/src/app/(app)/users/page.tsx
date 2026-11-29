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
import { CheckCircle2, Clock, Copy, Mail, UserPlus } from "lucide-react";
import type { InviteUserInput, UserProfile } from "@backend/contracts";
import { UserTable } from "@/features/users/components/UserTable";
import { ROLE_LABELS } from "@/components/layout/SidebarUserCard";
import { formatDateTime } from "@/lib/date";

type InviteForm = InviteUserInput;

const EMPTY_INVITE: InviteForm = { fullName: "", email: "", role: "STAFF" };

/** An invitation link for the admin to send (Gmail draft or copy). */
interface InviteLinkResult {
  fullName: string;
  email: string;
  role: UserProfile["role"];
  setupLink: string;
  expiresAt: string;
  /** True for a new invitation, false for a resent link. */
  isNew: boolean;
}

interface InviteLinkResponse {
  setupLink: string;
  expiresAt: string;
}

/** A ready-to-send Gmail draft with the invitation, opened in a new tab. */
function gmailDraftUrl(invite: InviteLinkResult): string {
  const role = ROLE_LABELS[invite.role] ?? invite.role;
  const body = [
    `Hi ${invite.fullName},`,
    "",
    `You've been invited to ClinicBase as ${role}. Open this link to create your password and sign in:`,
    "",
    invite.setupLink,
    "",
    `The link works once and expires on ${formatDateTime(invite.expiresAt)}.`,
  ].join("\n");
  const params = new URLSearchParams({
    view: "cm",
    fs: "1",
    to: invite.email,
    su: "Your ClinicBase invitation",
    body,
  });
  return `https://mail.google.com/mail/?${params.toString()}`;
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
      const res = await apiClient.post<{ user: UserProfile } & InviteLinkResponse>(
        "/api/users/invite",
        input
      );
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
    onError: (err: Error) => notify.error(err.message || "Failed to send the invitation"),
  });
}

function useResendLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string) => {
      const res = await apiClient.post<InviteLinkResponse>(`/api/users/${userId}/resend-link`, {});
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
    onError: (err: Error) => notify.error(err.message || "Failed to create a new link"),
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
  const [linkResult, setLinkResult] = useState<InviteLinkResult | null>(null);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [deactivatingUser, setDeactivatingUser] = useState<UserProfile | null>(null);
  const [form, setForm] = useState<InviteForm>(EMPTY_INVITE);

  const { data, isLoading, error, refetch } = useUsers(search, page);
  const users = data?.items ?? [];
  const meta = data?.meta;
  const inviteMutation = useInviteUser();
  const resendMutation = useResendLink();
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
      role: result.user.role,
      setupLink: result.setupLink,
      expiresAt: result.expiresAt,
      isNew: true,
    });
  };

  const handleResendLink = async (user: UserProfile) => {
    const link = await resendMutation.mutateAsync(user.id);
    setLinkResult({
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      ...link,
      isNew: false,
    });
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
        onResendLink={handleResendLink}
        resendingUserId={resendMutation.isPending ? resendMutation.variables : undefined}
      />

      {/* Invite Dialog */}
      <Dialog open={isInviteOpen} onOpenChange={setIsInviteOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Invite a team member</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            You&apos;ll get a 7-day invitation link to send them from your Gmail. They open it,
            create their own password, and they&apos;re in.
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
              {inviteMutation.isPending ? "Creating…" : "Create invitation"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Invitation link: send it from Gmail or copy it */}
      <Dialog open={Boolean(linkResult)} onOpenChange={(open) => !open && setLinkResult(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{linkResult?.isNew ? "Invitation ready" : "New link ready"}</DialogTitle>
          </DialogHeader>
          {linkResult && (
            <div className="space-y-4">
              <p className="flex gap-2 text-sm">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>
                  Send this link to <strong>{linkResult.fullName}</strong> ({linkResult.email}). It
                  lets them sign in once and create their own password.
                  {!linkResult.isNew && " Any earlier link no longer works."}
                </span>
              </p>
              <Input
                readOnly
                value={linkResult.setupLink}
                onFocus={(e) => e.currentTarget.select()}
                className="font-mono text-xs"
                aria-label="Invitation link"
              />
              <div className="grid gap-2 sm:grid-cols-2">
                <Button asChild className="gap-2">
                  <a href={gmailDraftUrl(linkResult)} target="_blank" rel="noopener noreferrer">
                    <Mail className="h-4 w-4" /> Send with Gmail
                  </a>
                </Button>
                <Button
                  variant="outline"
                  className="gap-2"
                  onClick={() => copyToClipboard(linkResult.setupLink)}
                >
                  <Copy className="h-4 w-4" /> Copy link
                </Button>
              </div>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Clock className="h-3.5 w-3.5" />
                Valid until {formatDateTime(linkResult.expiresAt)} (7 days). If it expires, use
                &ldquo;Resend link&rdquo; on their row.
              </p>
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
