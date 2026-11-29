import type { Role } from "@prisma/client";
import type {
  DeskMember,
  FrontDeskPatient,
  FrontDeskRepositoryPort,
  FrontDeskThreadRecord,
} from "@backend/modules/front-desk/application/ports/outbound/front-desk-repository.port";
import type { SendFrontDeskMessageInput } from "@backend/modules/front-desk/application/dto/front-desk.schema";
import type {
  FrontDeskChatDTO,
  FrontDeskMessageDTO,
  FrontDeskThreadDTO,
} from "@backend/modules/front-desk/application/dto/front-desk.types";
import type { AuditLogPort } from "@backend/shared/application/ports/audit-log.port";
import { FRONT_DESK_CONFIG } from "@backend/modules/front-desk/domain/constants/front-desk.constants";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@backend/shared/domain/errors/app-error";
import { formatFullName } from "@backend/shared/domain/person-name";
import { ROLES } from "@backend/shared/domain/roles";

type Viewer = { id: string; role: Role };

/**
 * Who does what with a patient's thread with the clinic:
 *  - Patient: their own thread; can always write.
 *  - Admin: sees and reads every thread, assigns each to a staff member (or to themselves to
 *    take over), and can reply only on threads assigned to themselves.
 *  - Staff: sees, reads and replies only on threads assigned to them.
 *  - Clinicians: no access (they talk to patients in consultation chats).
 */
const NOT_FOR_ROLE = "Front-desk chats are for patients and clinic staff.";
const NO_ACCOUNT_REASON =
  "This patient has no ClinicBase account yet, so they can't receive messages.";

function getPatientName(patient: FrontDeskPatient): string {
  return formatFullName(patient.firstName, patient.middleName, patient.lastName);
}

function isAdmin(viewer: Viewer): boolean {
  return viewer.role === ROLES.ADMIN;
}

function isAssignee(viewer: Viewer, assignee: DeskMember | null): boolean {
  return assignee?.id === viewer.id;
}

/** Why a clinic-side viewer can't reply, or null when they can. */
function deskReadOnlyReason(
  viewer: Viewer,
  patient: FrontDeskPatient,
  assignee: DeskMember | null
) {
  if (patient.profileId === null) return NO_ACCOUNT_REASON;
  if (isAssignee(viewer, assignee)) return null;
  if (!assignee)
    return "Not assigned yet. Assign this conversation to a staff member, or to yourself to reply.";
  return `Handled by ${assignee.fullName}. Assign it to yourself to take over.`;
}

function toThread(record: FrontDeskThreadRecord, viewerIsPatient: boolean): FrontDeskThreadDTO {
  const { patient, lastMessage } = record;
  return {
    patientId: patient.id,
    patientName: getPatientName(patient),
    patientNo: patient.patientNo,
    lastMessage: lastMessage && {
      body: lastMessage.body,
      createdAt: lastMessage.createdAt,
      isMine: lastMessage.isFromPatient === viewerIsPatient,
    },
    unreadCount: record.unreadCount,
    // The patient talks to "the clinic"; who handles it is internal.
    ...(viewerIsPatient ? {} : { assignee: record.assignee }),
  };
}

const lastActivity = (thread: FrontDeskThreadDTO) =>
  thread.lastMessage ? new Date(thread.lastMessage.createdAt).getTime() : 0;

export interface FrontDeskServiceDeps {
  frontDeskRepository: FrontDeskRepositoryPort;
  auditLog: AuditLogPort;
}

export type FrontDeskService = ReturnType<typeof createFrontDeskService>;

