import {
  aisleFromShelfCode,
  applyOptimisticAssign,
  effectiveCapacity,
  remainingSlots,
  rowFromShelfCode,
  shelfRowChipLabel,
  toShelfPickerOption,
} from "@/features/shelf-management/utils/shelfCapacity";
import { heldLabel, hoursAtHub, isHeld24h, parseReceivedAt } from "@/features/shelf-management/utils/shelfAging";
import { cleanTower, towerMatches } from "@/features/shelf-management/utils/towerMatch";
import { packageMatchesSearch, shelfMatchesSearch } from "@/features/shelf-management/utils/staffShelfSearch";
import { cleanTower as cleanLabelTower, parseLabel } from "@/features/package-intake/services/labelParse";

const shelf = {
  id: "s1",
  code: "G-2-3",
  towerOrWing: "Tower G",
  zone: "G",
  capacity: 4,
  packageCount: 1,
  isFull: false,
  isColdStorage: false,
  isReturnShelf: false,
  packages: [{ id: "p1", residentName: "Asha", packageNumber: "PKG1", courier: "Amazon", receivedAt: "2026-01-01" }],
};

describe("shelf capacity and search", () => {
  it("parses slot codes and remaining capacity", () => {
    expect(effectiveCapacity(null)).toBe(0);
    expect(remainingSlots(4, 1)).toBe(3);
    expect(rowFromShelfCode("G-2-3")).toBe("G");
    expect(aisleFromShelfCode("G-2-3")).toBe("2");
    expect(aisleFromShelfCode("A-1")).toBe("");
    const option = toShelfPickerOption(shelf);
    expect(option.remaining).toBe(3);
    expect(applyOptimisticAssign([option], "g-2-3")[0].packageCount).toBe(2);
    expect(shelfRowChipLabel("G", [shelf])).toContain("Tower/Wing");
  });

  it("matches search and tower labels", () => {
    expect(packageMatchesSearch(shelf.packages[0], "asha")).toBe(true);
    expect(shelfMatchesSearch(shelf, "g-2")).toBe(true);
    expect(shelfMatchesSearch(shelf, "flipkart")).toBe(false);
    expect(cleanTower("Tower 4")).toBe("4");
    expect(towerMatches("Tower A", "A")).toBe(true);
    expect(towerMatches("", "A")).toBe(false);
  });

  it("ages held packages", () => {
    const now = Date.parse("2026-01-03T00:00:00.000Z");
    expect(parseReceivedAt("")).toBeNull();
    expect(hoursAtHub("2026-01-01T00:00:00.000Z", now)).toBeGreaterThan(24);
    expect(isHeld24h("2026-01-01T00:00:00.000Z", now)).toBe(true);
    expect(heldLabel("2026-01-01T00:00:00.000Z", now)).toMatch(/d|days|hours/);
  });
});

describe("mobile label parse", () => {
  it("reads courier, awb, and unit from label text", () => {
    const parsed = parseLabel("Amazon\nAWB: TBA123456789012\nDeliver to: Alice Smith\nTower B Flat 1205\nWeight 1.2 kg");
    expect(parsed.courier).toBe("Amazon");
    expect(parsed.awb).toBeTruthy();
    expect(parsed.flatNumber).toBe("1205");
    expect(cleanLabelTower("wing north")).toBe("N");
    expect(cleanLabelTower(null)).toBeNull();
  });
});
