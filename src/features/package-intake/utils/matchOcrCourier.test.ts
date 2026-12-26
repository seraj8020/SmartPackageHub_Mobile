import { resolveCourierForDropdown } from "@/features/package-intake/utils/matchOcrCourier";

describe("resolveCourierForDropdown", () => {
  it("matches exact and case-insensitive admin-configured carrier names", () => {
    expect(
      resolveCourierForDropdown({
        ocrText: "SHIPPED VIA DELHIVERY SURFACE",
        parsedCourier: "Delhivery",
        carriers: ["Amazon", "Delhivery", "DTDC", "Other"],
      }),
    ).toBe("Delhivery");
  });

  it("matches spacing and suffix variants like BlueDart -> Blue Dart Express", () => {
    expect(
      resolveCourierForDropdown({
        ocrText: "AWB 123456789 BLUEDART AIR",
        parsedCourier: "BlueDart",
        carriers: ["Amazon Logistics", "Blue Dart Express", "DTDC Courier", "Other"],
      }),
    ).toBe("Blue Dart Express");
  });

  it("matches Ekart on a Flipkart shipping label when Admin configured Ekart Logistics", () => {
    expect(
      resolveCourierForDropdown({
        ocrText: "Flipkart Order ID OD12345\nEkart Logistics\nFMPP1234567890",
        parsedCourier: "Flipkart",
        carriers: ["Amazon", "Ekart Logistics", "Flipkart", "Other"],
      }),
    ).toBe("Ekart Logistics");
  });

  it("falls back to Flipkart for Ekart labels when Admin only configured Flipkart", () => {
    expect(
      resolveCourierForDropdown({
        ocrText: "Ekart Logistics\nFMPP1234567890",
        parsedCourier: "Flipkart",
        carriers: ["Amazon", "Flipkart", "Other"],
      }),
    ).toBe("Flipkart");
  });

  it("matches Valmo on Meesho labels when Admin configured Valmo", () => {
    expect(
      resolveCourierForDropdown({
        ocrText: "Meesho Seller\nCourier: Valmo\nTower 4 4158",
        parsedCourier: "Meesho",
        carriers: ["Meesho", "Valmo", "Other"],
      }),
    ).toBe("Valmo");
  });

  it("matches OCR typo DIDC to Admin-configured DTDC Express", () => {
    expect(
      resolveCourierForDropdown({
        ocrText: "DIDC AIRWAY BILL 99887766",
        parsedCourier: "DTDC",
        carriers: ["DTDC Express", "Delhivery", "Other"],
      }),
    ).toBe("DTDC Express");
  });

  it("matches AMZL / ATS to Admin-configured Amazon Transportation Services", () => {
    expect(
      resolveCourierForDropdown({
        ocrText: "AMZL IN\nTBA123456789012",
        parsedCourier: "Amazon",
        carriers: ["Amazon Transportation Services", "Delhivery", "Other"],
      }),
    ).toBe("Amazon Transportation Services");
  });

  it("detects custom Admin-configured couriers directly from OCR text even outside hardcoded patterns", () => {
    expect(
      resolveCourierForDropdown({
        ocrText: "SHIPPING LABEL\nTrackon Couriers Pvt Ltd\nAWB 5544332211",
        parsedCourier: null,
        carriers: ["Delhivery", "Trackon Couriers", "Other"],
      }),
    ).toBe("Trackon Couriers");

    expect(
      resolveCourierForDropdown({
        ocrText: "INDIA POST SPEED POST\nEB123456789IN",
        parsedCourier: null,
        carriers: ["Blue Dart", "India Post", "Other"],
      }),
    ).toBe("India Post");
  });

  it("reconciles parsed courier without raw OCR text when carriers load later", () => {
    expect(
      resolveCourierForDropdown({
        ocrText: "",
        parsedCourier: "Xpressbees",
        carriers: ["Xpress Bees Logistics", "Delhivery", "Other"],
      }),
    ).toBe("Xpress Bees Logistics");
  });

  it("preserves OCR-parsed courier as fallback when Admin has not configured it yet", () => {
    expect(
      resolveCourierForDropdown({
        ocrText: "COURIER: Shree Maruti\nAWB 7788990011",
        parsedCourier: "Shree Maruti",
        carriers: ["Amazon", "Delhivery", "Other"],
      }),
    ).toBe("Shree Maruti");
  });

  it("returns null when neither OCR text nor parsed courier contains a carrier", () => {
    expect(
      resolveCourierForDropdown({
        ocrText: "TO: Asha Rao\nTower A Flat 101",
        parsedCourier: null,
        carriers: ["Amazon", "Delhivery", "Other"],
      }),
    ).toBeNull();
  });

  it("matches edge-clipped COURIER: De from real shipping label OCR to Delhivery", () => {
    const realLabelOcr = [
      "DELIVER TO:",
      "Majid Akhter",
      "Flat 3M, Amarana Residences Tower 2 44",
      "Matheswartala Road, Tangra",
      "Kolkata",
      "West Bengal, 79045, India",
      "ORDER#: 2950",
      "WEIGHT:0.13 kg",
      "DIMENSIONS:7.75* 7.5*1.75(cm)",
      "PREPAID",
      "ROUTING CODE",
      "COURIER: De",
      "AWB #: 1904",
    ].join("\n");

    expect(
      resolveCourierForDropdown({
        ocrText: realLabelOcr,
        parsedCourier: null,
        carriers: ["Amazon", "Blue Dart", "Delhivery", "DTDC", "Ekart", "Other"],
      }),
    ).toBe("Delhivery");
  });

  it("does not guess on ambiguous 2-char prefix or non-courier next line like AWB", () => {
    expect(
      resolveCourierForDropdown({
        ocrText: "COURIER: De\nAWB #: 1904",
        parsedCourier: null,
        carriers: ["Delhivery", "Delta Express", "Other"],
      }),
    ).toBeNull();

    expect(
      resolveCourierForDropdown({
        ocrText: "COURIER:\nAWB #: 1904",
        parsedCourier: null,
        carriers: ["AWB Express", "Delhivery", "Other"],
      }),
    ).toBeNull();
  });

  it("falls back to unambiguous AWB prefixes when OCR misses the courier line", () => {
    expect(
      resolveCourierForDropdown({
        ocrText: "DELIVER TO: Asha Rao\nTower A Flat 101",
        parsedCourier: null,
        awb: "FMPP1234567890",
        carriers: ["BlueDart", "Delhivery", "Ekart", "Other"],
      }),
    ).toBe("Ekart");
  });
});
