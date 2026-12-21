const mockRecognize = jest.fn();

jest.mock("@react-native-ml-kit/text-recognition", () => ({
  __esModule: true,
  default: {
    recognize: (...args: unknown[]) => mockRecognize(...args),
  },
}));

import { NativeModules } from "react-native";
import { recognizeLabelFromUri } from "@/features/package-intake/services/labelOcr";
import { parseLabel } from "@/features/package-intake/services/labelParse";

describe("labelParse extra branches", () => {
  it("parses AWHO, Meesho, ground flats, weights, and OCR names", () => {
    expect(parseLabel("3T/107\nAWB TBA123456789012\nWeight 500 g\nDimensions 10 x 8 x 4 cm").flatNumber).toBe("107");
    expect(parseLabel("G-01\nTower 4").flatNumber).toMatch(/G0?1|G01/);
    expect(parseLabel("Fozia Arzoo\nTower 2 Flat 3M").recipientName).toBe("Fozia Arzoo");
    expect(parseLabel("Rahul Shama").recipientName).toBe("Rahul Sharma");
    expect(parseLabel("ethan Kian").recipientName).toBe("Rehan Khan");
    expect(parseLabel("Menisha PriyemYC").recipientName).toBe("Manisha Priyamvada");
    expect(parseLabel("WEIGHT: 130").weightKg).toBeNull();
    expect(parseLabel("Weight: 0.4").weightKg).toBe("0.4");
    expect(parseLabel("Carrier: Professional Couriers").courier).toBe("Professional Couriers");
    expect(parseLabel("Flipkart\n4158, Twer 4").flatNumber).toBe("4158");
    expect(parseLabel("").courier).toBeNull();
  });

  it("covers courier aliases, unit layouts, and dimension forms", () => {
    expect(parseLabel("ekart shipment").courier).toBe("Flipkart");
    expect(parseLabel("delhivery surface").courier).toBe("Delhivery");
    expect(parseLabel("dtdc plus").courier).toBe("DTDC");
    expect(parseLabel("blue dart").courier).toBe("BlueDart");
    expect(parseLabel("xpress bees").courier).toBe("Xpressbees");
    expect(parseLabel("shadowfax").courier).toBe("Shadowfax");
    expect(parseLabel("ecom express").courier).toBe("Ecom Express");
    expect(parseLabel("meesho valmo").courier).toBe("Meesho");
    expect(parseLabel("COURIE Amazon Logistics").courier).toBe("Amazon");
    expect(parseLabel("courier routing").courier).toBeNull();
    expect(parseLabel("3T111 Prestige").flatNumber).toBe("111");
    expect(parseLabel("Wing A-204").flatNumber).toBe("204");
    expect(parseLabel("Flat 101, Tower 5").tower).toBe("5");
    expect(parseLabel("gwve 2 Fiat 3M").flatNumber).toBe("3M");
    expect(parseLabel("tower 4 4158").flatNumber).toBe("4158");
    expect(parseLabel("PH-1 Lotus").flatNumber).toMatch(/PH1|PH-1/);
    expect(parseLabel("North Wing").tower).toBe("N");
    expect(parseLabel("Deliver to: Alice Smith\nPrestige Park 1804").recipientName).toBe("Alice Smith");
    expect(parseLabel("Ship To\nMenish\nPriyemYC\n3T/107").recipientName).toBe("Manisha Priyamvada");
    expect(parseLabel("10*8*4 cm").lengthCm).toBe("10");
    expect(parseLabel("Weight 1,2 kg").weightKg).toBe("1.2");
    expect(parseLabel("Weight 0 g").weightKg).toBeNull();
    expect(parseLabel("AWB: TBA123456789012").awb).toBe("TBA123456789012");
    expect(parseLabel("pin 560001\n1234567890123").awb).toBe("1234567890123");
    expect(parseLabel("TRACK AB12CD34EF").awb).toBeTruthy();
  });
});

describe("labelOcr", () => {
  const original = NativeModules.TextRecognition;

  afterEach(() => {
    NativeModules.TextRecognition = original;
    mockRecognize.mockReset();
    jest.spyOn(console, "warn").mockRestore?.();
    jest.spyOn(console, "log").mockRestore?.();
  });

  it("returns unavailable when the native module is missing", async () => {
    NativeModules.TextRecognition = null;
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const result = await recognizeLabelFromUri("file://label.jpg");
    expect(result.available).toBe(false);
    expect(result.text).toBe("");
  });

  it("recognizes text when ML Kit is present", async () => {
    NativeModules.TextRecognition = {};
    mockRecognize.mockResolvedValue({ text: "Amazon\nAWB TBA123456789012" });
    jest.spyOn(console, "log").mockImplementation(() => undefined);
    const result = await recognizeLabelFromUri("file://label.jpg");
    expect(result.available).toBe(true);
    expect(result.parsed.courier).toBe("Amazon");
  });

  it("falls back when the native module is not linked and rethrows other errors", async () => {
    NativeModules.TextRecognition = {};
    mockRecognize.mockRejectedValueOnce(new Error("native module not linked"));
    await expect(recognizeLabelFromUri("file://label.jpg")).resolves.toMatchObject({ available: false });

    mockRecognize.mockRejectedValueOnce(new Error("camera busy"));
    await expect(recognizeLabelFromUri("file://label.jpg")).rejects.toThrow("camera busy");

    mockRecognize.mockRejectedValueOnce("plain");
    await expect(recognizeLabelFromUri("file://label.jpg")).rejects.toBe("plain");
  });
});
