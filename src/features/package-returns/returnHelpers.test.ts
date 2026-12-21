import { getReturnRequestEligibility, isDeliveredLifecycleStatus, isReturnRequestedStatus } from "@/features/package-returns/utils/residentReturnEligibility";
import { formatPackageReturnReason, formatPackageReturnStatus } from "@/features/package-returns/utils/returnReasonLabels";
import { isHoldCoveringToday, toApiDate, toDateOnly, validateHoldDates } from "@/features/vacation-hold/utils/vacationHoldDates";
import { buildSupportMessage, buildSupportSubject } from "@/features/resident-support/utils/buildSupportMessage";
import { isResidentInboxPackage } from "@/features/package-inbox/utils/residentPackageStatus";
import { isRunnerRouteEligible, isStaffOnShelf, isStaffOutForDelivery } from "@/features/package-handover/utils/staffPackageCounts";

describe("return eligibility", () => {
  it("allows a delivered package inside the window", () => {
    const result = getReturnRequestEligibility({
      packageStatus: "Delivered",
      deliveredAt: new Date().toISOString(),
    });
    expect(result.canRequest).toBe(true);
  });

  it("blocks undelivered, already requested, and expired windows", () => {
    expect(getReturnRequestEligibility({ packageStatus: "Shelved" }).canRequest).toBe(false);
    expect(isReturnRequestedStatus("Return Requested")).toBe(true);
    expect(isDeliveredLifecycleStatus("completed")).toBe(true);
    expect(
      getReturnRequestEligibility({
        fromDeliveryHistory: true,
        deliveredAt: "2020-01-01T00:00:00.000Z",
      }).message,
    ).toMatch(/closed/);
    expect(getReturnRequestEligibility({ packageStatus: "Delivered" }).message).toMatch(/unavailable/);
    expect(
      getReturnRequestEligibility({
        returnStatus: "ReturnShelved",
        packageStatus: "Delivered",
        deliveredAt: new Date().toISOString(),
      }).alreadyRequested,
    ).toBe(true);
  });
});

describe("return labels and resident status", () => {
  it("formats reasons and statuses", () => {
    expect(formatPackageReturnReason("DamagedInside")).toBe("Damaged inside");
    expect(formatPackageReturnReason("")).toBe("Reason unavailable");
    expect(formatPackageReturnReason("CustomReason")).toBe("Custom Reason");
    expect(formatPackageReturnStatus("returnreceived")).toBe("Return Received");
    expect(formatPackageReturnStatus(null)).toBe("Status unavailable");
  });

  it("classifies inbox and staff package states", () => {
    expect(isResidentInboxPackage({ status: "Shelved" })).toBe(true);
    expect(isResidentInboxPackage({ status: "Delivered" })).toBe(false);
    expect(isStaffOnShelf({ status: "ReturnShelved" } as never)).toBe(true);
    expect(isRunnerRouteEligible({ status: "Shelved", tower: "A" } as never)).toBe(true);
    expect(isStaffOutForDelivery({ status: "Dispatched" } as never)).toBe(true);
  });
});

describe("vacation hold and support copy", () => {
  it("validates hold dates and coverage", () => {
    const today = toDateOnly(new Date().toISOString());
    expect(toApiDate("2026-12-21")).toBe("2026-12-21T00:00:00.000Z");
    expect(validateHoldDates("", "")).toMatch(/Pick both/);
    expect(validateHoldDates(today, today)).toMatch(/after/);
    expect(validateHoldDates("2020-01-01", "2020-01-03")).toMatch(/before today/);
    expect(isHoldCoveringToday({ isActive: true, startDate: today, endDate: today })).toBe(true);
    expect(isHoldCoveringToday({ isActive: false, startDate: today, endDate: today })).toBe(false);
  });

  it("builds support subject and body", () => {
    const ctx = {
      message: " Parcel missing ",
      topicId: "missing_package",
      topicLabel: "Missing package",
      residentName: "Asha",
      residentId: "r1",
      phoneNumber: "9876543210",
      societyName: "Green Meadows",
      societyId: "s1",
      towerWing: "A",
      flatNumber: "101",
    };
    expect(buildSupportSubject(ctx)).toContain("Green Meadows");
    expect(buildSupportMessage(ctx)).toContain("Parcel missing");
    expect(buildSupportMessage(ctx)).toContain("+91 9876543210");
  });
});
