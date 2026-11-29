import type { Role } from "@prisma/client";
import type { FrontDeskMessageDTO } from "@backend/modules/front-desk/application/dto/front-desk.types";

export interface FrontDeskPatient {
  id: string;
  profileId: string | null;
  patientNo: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
}

/** A clinic team member who can handle front-desk threads (staff or admin). */
export interface DeskMember {
  id: string;
  fullName: string;
  role: Role;
}

export interface FrontDeskThreadRecord {
  patient: FrontDeskPatient;
  /** Who handles the thread; null while unassigned. */
  assignee: DeskMember | null;
  lastMessage: { body: string; createdAt: Date; isFromPatient: boolean } | null;
  unreadCount: number;
}

export interface FrontDeskRepositoryPort {
  findPatient(patientId: string): Promise<FrontDeskPatient | null>;
  findPatientByProfileId(profileId: string): Promise<FrontDeskPatient | null>;
  /** Patients with at least one message, most recent activity first. */
  listActivePatientIds(limit: number): Promise<string[]>;
  /**
   * Thread summaries in the order of `patientIds`. `unreadFromPatient` picks whose unread
   * messages are counted: the patient's (for the desk) or the desk's (for the patient).
   */
  summarizeThreads(
    patientIds: string[],
    unreadFromPatient: boolean
  ): Promise<FrontDeskThreadRecord[]>;
  /** Most recent messages, returned oldest-first for display. */
  listRecent(patientId: string, limit: number): Promise<FrontDeskMessageDTO[]>;
  create(data: {
    patientId: string;
    senderId: string;
    isFromPatient: boolean;
    body: string;
  }): Promise<FrontDeskMessageDTO>;
  /** The patient ids whose threads are assigned to this person. */
  listAssignedPatientIds(assigneeId: string): Promise<string[]>;
  /** Who handles a patient's thread, or null while unassigned. */
  findAssignee(patientId: string): Promise<DeskMember | null>;
  /** Hands a patient's thread to a team member (replacing any previous assignee). */
  assign(patientId: string, assigneeId: string, assignedById: string): Promise<DeskMember>;
  /** An active staff member or admin with this id, or null. */
  findActiveDeskMember(profileId: string): Promise<DeskMember | null>;
  /** Everyone who can be assigned threads: active staff and admins, by name. */
  listActiveDeskMembers(): Promise<DeskMember[]>;
  /** Marks the other side's unread messages as read; returns how many changed. */
  markRead(patientId: string, readerIsPatient: boolean): Promise<number>;
}