export function createFrontDeskService({ frontDeskRepository, auditLog }: FrontDeskServiceDeps) {
  /**
   * Loads the thread the viewer wants and checks they may open it.
   * `write`: replying (or marking read), which on the clinic side is the assignee's job only.
   */
  async function openThread(viewer: Viewer, patientId: string, access: "read" | "write") {
    if (viewer.role !== ROLES.PATIENT && viewer.role !== ROLES.STAFF && !isAdmin(viewer)) {
      throw new ForbiddenError(NOT_FOR_ROLE);
    }
    const patient = await frontDeskRepository.findPatient(patientId);
    if (!patient) throw new NotFoundError("Patient not found.");

    if (viewer.role === ROLES.PATIENT) {
      if (patient.profileId !== viewer.id) {
        throw new ForbiddenError("You can only open your own conversation with the clinic.");
      }
      return { patient, assignee: null };
    }

    const assignee = await frontDeskRepository.findAssignee(patient.id);
    const mayRead = isAdmin(viewer) || isAssignee(viewer, assignee);
    if (!mayRead) throw new ForbiddenError("This conversation is assigned to someone else.");
    if (access === "write") {
      const reason = deskReadOnlyReason(viewer, patient, assignee);
      if (reason) throw new ForbiddenError(reason);
    }
    return { patient, assignee };
  }

  return {
    /** Patient: their one thread. Admin: every active thread. Staff: threads assigned to them. */
    async listThreads(viewer: Viewer): Promise<FrontDeskThreadDTO[]> {
      if (viewer.role === ROLES.PATIENT) {
        const patient = await frontDeskRepository.findPatientByProfileId(viewer.id);
        if (!patient) return [];
        const records = await frontDeskRepository.summarizeThreads([patient.id], false);
        return records.map((record) => toThread(record, true));
      }
      if (viewer.role !== ROLES.STAFF && !isAdmin(viewer)) throw new ForbiddenError(NOT_FOR_ROLE);

      const ids = isAdmin(viewer)
        ? await frontDeskRepository.listActivePatientIds(FRONT_DESK_CONFIG.INBOX_LIMIT)
        : await frontDeskRepository.listAssignedPatientIds(viewer.id);
      const records = await frontDeskRepository.summarizeThreads(ids, true);
      return records
        .map((record) => toThread(record, false))
        .sort((a, b) => lastActivity(b) - lastActivity(a));
    },

    async getChat(viewer: Viewer, patientId: string): Promise<FrontDeskChatDTO> {
      const { patient, assignee } = await openThread(viewer, patientId, "read");
      const messages = await frontDeskRepository.listRecent(
        patient.id,
        FRONT_DESK_CONFIG.HISTORY_LIMIT
      );
      const base = { messages, patientName: getPatientName(patient), patientNo: patient.patientNo };

      if (viewer.role === ROLES.PATIENT) return { ...base, canSend: true };
      const readOnlyReason = deskReadOnlyReason(viewer, patient, assignee);
      return {
        ...base,
        canSend: readOnlyReason === null,
        ...(readOnlyReason ? { readOnlyReason } : {}),
        assignee,
        canAssign: isAdmin(viewer),
      };
    },

    async sendMessage(
      viewer: Viewer,
      patientId: string,
      input: SendFrontDeskMessageInput
    ): Promise<FrontDeskMessageDTO> {
      const { patient } = await openThread(viewer, patientId, "write");
      if (patient.profileId === null) throw new ConflictError(NO_ACCOUNT_REASON);
      return frontDeskRepository.create({
        patientId: patient.id,
        senderId: viewer.id,
        isFromPatient: viewer.role === ROLES.PATIENT,
        body: input.body,
      });
    },

    /**
     * Marks the other side's messages read. On the clinic side only the assignee does this,
     * so an admin reviewing a thread never hides new messages from the person handling it.
     */
    async markAsRead(viewer: Viewer, patientId: string): Promise<{ updated: number }> {
      const { patient, assignee } = await openThread(viewer, patientId, "read");
      const viewerIsPatient = viewer.role === ROLES.PATIENT;
      if (!viewerIsPatient && !isAssignee(viewer, assignee)) return { updated: 0 };
      const updated = await frontDeskRepository.markRead(patient.id, viewerIsPatient);
      return { updated };
    },

    /** Admin: hand a patient's thread to a staff member, or to themselves to take over. */
    async assign(viewer: Viewer, patientId: string, assigneeId: string) {
      if (!isAdmin(viewer))
        throw new ForbiddenError("Only administrators can assign conversations.");
      const patient = await frontDeskRepository.findPatient(patientId);
      if (!patient) throw new NotFoundError("Patient not found.");
      const member = await frontDeskRepository.findActiveDeskMember(assigneeId);
      if (!member) throw new ValidationError("Choose an active staff member or administrator.");

      const assignee = await frontDeskRepository.assign(patient.id, member.id, viewer.id);
      await auditLog.log({
        actorId: viewer.id,
        action: "ASSIGN",
        entity: "FrontDeskThread",
        entityId: patient.id,
        metadata: { assigneeId: member.id, assigneeRole: member.role },
      });
      return assignee;
    },

    /** Admin: everyone a thread can be assigned to. */
    async listAssignableMembers(viewer: Viewer): Promise<DeskMember[]> {
      if (!isAdmin(viewer))
        throw new ForbiddenError("Only administrators can assign conversations.");
      return frontDeskRepository.listActiveDeskMembers();
    },
  };
}
