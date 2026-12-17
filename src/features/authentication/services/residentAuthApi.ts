import { API, apiFetch, authHeaders } from "@/shared/services/apiClient";
import type {
  RegisteredResident,
  RegisterResidentRequest,
  ResidentLoginSession,
} from "@/features/authentication/models/auth.types";

export interface ResidentProfile {
  id: string;
  societyId: string;
  societyName?: string;
  fullName?: string;
  phoneNumber?: string;
  towerWing?: string;
  flatNumber?: string;
}

const PROFILE_CACHE_TTL_MS = 45_000;
const profileCache = new Map<string, { at: number; value: ResidentProfile }>();
const profileInFlight = new Map<string, Promise<ResidentProfile>>();

export function clearResidentProfileCache(residentId?: string): void {
  if (residentId) {
    profileCache.delete(residentId);
    profileInFlight.delete(residentId);
    return;
  }
  profileCache.clear();
  profileInFlight.clear();
}

/** Loads tower/wing + flat for the logged-in resident (used by Profile / support). */
export async function getResidentProfile(residentId: string): Promise<ResidentProfile> {
  const now = Date.now();
  const cached = profileCache.get(residentId);
  if (cached && now - cached.at < PROFILE_CACHE_TTL_MS) return cached.value;
  const pending = profileInFlight.get(residentId);
  if (pending) return pending;

  const request = (async () => {
    const response = await apiFetch(`${API}/residents/${encodeURIComponent(residentId)}/profile`, {
      headers: await authHeaders(),
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as {
        message?: string;
        Message?: string;
      };
      throw new Error(body.message ?? body.Message ?? "Unable to load resident profile.");
    }
    const body = (await response.json()) as Record<string, unknown>;
    const text = (...keys: string[]) => {
      for (const key of keys) {
        const value = body[key];
        if (typeof value === "string" && value.trim()) return value.trim();
      }
      return undefined;
    };
    const societyIdRaw = body.societyId ?? body.SocietyId;
    const societyId =
      typeof societyIdRaw === "string"
        ? societyIdRaw.trim()
        : societyIdRaw != null
          ? String(societyIdRaw).trim()
          : "";

    const value: ResidentProfile = {
      id: text("id", "Id") ?? residentId,
      societyId,
      societyName: text("societyName", "SocietyName"),
      fullName: text("fullName", "FullName"),
      phoneNumber: text("phoneNumber", "PhoneNumber"),
      towerWing: text("towerWing", "TowerWing"),
      flatNumber: text("flatNumber", "FlatNumber"),
    };
    profileCache.set(residentId, { at: Date.now(), value });
    return value;
  })();

  profileInFlight.set(residentId, request);
  try {
    return await request;
  } finally {
    profileInFlight.delete(residentId);
  }
}

/**
 * Self-registration via existing POST /residents/addresident.
 * Passes empty userId so the API creates the linked Resident-role user.
 */
export async function registerResident(
  request: RegisterResidentRequest,
): Promise<RegisteredResident> {
  const response = await fetch(`${API}/residents/addresident`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      societyId: request.societyId,
      // Empty GUID = self-registration; API creates the linked Resident user.
      userId: "00000000-0000-0000-0000-000000000000",
      fullname: request.fullName,
      phoneNo: request.phoneNumber,
      towerWing: request.towerWing,
      flatnumber: request.flatNumber,
      flatNumber: request.flatNumber,
      isMember: true,
      picUrl: null,
      isActive: true,
      consent: {
        coreService: request.coreServiceConsent,
        marketing: request.marketingConsent,
        analytics: request.analyticsConsent,
        noticeVersion: request.noticeVersion,
        policyVersion: request.policyVersion,
        channel: request.channel,
      },
    }),
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      message?: string;
      Message?: string;
      title?: string;
      detail?: string;
      Detail?: string;
    };
    if (response.status === 409) {
      throw new Error("An account with this mobile number already exists.");
    }
    throw new Error(
      body.message ??
        body.Message ??
        body.detail ??
        body.Detail ??
        body.title ??
        "We could not create your account. Please try again.",
    );
  }

  const body = (await response.json()) as { id?: string; Id?: string };
  return {
    id: String(body.id ?? body.Id ?? ""),
    userId: "",
    societyId: request.societyId,
    fullName: request.fullName,
    towerWing: request.towerWing,
    flatNumber: request.flatNumber,
    phoneNumber: request.phoneNumber,
    isActive: true,
  };
}

export async function requestResidentLoginOtp(
  phoneNumber: string,
): Promise<string | undefined> {
  const response = await fetch(`${API}/auth/resident/otp/request`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phoneNumber }),
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      message?: string;
      Message?: string;
    };
    if (response.status === 404) {
      throw new Error("This mobile number is not registered. Please register first.");
    }
    if (response.status === 429) {
      throw new Error("Too many code requests. Wait a few minutes and try again.");
    }
    throw new Error(
      body.message ?? body.Message ?? "We could not send an SMS code. Please try again.",
    );
  }

  const body = (await response.json()) as { otp?: string; Otp?: string };
  return body.otp ?? body.Otp;
}

export async function verifyResidentLoginOtp(
  phoneNumber: string,
  otp: string,
): Promise<ResidentLoginSession> {
  // Do not send a leftover staff/admin Bearer — OTP verify is public.
  const response = await fetch(`${API}/auth/resident/otp/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phoneNumber, otp }),
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      message?: string;
      Message?: string;
    };
    if (response.status === 410) {
      throw new Error("This code has expired. Request a new SMS code.");
    }
    throw new Error(
      body.message ?? body.Message ?? "That code is not correct. Please try again.",
    );
  }

  const body = (await response.json()) as Record<string, unknown>;
  const text = (...keys: string[]) => {
    for (const key of keys) {
      const value = body[key];
      if (typeof value === "string" && value.trim()) return value.trim();
      if (typeof value === "number" || typeof value === "boolean") return String(value);
    }
    return "";
  };
  const nested = (body.resident ?? body.Resident) as Record<string, unknown> | undefined;
  const nestedText = (...keys: string[]) => {
    if (!nested) return "";
    for (const key of keys) {
      const value = nested[key];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
    return "";
  };

  const token = text("token", "Token", "accessToken");
  const residentId = text("residentId", "ResidentId") || nestedText("id", "Id");
  const societyId =
    text("societyId", "SocietyId") || nestedText("societyId", "SocietyId");
  if (!token || !residentId || !societyId) {
    throw new Error("The sign-in response is incomplete. Please try again.");
  }

  const consentRaw = body.consentRequired ?? body.ConsentRequired;
  const consentRequired = consentRaw === true || consentRaw === "true";

  return {
    token,
    residentId,
    societyId,
    fullName: text("fullName", "FullName") || undefined,
    phoneNumber: text("phoneNumber", "PhoneNumber") || phoneNumber,
    towerWing: text("towerWing", "TowerWing") || undefined,
    flatNumber: text("flatNumber", "FlatNumber") || undefined,
    consentRequired,
  };
}

/** Best effort: ends the server session; local sign-out proceeds even if this fails. */
export async function logoutResident(): Promise<void> {
  try {
    await fetch(`${API}/auth/resident/logout`, {
      method: "POST",
      headers: await authHeaders(),
    });
  } catch (error) {
    console.warn("[residentAuth] server logout failed", error);
  }
}
