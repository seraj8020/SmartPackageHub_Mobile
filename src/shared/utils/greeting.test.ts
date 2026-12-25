import { firstNameFrom, greetingForNow, societyLocationLabel } from "@/shared/utils/greeting";
import { maskPickupOtp } from "@/shared/utils/maskPickupOtp";
import { formatTowerLabel, formatUnitLabel } from "@/shared/utils/formatUnitLabel";

describe("greeting helpers", () => {
  it("uses the first name and a fallback", () => {
    expect(firstNameFrom("  Rehan Khan ")).toBe("Rehan");
    expect(firstNameFrom("")).toBe("Resident");
    expect(firstNameFrom(undefined)).toBe("Resident");
  });

  it("formats the society location", () => {
    expect(societyLocationLabel("Prestige", "A", "101")).toBe("Prestige.A-101");
    expect(societyLocationLabel()).toBe("Your society.—-—");
  });

  it("returns a time-of-day greeting", () => {
    expect(["Good morning", "Good afternoon", "Good evening"]).toContain(greetingForNow());
  });
});

describe("mobile display helpers", () => {
  it("masks pickup OTPs and formats units", () => {
    expect(maskPickupOtp("482363")).toBe("XXX 363");
    expect(maskPickupOtp("12")).toBe("12");
    expect(maskPickupOtp(null)).toBe("");
    expect(formatUnitLabel("B", "202")).toBe("B-202");
    expect(formatUnitLabel()).toBe("—");
    expect(formatTowerLabel("twr 4")).toBe("Tower 4");
    expect(formatTowerLabel("")).toBe("Tower");
  });
});
