import type { Role } from "@prisma/client";

export interface FrontDeskMessageDTO {
  id: string;
  body: string;
  createdAt: Date | string;
  readAt: Date | string | null;
  sender: { id: string; fullName: string; role: Role };
}

/** One row of a front-desk inbox: a patient's thread with the clinic. */
export interface FrontDeskThreadDTO {
  patientId: string;
  patientName: string;
  patientNo: string;
  /** `isMine`: sent by the viewer's side (the patient, or the desk as a whole). */
  lastMessage: { body: string; createdAt: Date | string; isMine: boolean } | null;
  /** Messages from the other side not yet read by the viewer's side. */
  unreadCount: number;
  /** Clinic side only: who handles this thread (null: unassigned). Hidden from patients. */
  assignee?: FrontDeskAssigneeDTO | null;
}

/** The staff member or admin handling a patient's thread. */
export interface FrontDeskAssigneeDTO {
  id: string;
  fullName: string;
  role: Role;
}

export interface FrontDeskChatDTO {
  messages: FrontDeskMessageDTO[];
  /** Whether the viewer may reply here (see readOnlyReason when false). */
  canSend: boolean;
  /** Why the viewer can't reply: no patient account, or the thread is handled by someone else. */
  readOnlyReason?: string;
  /** Clinic side only: who handles this thread (null: unassigned). */
  assignee?: FrontDeskAssigneeDTO | null;
  /** Admins: may (re)assign the thread, including to themselves to take over. */
  canAssign?: boolean;
  patientName: string;
  patientNo: string;
}
