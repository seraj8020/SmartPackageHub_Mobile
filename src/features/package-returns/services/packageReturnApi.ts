import type {
  PackageReturnReason,
  RequestPackageReturnResponse,
  ReturnPhotoUpload,
  ReturnPickupWindow,
  StaffPackageReturn,
} from "@/features/package-returns/models/packageReturn.types";
import { API, apiFetch, authHeaders } from "@/shared/services/apiClient";
import * as FileSystem from "expo-file-system/legacy";

function textOf(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" || typeof value === "boolean") return String(value);
  }
  return "";
}

function isTrue(row: Record<string, unknown>, ...keys: string[]): boolean {
  return keys.some((key) => row[key] === true || row[key] === "true");
}

/** Uploads one resident-selected photo using the return API's JSON/base64 contract. */
export async function uploadReturnPhoto(returnId: string, photo: ReturnPhotoUpload): Promise<void> {
  // The screen prepares the local file before submission, so this never
  // compresses after the return request has reached the backend.
  const base64 = await FileSystem.readAsStringAsync(photo.uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const response = await apiFetch(`${API}/returns/${encodeURIComponent(returnId)}/photos`, {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({
      imageBase64: base64,
      sortOrder: photo.sortOrder,
    }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    throw new Error(textOf(body, "message", "Message") || `Unable to upload photo (${response.status}).`);
  }
}

/** Request a resident return for a delivered package. */
export async function requestPackageReturn(
  packageId: string,
  residentId: string,
  reason: PackageReturnReason = "DamagedInside",
  note?: string,
  pickupWindow?: ReturnPickupWindow,
): Promise<RequestPackageReturnResponse> {
  const response = await apiFetch(`${API}/packages/${encodeURIComponent(packageId)}/returns`, {
    method: "POST",
    headers: await authHeaders(),
    body: JSON.stringify({
      residentId,
      reason,
      ...(note?.trim() ? { note: note.trim() } : {}),
      ...(pickupWindow
        ? {
            pickupWindowStartUtc: pickupWindow.windowStart,
            pickupWindowEndUtc: pickupWindow.windowEnd,
            pickupWindowLabel: pickupWindow.label,
          }
        : {}),
    }),
  });
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(
      textOf(body, "message", "Message") || `Unable to request return (${response.status}).`,
    );
  }
  const notificationError = textOf(
    body,
    "notificationError",
    "NotificationError",
    "notificationFailure",
    "NotificationFailure",
  );
  if (notificationError || isTrue(body, "notificationFailed", "NotificationFailed")) {
    // Notification delivery is deliberately best-effort: the accepted return
    // must remain successful even when a provider is unavailable.
    console.warn(`[returns] Notification delivery failed: ${notificationError || "provider did not queue delivery"}`);
  }

  return {
    id: textOf(body, "id", "Id", "returnId", "ReturnId") || undefined,
    packageId: textOf(body, "packageId", "PackageId") || packageId,
    status: textOf(body, "status", "Status") || "ReturnRequested",
    message: textOf(body, "message", "Message") || "Return request received.",
    pickupWindowStartUtc: textOf(body, "pickupWindowStartUtc", "PickupWindowStartUtc") || undefined,
    pickupWindowEndUtc: textOf(body, "pickupWindowEndUtc", "PickupWindowEndUtc") || undefined,
    pickupWindowLabel: textOf(body, "pickupWindowLabel", "PickupWindowLabel") || undefined,
    notificationError: notificationError || undefined,
  };
}

/** Lists open return requests for a staff member's assigned society. */
export async function getSocietyPackageReturns(societyId: string): Promise<StaffPackageReturn[]> {
  const response = await apiFetch(
    `${API}/societies/${encodeURIComponent(societyId)}/returns?openOnly=true`,
    { headers: await authHeaders() },
  );
  const body = await response.json().catch(() => ({})) as unknown;
  if (!response.ok) {
    const row = (body ?? {}) as Record<string, unknown>;
    throw new Error(textOf(row, "message", "Message") || `Unable to load return requests (${response.status}).`);
  }

  const rows = Array.isArray(body)
    ? body
    : Array.isArray((body as Record<string, unknown> | null)?.data)
      ? (body as { data: unknown[] }).data
      : [];
  return rows.map((item) => {
    const row = (item ?? {}) as Record<string, unknown>;
    return {
      id: textOf(row, "id", "Id"),
      packageId: textOf(row, "packageId", "PackageId"),
      residentId: textOf(row, "residentId", "ResidentId"),
      societyId: textOf(row, "societyId", "SocietyId") || societyId,
      status: textOf(row, "status", "Status"),
      shelfCode: textOf(row, "shelfCode", "ShelfCode") || undefined,
      reason: textOf(row, "reason", "Reason"),
      note: textOf(row, "note", "Note") || undefined,
      requestedAtUtc: textOf(row, "requestedAtUtc", "RequestedAtUtc") || undefined,
      pickupWindowStartUtc: textOf(row, "pickupWindowStartUtc", "PickupWindowStartUtc") || undefined,
      pickupWindowEndUtc: textOf(row, "pickupWindowEndUtc", "PickupWindowEndUtc") || undefined,
      pickupWindowLabel: textOf(row, "pickupWindowLabel", "PickupWindowLabel") || undefined,
      pkgNumber: textOf(row, "pkgNumber", "PkgNumber") || undefined,
      isColdStorage: row.isColdStorage === true || row.IsColdStorage === true,
      courierPartner: textOf(row, "courierPartner", "CourierPartner") || undefined,
      courierAwb: textOf(row, "courierAwb", "CourierAwb") || undefined,
      residentName: textOf(row, "residentName", "ResidentName") || undefined,
      towerWing: textOf(row, "towerWing", "TowerWing") || undefined,
      unit: textOf(row, "unit", "Unit") || undefined,
      hasHubIntakeDamage: row.hasHubIntakeDamage === true || row.HasHubIntakeDamage === true,
      hubIntakeDamageNote: textOf(row, "hubIntakeDamageNote", "HubIntakeDamageNote") || undefined,
      photos: Array.isArray(row.photos ?? row.Photos)
        ? ((row.photos ?? row.Photos) as unknown[]).map((photo) => ({
            id: textOf((photo ?? {}) as Record<string, unknown>, "id", "Id"),
          })).filter((photo) => photo.id.length > 0)
        : [],
    };
  }).filter((item) => item.id && item.packageId);
}

async function postReturnAction(path: string, body?: Record<string, unknown>): Promise<Record<string, unknown>> {
  const response = await apiFetch(`${API}${path}`, {
    method: "POST",
    headers: await authHeaders(),
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(textOf(result, "message", "Message") || `Return update failed (${response.status}).`);
  }
  return result;
}

/** Receive a resident return at the hub. */
export async function markPackageReturnReceived(returnId: string): Promise<void> {
  await postReturnAction(`/returns/${encodeURIComponent(returnId)}/receive`);
}

/** Assign a return to the backend's next available configured shelf. */
export async function assignPackageReturnShelf(returnId: string, shelfCode: string): Promise<{ shelfCode?: string }> {
  const result = await postReturnAction(`/returns/${encodeURIComponent(returnId)}/shelf`, { shelfCode });
  return { shelfCode: textOf(result, "shelfCode", "ShelfCode") || undefined };
}
