import {
  evaluateVacationHoldIntake,
  type MarketplaceReturnPolicy,
} from "@/features/package-intake/utils/vacationHoldReturnGuard";

const policies: MarketplaceReturnPolicy[] = [
  {
    id: "p1",
    sellerName: "Flipkart",
    category: null,
    returnWindowDays: 7,
    isNonReturnable: false,
    isActive: true,
  },
  {
    id: "p2",
    sellerName: "Flipkart",
    category: "Apparel & Accessories",
    returnWindowDays: 10,
    isNonReturnable: false,
    isActive: true,
  },
  {
    id: "p3",
    sellerName: "Flipkart",
    category: "Medicines",
    returnWindowDays: 2,
    isNonReturnable: false,
    isActive: true,
  },
  {
    id: "p4",
    sellerName: "Amazon.in",
    category: "Beauty, Personal Care & Grocery",
    returnWindowDays: 0,
    isNonReturnable: true,
    isActive: true,
  },
];

describe("evaluateVacationHoldIntake", () => {
  it("allows intake when resident has no active vacation hold", () => {
    const result = evaluateVacationHoldIntake(null, "Flipkart", "Medicines", policies);
    expect(result.hasActiveHold).toBe(false);
    expect(result.blocked).toBe(false);
  });

  it("blocks when remaining hold days meet or exceed seller/category return window", () => {
    const blocked = evaluateVacationHoldIntake(
      { fromDate: "2026-12-26", toDate: "2027-01-02", remainingDays: 7 },
      "Flipkart",
      "Miscellaneous",
      policies,
    );
    expect(blocked.blocked).toBe(true);
    expect(blocked.returnWindowDays).toBe(7);
    expect(blocked.reason).toContain("Flipkart");

    const apparelAllowed = evaluateVacationHoldIntake(
      { fromDate: "2026-12-26", toDate: "2027-01-02", remainingDays: 7 },
      "Flipkart",
      "Apparel & Accessories",
      policies,
    );
    expect(apparelAllowed.blocked).toBe(false);
    expect(apparelAllowed.returnWindowDays).toBe(10);

    const medicinesBlocked = evaluateVacationHoldIntake(
      { fromDate: "2026-12-26", toDate: "2026-12-28", remainingDays: 2 },
      "Flipkart",
      "Medicines",
      policies,
    );
    expect(medicinesBlocked.blocked).toBe(true);
    expect(medicinesBlocked.reason).toContain("Medicines");
  });

  it("accepts non-returnable categories and falls back to 7 days when unconfigured", () => {
    const nonReturnable = evaluateVacationHoldIntake(
      { fromDate: "2026-12-26", toDate: "2027-01-10", remainingDays: 15 },
      "Amazon",
      "Beauty, Personal Care & Grocery",
      policies,
    );
    expect(nonReturnable.blocked).toBe(false);
    expect(nonReturnable.isNonReturnable).toBe(true);

    const fallbackBlocked = evaluateVacationHoldIntake(
      { fromDate: "2026-12-26", toDate: "2027-01-03", remainingDays: 8 },
      "UnconfiguredSeller",
      null,
      policies,
    );
    expect(fallbackBlocked.blocked).toBe(true);
    expect(fallbackBlocked.returnWindowDays).toBe(7);
    expect(fallbackBlocked.reason).toContain("default 7-day");

    const oneDayLeft = evaluateVacationHoldIntake(
      { fromDate: "2026-12-20", toDate: "2026-12-27", remainingDays: 1 },
      "Flipkart",
      "Medicines",
      policies,
    );
    expect(oneDayLeft.blocked).toBe(false);
  });
});
