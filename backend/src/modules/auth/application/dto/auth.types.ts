import { Role } from "@prisma/client";

export interface UserProfile {
  id: string;
  authId: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  /** User list only: invited, but has not created a password yet. */
  invitePending?: boolean;
  /** User list only: when the current invitation link expires (null: none valid was issued). */
  inviteLinkExpiresAt?: string | null;
  /** Present when the profile was fetched with the patient relation included. */
  patient?: {
    id: string;
    patientNo: string;
  } | null;
}

export interface CreateUserData {
  email: string;
  password?: string;
  fullName: string;
  role: Role;
}

export interface UpdateUserData {
  role?: Role;
  isActive?: boolean;
}
