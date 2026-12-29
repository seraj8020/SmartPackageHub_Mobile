import type { RootStackParamList } from "@/app/navigation/types";
import { showsResidentFlow, showsStaffFlow } from "@/config/appVariant";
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

  if (showsStaffFlow()) {
    const staff = await getStaffSession();
    if (staff) {
      const alive = await probeStaffSession(token);
      if (!alive) {
        await Promise.all([clearStaffSession(), tokenStorage.removeToken()]);
        return "Launch";
      }
      return "StaffApp";
    }
  }

  if (showsResidentFlow()) {
    const resident = await getResidentSession();
    if (resident) {
      const alive = await probeResidentSession(token);
      if (!alive) {
        await Promise.all([clearResidentSession(), tokenStorage.removeToken()]);
        return "Launch";
      }
      return "ResidentApp";
    }
  }

  await tokenStorage.removeToken();
  return "Launch";
}

const SESSION_PROBE_TIMEOUT_MS = 4000;

async function fetchWithTimeout(
  url: string,
  token: string,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SESSION_PROBE_TIMEOUT_MS);
  try {
    return await fetch(url, {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

/** Lightweight authenticated GET — 401 means Redis/server session is gone. */
async function probeStaffSession(token: string): Promise<boolean> {
  try {
    // Raw fetch: avoid navigation side-effects before the container is mounted.
    const response = await fetchWithTimeout(`${API}/auth/staff/session`, token);
    if (response.status === 401) return false;
    return true;
  } catch {
    // Network blip or timeout — keep local session; screens will retry.
    return true;
  }
}

/** 401 when Redis session missing or soft-erased (revoked). */
async function probeResidentSession(token: string): Promise<boolean> {
  try {
    const response = await fetchWithTimeout(
      `${API}/auth/resident/session`,
      token,
    );
    if (response.status === 401) return false;
    return true;
  } catch {
    return true;
  }
}
