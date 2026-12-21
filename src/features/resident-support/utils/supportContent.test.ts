import { SPH_SUPPORT_EMAIL, SUPPORT_CATEGORIES, SUPPORT_URGENCIES } from "@/features/resident-support/utils/supportContent";
import { INTAKE_COURIERS, DEFAULT_INTAKE_WEIGHT_KG } from "@/features/package-intake/constants";
import { colors } from "@/shared/theme/colors";
import { hubColors } from "@/shared/ui/hub/hubTheme";
import { isResidentAwaitingPackage } from "@/features/package-inbox/utils/residentPackageStatus";
import { formatHoldRange, toDateOnly, validateHoldDates } from "@/features/vacation-hold/utils/vacationHoldDates";
import { formatPackageReturnStatus } from "@/features/package-returns/utils/returnReasonLabels";
import { getReturnRequestEligibility } from "@/features/package-returns/utils/residentReturnEligibility";
import { formatUnitLabel, formatTowerLabel } from "@/shared/utils/formatUnitLabel";
import { maskPickupOtp } from "@/shared/utils/maskPickupOtp";
import { staffShelfBadge } from "@/features/shelf-management/utils/staffShelfSearch";
import { cleanTower, towerMatches } from "@/features/shelf-management/utils/towerMatch";
import { parseReceivedAt, heldLabel } from "@/features/shelf-management/utils/shelfAging";
import { rowFromShelfCode, shelfRowChipLabel } from "@/features/shelf-management/utils/shelfCapacity";
import { isStaffOutForDelivery } from "@/features/package-handover/utils/staffPackageCounts";
import { buildSupportMessage } from "@/features/resident-support/utils/buildSupportMessage";

describe("supportContent and static catalogs", () => {
  it("exposes support categories, urgencies, and fallback email", () => {
    expect(SUPPORT_CATEGORIES.map((row) => row.id)).toContain("privacy");
    expect(SUPPORT_URGENCIES).toEqual(["Low", "Normal", "High"]);
    expect(SPH_SUPPORT_EMAIL).toContain("@");
    expect(INTAKE_COURIERS).toContain("Amazon");
    expect(DEFAULT_INTAKE_WEIGHT_KG).toBe(1);
    expect(colors.primary).toMatch(/^#/);
    expect(hubColors.accent).toMatch(/^#/);
  });
});

describe("remaining util branches", () => {
  it("covers display, eligibility, and status helpers", () => {
    expect(isResidentAwaitingPackage({})).toBe(true);
    expect(formatUnitLabel("A", "")).toBe("A");
    expect(formatUnitLabel("", "101")).toBe("101");
    expect(formatTowerLabel("Wing B")).toBe("Wing B");
    expect(formatTowerLabel("blk 2")).toBe("Block 2");
    expect(maskPickupOtp("12a")).toBe("12");
    expect(toDateOnly("not-a-date")).toBe("");
    expect(toDateOnly(null)).toBe("");
    expect(formatHoldRange("not-a-date", "2026-12-22T00:00:00.000Z")).toContain("not-a-date");
    expect(validateHoldDates("2026-12-21", "2026-12-21")).toMatch(/after/);
    expect(formatPackageReturnStatus("ReturnReceived")).toBe("Return Received");
    expect(formatPackageReturnStatus("ReturnShelved")).toBe("Return Shelved");
    expect(formatPackageReturnStatus("SomethingElse")).toMatch(/Something/);
    expect(
      getReturnRequestEligibility({
        treatBlankAsDelivered: true,
        deliveredAt: new Date().toISOString(),
      }).canRequest,
    ).toBe(true);
    expect(isStaffOutForDelivery({ status: "Dispatched", deliveredAt: "x" } as never)).toBe(false);
    expect(
      buildSupportMessage({
        message: "hi",
        topicId: "other",
        topicLabel: "Other",
        residentName: "Asha",
        residentId: "r1",
        societyName: "Green",
        societyId: "s1",
      }),
    ).toContain("Unit: —");
  });

  it("covers shelf badge, aging, tower, and chip labels", () => {
    const now = Date.parse("2026-01-03T00:00:00.000Z");
    const shelf = {
      id: "s1",
      code: "G-2-3",
      capacity: 2,
      packageCount: 0,
      isFull: false,
      isColdStorage: false,
      packages: [] as Array<{ id: string; residentName: string; packageNumber: string; courier: string; receivedAt: string }>,
    };
    expect(staffShelfBadge(shelf, now)).toEqual({ label: "Free", tone: "empty" });
    expect(staffShelfBadge({ ...shelf, packageCount: 2, isFull: true }, now).tone).toBe("full");
    expect(
      staffShelfBadge(
        {
          ...shelf,
          packageCount: 1,
          isColdStorage: true,
          packages: [{ id: "p1", residentName: "A", packageNumber: "P", courier: "C", receivedAt: "2026-01-01T00:00:00.000Z" }],
        },
        now,
      ).tone,
    ).toBe("coldHold");
    expect(staffShelfBadge({ ...shelf, packageCount: 1, isColdStorage: true }, now).tone).toBe("cold");
    expect(staffShelfBadge({ ...shelf, packageCount: 1 }, now).label).toBe("1 on shelf");
    expect(parseReceivedAt("2026-01-01T00:00:00.000")).toBeTruthy();
    expect(parseReceivedAt("nope")).toBeNull();
    expect(heldLabel("2026-01-02T12:00:00.000Z", now)).toMatch(/hours/);
    expect(heldLabel("2026-01-01T00:00:00.000Z", now)).toBe("2 days");
    expect(heldLabel("2026-01-02T00:00:00.000Z", now)).toBe("1d");
    expect(towerMatches("3T", "3")).toBe(true);
    expect(towerMatches("Tower North", "N")).toBe(true);
    expect(cleanTower(null)).toBeNull();
    expect(cleanTower("Tower ")).toBeNull();
    expect(cleanTower("T4")).toBe("4");
    expect(cleanTower("NORTH")).toBe("N");
    expect(towerMatches("Alpha 12", "12")).toBe(true);
    expect(towerMatches("???", "???")).toBe(true);
    expect(rowFromShelfCode("!!!")).toBe("A");
    expect(rowFromShelfCode("12-G-1")).toBe("G");
    expect(shelfRowChipLabel("A", [{ code: "A-1", towerOrWing: "Zone A" }])).toBe("Zone A");
    expect(shelfRowChipLabel("A", [{ code: "A-1", towerOrWing: "Zone A", zone: "B" }])).toContain("Zone");
    expect(shelfRowChipLabel("B", [{ code: "B-1" }])).toContain("Tower/Wing B");
  });
});
