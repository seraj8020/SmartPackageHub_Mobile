import * as SecureStore from "expo-secure-store";

export type ResidentNotificationPrefs = {
  pushEnabled: boolean;
  smsEnabled: boolean;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
};

const DEFAULT_PREFS: ResidentNotificationPrefs = {
  pushEnabled: true,
  smsEnabled: true,
  quietHoursEnabled: false,
  quietStart: "22:00",
  quietEnd: "07:00",
};

function storageKey(residentId: string) {
  return `sph.resident.notificationPrefs.${residentId}`;
}

export async function loadResidentNotificationPrefs(
  residentId: string,
): Promise<ResidentNotificationPrefs> {
  try {
    const raw = await SecureStore.getItemAsync(storageKey(residentId));
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<ResidentNotificationPrefs>;
    return {
      pushEnabled: parsed.pushEnabled ?? DEFAULT_PREFS.pushEnabled,
      smsEnabled: parsed.smsEnabled ?? DEFAULT_PREFS.smsEnabled,
      quietHoursEnabled: parsed.quietHoursEnabled ?? DEFAULT_PREFS.quietHoursEnabled,
      quietStart: normalizeTime(parsed.quietStart) ?? DEFAULT_PREFS.quietStart,
      quietEnd: normalizeTime(parsed.quietEnd) ?? DEFAULT_PREFS.quietEnd,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export async function saveResidentNotificationPrefs(
  residentId: string,
  prefs: ResidentNotificationPrefs,
): Promise<void> {
  await SecureStore.setItemAsync(storageKey(residentId), JSON.stringify(prefs));
}

function normalizeTime(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return /^\d{2}:\d{2}$/.test(trimmed) ? trimmed : undefined;
}
