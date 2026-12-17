export interface ResidentLoginSession {
  token: string;
  residentId: string;
  societyId: string;
  fullName?: string;
  phoneNumber?: string;
  towerWing?: string;
  flatNumber?: string;
  consentRequired?: boolean;
}

export interface ResidentSessionState {
  residentId: string;
  societyId: string;
  fullName?: string;
  phoneNumber?: string;
  towerWing?: string;
  flatNumber?: string;
  expiresAt: number;
}

export interface StaffLoginSession {
  token: string;
  userId: string;
  username: string;
  role: string;
  societyIds: string[];
  primarySocietyId: string | null;
}

export interface RegisterResidentRequest {
  fullName: string;
  societyId: string;
  towerWing: string;
  flatNumber: string;
  phoneNumber: string;
  coreServiceConsent: true;
  marketingConsent: boolean;
  analyticsConsent: boolean;
  noticeVersion: string;
  policyVersion: string;
  channel: "Mobile" | "Web";
}

export interface RegisteredResident {
  id: string;
  userId: string;
  societyId: string;
  fullName: string;
  towerWing: string;
  flatNumber: string;
  phoneNumber: string;
  isActive: boolean;
}

export interface StaffSessionState {
  userId: string;
  username: string;
  role: string;
  societyIds: string[];
  primarySocietyId: string | null;
  expiresAt: number;
}

export const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

/** Resident sign-in slides: expires only after 90 days without opening the app (matches the API). */
export const RESIDENT_SESSION_IDLE_MS = 90 * 24 * 60 * 60 * 1000;
