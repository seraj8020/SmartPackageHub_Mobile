import * as SecureStore from "expo-secure-store";

const STORAGE_PREFIX = "SPH_staff_return_reads";

function storageKey(staffUserId: string, societyId: string): string {
  return `${STORAGE_PREFIX}:${staffUserId}:${societyId}`;
}

async function readIds(staffUserId: string, societyId: string): Promise<Set<string>> {
  if (!staffUserId || !societyId) return new Set();
  try {
    const raw = await SecureStore.getItemAsync(storageKey(staffUserId, societyId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

/** True when at least one currently open return has not been opened by this staff member. */
export async function hasUnreadStaffReturns(
  staffUserId: string,
  societyId: string,
  openReturnIds: string[],
): Promise<boolean> {
  if (openReturnIds.length === 0) return false;
  const seenIds = await readIds(staffUserId, societyId);
  return openReturnIds.some((id) => !seenIds.has(id));
}

/** Records that the staff member opened this return request's detail view. */
export async function markStaffReturnRead(
  staffUserId: string,
  societyId: string,
  returnId: string,
): Promise<void> {
  if (!staffUserId || !societyId || !returnId) return;
  const seenIds = await readIds(staffUserId, societyId);
  if (seenIds.has(returnId)) return;
  seenIds.add(returnId);
  try {
    await SecureStore.setItemAsync(storageKey(staffUserId, societyId), JSON.stringify([...seenIds]));
  } catch {
    // The notification is a convenience; a storage failure must not block staff work.
  }
}
