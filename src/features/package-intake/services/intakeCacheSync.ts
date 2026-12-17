import { updateCachedStaffPackage } from "@/features/package-inbox/services/staffPackageCache";
import type { ConfirmIntakePayload, ConfirmIntakeResult } from "@/features/package-intake/services/intakeApi";
import type { HubPackage } from "@/shared/services/packageApi";

/** Map a successful confirm into the staff package list cache (Receive / home tiles). */
export function syncStaffCacheAfterIntake(
  payload: ConfirmIntakePayload,
  result: ConfirmIntakeResult,
): void {
  const societyId = (payload.societyId ?? "").trim();
  const packageId = (result.packageId ?? "").trim();
  if (!societyId || !packageId || result.queuedOffline) return;

  const tower =
    result.resident?.tower?.trim() ||
    payload.tower?.trim() ||
    undefined;
  const flat =
    result.resident?.flatNumber?.trim() ||
    payload.flatNumber?.trim() ||
    "";
  const tracking = (result.awb || payload.awb || "—").trim() || "—";
  const status = (result.status || "Received").trim() || "Received";
  const shelfCode = result.shelfCode?.trim() || payload.shelfCode?.trim() || undefined;

  const row: HubPackage = {
    id: packageId,
    residentId: result.resident?.id || payload.residentId || undefined,
    staffUserId: payload.staffUserId || undefined,
    recipientName:
      result.resident?.name?.trim() ||
      payload.recipientName?.trim() ||
      undefined,
    courier: (result.courier || payload.courier || "Courier").trim() || "Courier",
    tracking,
    trackingNumber: tracking,
    courierAwb: tracking !== "—" ? tracking : undefined,
    tower,
    towerWing: tower,
    flat,
    flatNumber: flat || undefined,
    weight: payload.weight != null ? `${payload.weight} kg` : "",
    lengthCm: payload.length,
    widthCm: payload.width,
    heightCm: payload.height,
    receivedAt: new Date().toISOString(),
    category: payload.category?.trim() || "Miscellaneous",
    shelfCode,
    isColdStorage: Boolean(payload.isColdStorage),
    status,
    isCod: result.isCod ?? payload.isCod,
    codAmount: result.codAmount ?? payload.codAmount,
    codApprovalStatus: result.codApprovalStatus,
    pkgNumber: result.pkgNumber || undefined,
    hasArrivalPhoto: Boolean(result.photoStored || payload.clientPhotoId),
  };

  updateCachedStaffPackage(societyId, row);
}
