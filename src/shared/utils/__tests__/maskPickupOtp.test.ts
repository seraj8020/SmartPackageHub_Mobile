import { maskPickupOtp } from "@/shared/utils/maskPickupOtp";

describe("maskPickupOtp", () => {
  it("masks all but the last three digits with a space", () => {
    expect(maskPickupOtp("482363")).toBe("XXX 363");
    expect(maskPickupOtp("123456")).toBe("XXX 456");
  });

  it("strips non-digits before masking", () => {
    expect(maskPickupOtp("48-23-63")).toBe("XXX 363");
  });

  it("returns short codes unchanged", () => {
    expect(maskPickupOtp("12")).toBe("12");
    expect(maskPickupOtp("363")).toBe("363");
  });

  it("handles empty values", () => {
    expect(maskPickupOtp("")).toBe("");
    expect(maskPickupOtp(null)).toBe("");
    expect(maskPickupOtp(undefined)).toBe("");
  });
});
