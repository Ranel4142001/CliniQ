import { describe, it, expect, vi, afterEach } from "vitest";
import { createFrontDeskService } from "@backend/modules/front-desk/application/services/front-desk.service";
import type { FrontDeskRepositoryPort } from "@backend/modules/front-desk/application/ports/outbound/front-desk-repository.port";
import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@backend/shared/domain/errors/app-error";
import { fakeAuditLog } from "../../support/fakes";

const notImplemented = () => Promise.reject(new Error("not stubbed in this test"));

const frontDeskRepository: FrontDeskRepositoryPort = {
  findPatient: notImplemented,
  findPatientByProfileId: notImplemented,
  listActivePatientIds: notImplemented,
  summarizeThreads: notImplemented,
  listRecent: () => Promise.resolve([]),
  create: notImplemented,
  markRead: notImplemented,
  listAssignedPatientIds: notImplemented,
  findAssignee: () => Promise.resolve(null),
  assign: notImplemented,
  findActiveDeskMember: notImplemented,
  listActiveDeskMembers: notImplemented,
};

const auditLog = fakeAuditLog();
const service = createFrontDeskService({ frontDeskRepository, auditLog });

const PATIENT_ID = "11111111-1111-4111-8111-111111111111";
const PATIENT_PROFILE = { id: "patient-profile", role: "PATIENT" as const };
const STAFF = { id: "staff-1", role: "STAFF" as const };
const OTHER_STAFF = { id: "staff-2", role: "STAFF" as const };
const ADMIN = { id: "admin-1", role: "ADMIN" as const };
const CLINICIAN = { id: "clinician-1", role: "CLINICIAN" as const };

const member = (viewer: { id: string; role: "STAFF" | "ADMIN" }, fullName = "Ana Santos") => ({
  id: viewer.id,
  fullName,
  role: viewer.role,
});

const patient = {
  id: PATIENT_ID,
  profileId: PATIENT_PROFILE.id,
  patientNo: "PT-261110-347",
  firstName: "Maria Clara",
  middleName: null,
  lastName: "Santos",
};

const sentMessage = {
  id: "m1",
  body: "Hi",
  createdAt: new Date(),
  readAt: null,
  sender: { id: STAFF.id, fullName: "Ana Santos", role: "STAFF" as const },
};

function assignedTo(viewer: { id: string; role: "STAFF" | "ADMIN" } | null) {
  vi.spyOn(frontDeskRepository, "findPatient").mockResolvedValue(patient);
  vi.spyOn(frontDeskRepository, "findAssignee").mockResolvedValue(viewer && member(viewer));
}

