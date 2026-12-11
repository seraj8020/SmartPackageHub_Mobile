import * as SecureStore from "expo-secure-store";
import { API, apiFetch, authHeaders } from "@/shared/services/apiClient";

type DismissalDto = { packageId: string; dismissedAtUtc: string };

function legacyStorageKey(residentId: string): string {
  return `sph.resident.overdueCollectionDismissedAt.${residentId}`;
}

function migrationStorageKey(residentId: string): string {
  return `sph.resident.overdueCollectionDismissalsMigrated.${residentId}`;
}

function toDismissalMap(rows: unknown): Record<string, number> {
  if (!Array.isArray(rows)) {
    throw new Error("The server returned an invalid overdue reminder schedule.");
  }

  const result: Record<string, number> = {};
  for (const row of rows as DismissalDto[]) {
    if (typeof row?.packageId !== "string" || typeof row.dismissedAtUtc !== "string") continue;
    const timestamp = Date.parse(row.dismissedAtUtc);
    if (Number.isFinite(timestamp) && timestamp >= 0) result[row.packageId] = timestamp;
  }
  return result;
}

async function requestDismissals(
  residentId: string,
  method: "GET" | "POST",
  packageIds?: string[],
): Promise<Record<string, number>> {
  const response = await apiFetch(
    `${API}/residents/${encodeURIComponent(residentId)}/overdue-reminder-dismissals`,
    {
      method,
      headers: await authHeaders(),
      ...(method === "POST" ? { body: JSON.stringify({ packageIds: packageIds ?? [] }) } : {}),
    },
  );
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      message?: string;
      Message?: string;
    };
    throw new Error(
      body.message ?? body.Message ?? `Unable to sync overdue reminders (${response.status}).`,
    );
  }
  return toDismissalMap(await response.json());
}

async function saveDismissalsInBatches(
  residentId: string,
  packageIds: string[],
): Promise<Record<string, number>> {
  const saved: Record<string, number> = {};
  for (let offset = 0; offset < packageIds.length; offset += 500) {
    Object.assign(
      saved,
      await requestDismissals(residentId, "POST", packageIds.slice(offset, offset + 500)),
    );
  }
  return saved;
}

function readLegacyDismissedPackageIds(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return Object.entries(parsed)
      .filter(([, value]) => typeof value === "number" && Number.isFinite(value) && value >= 0)
      .map(([packageId]) => packageId);
  } catch {
    return [];
  }
}

export async function loadOverdueCollectionDismissedAt(
  residentId: string,
): Promise<Record<string, number>> {
  let dismissedAtByPackage = await requestDismissals(residentId, "GET");

  const migrated = await SecureStore.getItemAsync(migrationStorageKey(residentId));
  if (migrated === "1") return dismissedAtByPackage;

  const legacyRaw = await SecureStore.getItemAsync(legacyStorageKey(residentId));
  if (legacyRaw !== null) {
    const legacyPackageIds = readLegacyDismissedPackageIds(legacyRaw).filter(
      (packageId) => dismissedAtByPackage[packageId] === undefined,
    );
    if (legacyPackageIds.length > 0) {
      const migratedDismissals = await saveDismissalsInBatches(residentId, legacyPackageIds);
      dismissedAtByPackage = { ...dismissedAtByPackage, ...migratedDismissals };
    }

    await SecureStore.setItemAsync(migrationStorageKey(residentId), "1");
    await SecureStore.deleteItemAsync(legacyStorageKey(residentId));
  }

  return dismissedAtByPackage;
}

export function saveOverdueCollectionDismissedAt(
  residentId: string,
  packageIds: string[],
): Promise<Record<string, number>> {
  return saveDismissalsInBatches(residentId, packageIds);
}
