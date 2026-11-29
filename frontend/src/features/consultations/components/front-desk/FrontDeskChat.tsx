"use client";

import React, { useCallback } from "react";
import { Building2, UserCheck } from "lucide-react";
import { ROLES, type ChatParticipant, type FrontDeskAssigneeDTO } from "@backend/contracts";
import { ROUTES } from "@/constants/routes";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ROLE_LABELS } from "@/components/layout/SidebarUserCard";
import { ChatHeader } from "@/features/consultations/components/chat/ChatHeader";
import { ChatPanel } from "@/features/consultations/components/chat/ChatPanel";
import type { ChatMessageView } from "@/features/consultations/utils/group-messages";
import {
  useAssignFrontDeskThread,
  useDeskAssignees,
  useFrontDeskChat,
  useMarkFrontDeskRead,
  useSendFrontDeskMessage,
} from "@/features/consultations/hooks/useFrontDesk";

/** What the patient sees as the other side of the thread. */
export const FRONT_DESK_NAME = "Clinic front desk";
const PATIENT_HINT =
  "Ask about bookings, payments or medicine pickups. Clinic staff reply here. For medical questions, message your doctor.";
const DESK_HINT = "Administrative questions only: bookings, payments, pickups. Say hello 👋";

interface FrontDeskChatProps {
  patientId: string;
  currentUser: ChatParticipant;
}

/** Admins: who handles this thread, with controls to assign it or take it over. */
function AssignmentBar({
  patientId,
  assignee,
  currentUserId,
}: {
  patientId: string;
  assignee: FrontDeskAssigneeDTO | null;
  currentUserId: string;
}) {
  const { data: members = [] } = useDeskAssignees(true);
  const assign = useAssignFrontDeskThread(patientId);
  const isMine = assignee?.id === currentUserId;

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border/70 bg-muted/40 px-4 py-2.5 text-sm">
      <UserCheck className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="text-muted-foreground">Handled by</span>
      <Select
        value={assignee?.id ?? ""}
        onValueChange={(id) => id !== assignee?.id && assign.mutate(id)}
        disabled={assign.isPending}
      >
        <SelectTrigger
          className="h-8 w-auto min-w-[12rem] bg-card text-sm"
          aria-label="Assign this conversation"
        >
          <SelectValue placeholder="Unassigned: choose someone" />
        </SelectTrigger>
        <SelectContent>
          {members.map((m) => (
            <SelectItem key={m.id} value={m.id}>
              {m.id === currentUserId ? `${m.fullName} (you)` : m.fullName} ·{" "}
              {ROLE_LABELS[m.role] ?? m.role}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {!isMine && (
        <Button
          size="sm"
          variant="outline"
          className="ml-auto h-8"
          onClick={() => assign.mutate(currentUserId)}
          disabled={assign.isPending}
        >
          Take over
        </Button>
      )}
    </div>
  );
}

/**
 * A patient's administrative thread with the clinic. On the clinic side an admin assigns it
 * to one staff member (or takes it over); only that person replies, admins can read all.
 */
export function FrontDeskChat({ patientId, currentUser }: FrontDeskChatProps) {
  const viewerIsPatient = currentUser.role === ROLES.PATIENT;
  const { data, isLoading, error, refetch } = useFrontDeskChat(patientId);
  const sendMutation = useSendFrontDeskMessage(patientId, currentUser);
  const messages = data?.messages ?? [];

  useMarkFrontDeskRead(patientId, messages, viewerIsPatient);

  // Every clinic-side message sits on the clinic side, whoever on the team sent it.
  const isOwnSide = useCallback(
    (m: ChatMessageView) => (m.sender.role === ROLES.PATIENT) === viewerIsPatient,
    [viewerIsPatient]
  );

  const counterpartName = viewerIsPatient ? FRONT_DESK_NAME : (data?.patientName ?? "Patient");
  const subtitle = viewerIsPatient
    ? "Clinic staff · bookings, payments, pickups"
    : `${data?.patientNo ?? ""} · Front-desk conversation`;

  return (
    <ChatPanel
      variant="inbox"
      header={
        <ChatHeader
          counterpartName={counterpartName}
          subtitle={subtitle}
          backHref={ROUTES.MESSAGES}
          backClassName="md:hidden"
          avatarIcon={viewerIsPatient ? <Building2 className="h-5 w-5" /> : undefined}
        />
      }
      toolbar={
        data?.canAssign ? (
          <AssignmentBar
            patientId={patientId}
            assignee={data.assignee ?? null}
            currentUserId={currentUser.id}
          />
        ) : undefined
      }
      counterpartName={counterpartName}
      currentUserId={currentUser.id}
      messages={messages}
      isLoading={isLoading}
      error={error}
      onRetry={() => refetch()}
      canSend={data?.canSend}
      onSend={(body) => sendMutation.mutate(body)}
      emptyHint={viewerIsPatient ? PATIENT_HINT : DESK_HINT}
      readOnlyReason={data?.readOnlyReason}
      isOwnSide={isOwnSide}
      showSenderNames={!viewerIsPatient}
    />
  );
}
