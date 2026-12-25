import type { HubPackage } from "@/shared/services/packageApi";

function statusOf(pkg: HubPackage): string {
  return (pkg.status ?? "").trim().toLowerCase();
}

/** Intake shelved or return shelved — both occupy a hub bay. */
export function isStaffOnShelf(pkg: HubPackage): boolean {
  const status = statusOf(pkg);
  return status === "shelved" || status === "returnshelved";
}

/** Packages listed on Runner / Out for delivery (shelved with a tower). */
export function isRunnerRouteEligible(pkg: HubPackage): boolean {
  return (
    statusOf(pkg) === "shelved" &&
    Boolean((pkg.tower || pkg.towerWing)?.trim())
  );
}

/** Packages on Handover / currently out with the runner. */
export function isStaffOutForDelivery(pkg: HubPackage): boolean {
  return statusOf(pkg) === "dispatched" && !pkg.deliveredAt;
}
