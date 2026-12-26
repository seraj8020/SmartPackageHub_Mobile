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

function computeHeldHours(pkg: Partial<HubPackage>): number | null {
  const waitingSince = pkg.shelfAssignedAtUtc || pkg.receivedAt;
  if (!waitingSince) {
    return null;
  }

  const waitingMs = Date.parse(waitingSince);
  if (Number.isNaN(waitingMs)) {
    return null;
  }

  return Math.max(0, Math.floor((Date.now() - waitingMs) / (1000 * 60 * 60)));
}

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
    if (!pkg.isOverdue) {
      return { isOverdue: false, heldHours: pkg.heldHours ?? 0, overdueDays: 0 };
    }
    const hours =
      typeof pkg.heldHours === "number" && pkg.heldHours > 0
        ? pkg.heldHours
        : (computeHeldHours(pkg) ?? 0);
    const days = pkg.overdueDays || Math.max(1, Math.floor(hours / 24));
    return { isOverdue: true, heldHours: hours, overdueDays: days };
  }

  const heldHours = computeHeldHours(pkg);
  if (heldHours === null) {
    return { isOverdue: false, heldHours: 0, overdueDays: 0 };
  }

  const isOverdue = heldHours >= DEFAULT_OVERDUE_AFTER_HOURS;
  const overdueDays = isOverdue ? Math.max(1, Math.floor(heldHours / 24)) : 0;
  return { isOverdue, heldHours, overdueDays };
}

/** Compact overdue badge duration, e.g. "14h" or "2d". */
export function formatOverdueBadgeDuration(info: OverdueInfo): string {
  if (info.heldHours > 0 && info.heldHours < 24) {
    return `${info.heldHours}h`;
  }
  if (info.heldHours >= 24) {
    return `${Math.floor(info.heldHours / 24)}d`;
  }
  if (info.overdueDays > 0) {
    return `${info.overdueDays}d`;
  }
  return `${info.heldHours}h`;
}

/** Human-readable waiting duration for package detail guidance (hours/days). */
export function formatOverdueWaitingDuration(info: OverdueInfo): string {
  if (info.heldHours > 0 && info.heldHours < 24) {
    return `${info.heldHours} ${info.heldHours === 1 ? "hour" : "hours"}`;
  }
  if (info.heldHours >= 24) {
    const days = Math.floor(info.heldHours / 24);
    const remainingHours = info.heldHours % 24;
    const dayLabel = `${days} ${days === 1 ? "day" : "days"}`;
    if (remainingHours === 0) {
      return dayLabel;
    }
    return `${dayLabel} ${remainingHours} ${remainingHours === 1 ? "hour" : "hours"}`;
  }
  if (info.overdueDays > 0) {
    return `${info.overdueDays} ${info.overdueDays === 1 ? "day" : "days"}`;
  }
  return `${info.heldHours} ${info.heldHours === 1 ? "hour" : "hours"}`;
}
