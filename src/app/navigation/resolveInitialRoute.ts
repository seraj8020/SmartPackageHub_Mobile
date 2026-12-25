import type { RootStackParamList } from "@/app/navigation/types";
import {
  clearResidentSession,
  clearStaffSession,
  getResidentSession,
  getStaffSession,
} from "@/features/authentication/services/sessionStorage";
import { API } from "@/shared/services/apiClient";
import { tokenStorage } from "@/shared/services/tokenStorage";

/**
 * Cold-start route from persisted session; Launch when signed out or when the
 * server session is already gone (Redis miss / soft erase) even if local TTL still looks valid.
 */
export async function resolveInitialRoute(): Promise<
  keyof RootStackParamList
> {
  const token = await tokenStorage.getToken();
  if (!token) return "Launch";

  const staff = await getStaffSession();
  if (staff) {
    const alive = await probeStaffSession(token);
    if (!alive) {
      await Promise.all([clearStaffSession(), tokenStorage.removeToken()]);
      return "Launch";
    }
    return "StaffApp";
  }

  const resident = await getResidentSession();
  if (resident) {
    const alive = await probeResidentSession(token);
    if (!alive) {
      await Promise.all([clearResidentSession(), tokenStorage.removeToken()]);
      return "Launch";
    }
    return "ResidentApp";
  }

  await tokenStorage.removeToken();
  return "Launch";
}

/** Lightweight authenticated GET — 401 means Redis/server session is gone. */
async function probeStaffSession(token: string): Promise<boolean> {
  try {
    // Raw fetch: avoid navigation side-effects before the container is mounted.
    const response = await fetch(`${API}/auth/staff/session`, {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
    });
    if (response.status === 401) return false;
    return true;
  } catch {
    // Network blip — keep local session; screens will retry.
    return true;
  }
}

/** 401 when Redis session missing or soft-erased (revoked). */
async function probeResidentSession(token: string): Promise<boolean> {
  try {
    const response = await fetch(`${API}/auth/resident/session`, {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
    });
    if (response.status === 401) return false;
    return true;
  } catch {
    return true;
  }
}
