import type { HubPackage } from "@/shared/services/packageApi";

/**
 * Resident Inbox / Home counts: anything still open before delivery
 * (Shelved at hub or Dispatched / out for delivery).
 */
export function isResidentInboxPackage(pkg: Pick<HubPackage, "status">): boolean {
  const status = pkg.status ?? "Shelved";
  return status === "Shelved" || status === "Dispatched";
}

/** Alias used for notification badge — same open-before-delivery set. */
export const isResidentAwaitingPackage = isResidentInboxPackage;

export interface OverdueInfo {
  isOverdue: boolean;
  heldHours: number;
  overdueDays: number;
}

/**
 * Evaluates whether a package is overdue (pending >= 24h).
 * Uses API flags (isOverdue) if present, or calculates dynamically from receivedAt.
 */
export function getPackageOverdueInfo(pkg: Partial<HubPackage>): OverdueInfo {
  const status = pkg.status ?? "Shelved";
  const isWaiting = status === "Shelved" || status === "Received";

  if (!isWaiting) {
    return { isOverdue: false, heldHours: 0, overdueDays: 0 };
  }

  if (pkg.isOverdue === true) {
    const hours = pkg.heldHours || 24;
    const days = pkg.overdueDays || Math.floor(hours / 24);
    return { isOverdue: true, heldHours: hours, overdueDays: days };
  }

  if (!pkg.receivedAt) {
    return { isOverdue: false, heldHours: 0, overdueDays: 0 };
  }

  const receivedMs = Date.parse(pkg.receivedAt);
  if (Number.isNaN(receivedMs)) {
    return { isOverdue: false, heldHours: 0, overdueDays: 0 };
  }

  const diffMs = Date.now() - receivedMs;
  const heldHours = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60)));
  const isOverdue = heldHours >= 24;
  const overdueDays = isOverdue ? Math.max(1, Math.floor(heldHours / 24)) : 0;

  return { isOverdue, heldHours, overdueDays };
}
