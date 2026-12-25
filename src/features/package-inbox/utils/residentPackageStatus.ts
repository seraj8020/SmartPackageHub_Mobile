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

const DEFAULT_OVERDUE_AFTER_HOURS = 24;

/**
 * A shelved package is overdue after the configured threshold (default 24h)
 * from ready-for-pickup / shelf time. Delivered, dispatched, and cancelled
 * packages clear the flag.
 */
export function getPackageOverdueInfo(pkg: Partial<HubPackage>): OverdueInfo {
  const status = pkg.status ?? "Shelved";
  if (status !== "Shelved") {
    return { isOverdue: false, heldHours: 0, overdueDays: 0 };
  }

  if (typeof pkg.isOverdue === "boolean") {
    const hours = pkg.heldHours ?? 0;
    const days = pkg.isOverdue ? pkg.overdueDays || Math.max(1, Math.floor(hours / 24)) : 0;
    return { isOverdue: pkg.isOverdue, heldHours: hours, overdueDays: days };
  }

  const waitingSince = pkg.shelfAssignedAtUtc || pkg.receivedAt;
  if (!waitingSince) {
    return { isOverdue: false, heldHours: 0, overdueDays: 0 };
  }

  const waitingMs = Date.parse(waitingSince);
  if (Number.isNaN(waitingMs)) {
    return { isOverdue: false, heldHours: 0, overdueDays: 0 };
  }

  const heldHours = Math.max(0, Math.floor((Date.now() - waitingMs) / (1000 * 60 * 60)));
  const isOverdue = heldHours >= DEFAULT_OVERDUE_AFTER_HOURS;
  const overdueDays = isOverdue ? Math.max(1, Math.floor(heldHours / 24)) : 0;
  return { isOverdue, heldHours, overdueDays };
}