describe("Front-desk thread access", () => {
  afterEach(() => vi.restoreAllMocks());

  it("lets the patient always open and write in their own thread", async () => {
    assignedTo(null);
    const chat = await service.getChat(PATIENT_PROFILE, PATIENT_ID);
    expect(chat).toMatchObject({ canSend: true, patientName: "Maria Clara Santos" });
    expect(chat).not.toHaveProperty("assignee");
  });

  it("lets the assigned staff member read and reply", async () => {
    assignedTo(STAFF);
    expect(await service.getChat(STAFF, PATIENT_ID)).toMatchObject({
      canSend: true,
      canAssign: false,
    });
  });

  it("keeps other staff members out of a thread that isn't theirs", async () => {
    assignedTo(STAFF);
    await expect(service.getChat(OTHER_STAFF, PATIENT_ID)).rejects.toThrow(ForbiddenError);
    await expect(service.sendMessage(OTHER_STAFF, PATIENT_ID, { body: "Hi" })).rejects.toThrow(
      ForbiddenError
    );
  });

  it("keeps staff out of unassigned threads", async () => {
    assignedTo(null);
    await expect(service.getChat(STAFF, PATIENT_ID)).rejects.toThrow(ForbiddenError);
  });

  it("lets an admin read any thread but not reply unless assigned to themselves", async () => {
    assignedTo(STAFF);
    const chat = await service.getChat(ADMIN, PATIENT_ID);
    expect(chat).toMatchObject({ canSend: false, canAssign: true });
    expect(chat.readOnlyReason).toContain("Assign it to yourself");
    const create = vi.spyOn(frontDeskRepository, "create");
    await expect(service.sendMessage(ADMIN, PATIENT_ID, { body: "Hi" })).rejects.toThrow(
      ForbiddenError
    );
    expect(create).not.toHaveBeenCalled();
  });

  it("lets an admin reply once they've taken over the thread", async () => {
    assignedTo(ADMIN);
    const create = vi.spyOn(frontDeskRepository, "create").mockResolvedValue(sentMessage);
    expect((await service.getChat(ADMIN, PATIENT_ID)).canSend).toBe(true);
    await service.sendMessage(ADMIN, PATIENT_ID, { body: "I'll handle this" });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ senderId: ADMIN.id, isFromPatient: false })
    );
  });

  it("explains an unassigned thread to the admin", async () => {
    assignedTo(null);
    expect((await service.getChat(ADMIN, PATIENT_ID)).readOnlyReason).toContain("Not assigned yet");
  });

  it("keeps clinicians and other patients out", async () => {
    assignedTo(null);
    await expect(service.getChat(CLINICIAN, PATIENT_ID)).rejects.toThrow(ForbiddenError);
    await expect(
      service.getChat({ id: "someone-else", role: "PATIENT" }, PATIENT_ID)
    ).rejects.toThrow(ForbiddenError);
  });

  it("returns NotFound for unknown patients", async () => {
    vi.spyOn(frontDeskRepository, "findPatient").mockResolvedValue(null);
    await expect(service.getChat(ADMIN, PATIENT_ID)).rejects.toThrow(NotFoundError);
  });

  it("records which side wrote the message from the session, not the client", async () => {
    assignedTo(STAFF);
    const createSpy = vi.spyOn(frontDeskRepository, "create").mockResolvedValue(sentMessage);
    await service.sendMessage(STAFF, PATIENT_ID, { body: "Your medicine is ready" });
    await service.sendMessage(PATIENT_PROFILE, PATIENT_ID, { body: "Thank you" });
    expect(createSpy.mock.calls.map(([data]) => [data.senderId, data.isFromPatient])).toEqual([
      [STAFF.id, false],
      [PATIENT_PROFILE.id, true],
    ]);
  });

  it("does not send to patients without an app account", async () => {
    vi.spyOn(frontDeskRepository, "findPatient").mockResolvedValue({ ...patient, profileId: null });
    vi.spyOn(frontDeskRepository, "findAssignee").mockResolvedValue(member(STAFF));
    const createSpy = vi.spyOn(frontDeskRepository, "create");
    expect((await service.getChat(STAFF, PATIENT_ID)).canSend).toBe(false);
    await expect(service.sendMessage(STAFF, PATIENT_ID, { body: "Hello" })).rejects.toThrow(
      ForbiddenError
    );
    expect(createSpy).not.toHaveBeenCalled();
  });

  it("only the assignee's reading clears the patient's unread messages (not an admin reviewing)", async () => {
    assignedTo(STAFF);
    const markSpy = vi.spyOn(frontDeskRepository, "markRead").mockResolvedValue(1);
    expect(await service.markAsRead(ADMIN, PATIENT_ID)).toEqual({ updated: 0 });
    await service.markAsRead(STAFF, PATIENT_ID);
    await service.markAsRead(PATIENT_PROFILE, PATIENT_ID);
    expect(markSpy.mock.calls).toEqual([
      [PATIENT_ID, false],
      [PATIENT_ID, true],
    ]);
  });
});

describe("Assigning front-desk threads", () => {
  afterEach(() => vi.restoreAllMocks());

  it("lets an admin assign a thread to a staff member, and logs it", async () => {
    vi.spyOn(frontDeskRepository, "findPatient").mockResolvedValue(patient);
    vi.spyOn(frontDeskRepository, "findActiveDeskMember").mockResolvedValue(member(STAFF));
    const assign = vi.spyOn(frontDeskRepository, "assign").mockResolvedValue(member(STAFF));
    const log = vi.spyOn(auditLog, "log");

    await service.assign(ADMIN, PATIENT_ID, STAFF.id);
    expect(assign).toHaveBeenCalledWith(PATIENT_ID, STAFF.id, ADMIN.id);
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ action: "ASSIGN", entityId: PATIENT_ID })
    );
  });

  it("lets an admin take over by assigning themselves", async () => {
    vi.spyOn(frontDeskRepository, "findPatient").mockResolvedValue(patient);
    vi.spyOn(frontDeskRepository, "findActiveDeskMember").mockResolvedValue(member(ADMIN, "Admin"));
    const assign = vi
      .spyOn(frontDeskRepository, "assign")
      .mockResolvedValue(member(ADMIN, "Admin"));
    await service.assign(ADMIN, PATIENT_ID, ADMIN.id);
    expect(assign).toHaveBeenCalledWith(PATIENT_ID, ADMIN.id, ADMIN.id);
  });

  it("only admins can assign", async () => {
    await expect(service.assign(STAFF, PATIENT_ID, STAFF.id)).rejects.toThrow(ForbiddenError);
    await expect(service.listAssignableMembers(STAFF)).rejects.toThrow(ForbiddenError);
  });

  it("refuses to assign to someone who isn't an active staff member or admin", async () => {
    vi.spyOn(frontDeskRepository, "findPatient").mockResolvedValue(patient);
    vi.spyOn(frontDeskRepository, "findActiveDeskMember").mockResolvedValue(null);
    await expect(service.assign(ADMIN, PATIENT_ID, CLINICIAN.id)).rejects.toThrow(ValidationError);
  });
});

describe("Front-desk inbox", () => {
  afterEach(() => vi.restoreAllMocks());

  const record = (isFromPatient: boolean, assignee = member(STAFF)) => ({
    patient,
    assignee,
    lastMessage: { body: "Hi", createdAt: new Date(), isFromPatient },
    unreadCount: 2,
  });

  it("shows an admin every active thread with who handles it", async () => {
    vi.spyOn(frontDeskRepository, "listActivePatientIds").mockResolvedValue([PATIENT_ID]);
    const summarize = vi
      .spyOn(frontDeskRepository, "summarizeThreads")
      .mockResolvedValue([record(true)]);
    const threads = await service.listThreads(ADMIN);
    expect(summarize).toHaveBeenCalledWith([PATIENT_ID], true);
    expect(threads[0]).toMatchObject({
      patientId: PATIENT_ID,
      unreadCount: 2,
      assignee: { id: STAFF.id },
    });
  });

  it("shows a staff member only the threads assigned to them", async () => {
    const assigned = vi
      .spyOn(frontDeskRepository, "listAssignedPatientIds")
      .mockResolvedValue([PATIENT_ID]);
    const active = vi.spyOn(frontDeskRepository, "listActivePatientIds");
    vi.spyOn(frontDeskRepository, "summarizeThreads").mockResolvedValue([record(true)]);
    await service.listThreads(STAFF);
    expect(assigned).toHaveBeenCalledWith(STAFF.id);
    expect(active).not.toHaveBeenCalled();
  });

  it("gives a patient only their own thread, without revealing who handles it", async () => {
    vi.spyOn(frontDeskRepository, "findPatientByProfileId").mockResolvedValue(patient);
    const summarize = vi
      .spyOn(frontDeskRepository, "summarizeThreads")
      .mockResolvedValue([record(true)]);
    const threads = await service.listThreads(PATIENT_PROFILE);
    expect(summarize).toHaveBeenCalledWith([PATIENT_ID], false);
    expect(threads[0].lastMessage?.isMine).toBe(true);
    expect(threads[0]).not.toHaveProperty("assignee");
  });

  it("has no inbox for clinicians", async () => {
    await expect(service.listThreads(CLINICIAN)).rejects.toThrow(ForbiddenError);
  });
});
