const fetchMock = jest.fn();
globalThis.fetch = fetchMock as unknown as typeof fetch;

const mockGetInfoAsync = jest.fn();
const mockDeleteAsync = jest.fn();
const mockReadAsStringAsync = jest.fn();
const mockManipulateAsync = jest.fn();
const mockRandomUUID = jest.fn();

jest.mock("expo-file-system/legacy", () => ({
  getInfoAsync: (...args: unknown[]) => mockGetInfoAsync(...args),
  deleteAsync: (...args: unknown[]) => mockDeleteAsync(...args),
  readAsStringAsync: (...args: unknown[]) => mockReadAsStringAsync(...args),
  EncodingType: { Base64: "base64" },
}));

jest.mock("expo-image-manipulator", () => ({
  manipulateAsync: (...args: unknown[]) => mockManipulateAsync(...args),
  SaveFormat: { JPEG: "jpeg" },
}));

jest.mock("expo-crypto", () => ({
  randomUUID: (...args: unknown[]) => mockRandomUUID(...args),
}));

import { createClientId } from "@/shared/utils/createClientId";
import { formatDisplayTimestamp } from "@/shared/utils/formatDisplayTimestamp";
import {
  compressImageIfNeeded,
  compressImageToBase64,
  deleteTemporaryUploadFile,
  IMAGE_UPLOAD_SOFT_LIMIT_BYTES,
  prepareReturnPhotoForUpload,
} from "@/shared/utils/compressImageForUpload";

describe("createClientId", () => {
  afterEach(() => {
    mockRandomUUID.mockReset();
  });

  it("returns a UUID from expo-crypto", () => {
    mockRandomUUID.mockReturnValue("11111111-2222-3333-4444-555555555555");
    expect(createClientId()).toBe("11111111-2222-3333-4444-555555555555");
  });

  it("falls back when randomUUID throws", () => {
    mockRandomUUID.mockImplementation(() => {
      throw new Error("unavailable");
    });
    expect(createClientId()).toMatch(/^sph-[a-z0-9]+-[a-z0-9]+$/);
  });
});

describe("formatDisplayTimestamp", () => {
  const now = new Date("2026-12-21T15:30:00");

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(now);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("returns the original value when the date is invalid", () => {
    expect(formatDisplayTimestamp("not-a-date")).toBe("not-a-date");
  });

  it("labels today and yesterday with a clock time", () => {
    const today = new Date(2026, 11, 21, 9, 5);
    const yesterday = new Date(2026, 11, 20, 18, 40);
    expect(formatDisplayTimestamp(today.toISOString())).toMatch(/^Today, /);
    expect(formatDisplayTimestamp(yesterday.toISOString())).toMatch(/^Yesterday, /);
  });

  it("formats older dates with month and day", () => {
    const older = new Date(2026, 10, 1, 8, 0);
    const label = formatDisplayTimestamp(older.toISOString());
    expect(label).not.toMatch(/^Today,/);
    expect(label).not.toMatch(/^Yesterday,/);
    expect(label).toMatch(/Nov/);
  });
});

describe("compressImageForUpload", () => {
  beforeEach(() => {
    mockGetInfoAsync.mockReset();
    mockDeleteAsync.mockReset();
    mockReadAsStringAsync.mockReset();
    mockManipulateAsync.mockReset();
    mockDeleteAsync.mockResolvedValue(undefined);
  });

  it("keeps a small original and skips compression", async () => {
    mockGetInfoAsync.mockResolvedValue({ exists: true, isDirectory: false, size: 120_000 });
    await expect(compressImageIfNeeded(" file://small.jpg ")).resolves.toBe("file://small.jpg");
    expect(mockManipulateAsync).not.toHaveBeenCalled();
  });

  it("returns a blank uri unchanged", async () => {
    await expect(compressImageIfNeeded("   ")).resolves.toBe("   ");
  });

  it("compresses until the file is under the soft limit", async () => {
    mockGetInfoAsync
      .mockResolvedValueOnce({ exists: true, isDirectory: false, size: 2_400_000 })
      .mockResolvedValueOnce({ exists: true, isDirectory: false, size: 1_400_000 })
      .mockResolvedValueOnce({ exists: true, isDirectory: false, size: 800_000 });
    mockManipulateAsync
      .mockResolvedValueOnce({ uri: "file://step1.jpg" })
      .mockResolvedValueOnce({ uri: "file://step2.jpg" });

    await expect(compressImageIfNeeded("file://big.jpg")).resolves.toBe("file://step2.jpg");
    expect(mockManipulateAsync).toHaveBeenCalledTimes(2);
  });

  it("keeps the last compressed uri when every step is still large", async () => {
    mockGetInfoAsync.mockResolvedValue({ exists: true, isDirectory: false, size: 3_000_000 });
    mockManipulateAsync
      .mockResolvedValueOnce({ uri: "file://s1.jpg" })
      .mockResolvedValueOnce({ uri: "file://s2.jpg" })
      .mockResolvedValueOnce({ uri: "file://s3.jpg" })
      .mockResolvedValueOnce({ uri: "file://s4.jpg" });
    await expect(compressImageIfNeeded("file://huge.jpg")).resolves.toBe("file://s4.jpg");
  });

  it("falls back to the original when the manipulator fails", async () => {
    mockGetInfoAsync.mockResolvedValue({ exists: true, isDirectory: false, size: 2_000_000 });
    mockManipulateAsync.mockRejectedValue(new Error("native missing"));
    await expect(compressImageIfNeeded("file://orig.jpg")).resolves.toBe("file://orig.jpg");
  });

  it("treats missing size, directories, and getInfo errors as unknown size", async () => {
    mockGetInfoAsync
      .mockResolvedValueOnce({ exists: false })
      .mockResolvedValueOnce({ exists: true, isDirectory: true, size: 10 })
      .mockRejectedValueOnce(new Error("stat failed"));
    mockManipulateAsync.mockResolvedValue({ uri: "file://out.jpg" });
    mockGetInfoAsync.mockResolvedValue({ exists: true, isDirectory: false, size: 10 });
    // first call after reset of chain: re-run with explicit unknowns
    mockGetInfoAsync.mockReset();
    mockGetInfoAsync
      .mockResolvedValueOnce({ exists: false })
      .mockResolvedValue({ exists: true, isDirectory: false, size: 10 });
    await expect(compressImageIfNeeded("file://missing.jpg")).resolves.toBe("file://out.jpg");

    mockGetInfoAsync.mockReset();
    mockManipulateAsync.mockClear();
    mockGetInfoAsync
      .mockResolvedValueOnce({ exists: true, isDirectory: true, size: 10 })
      .mockResolvedValue({ exists: true, isDirectory: false, size: 10 });
    await expect(compressImageIfNeeded("file://dir.jpg")).resolves.toBe("file://out.jpg");

    mockGetInfoAsync.mockReset();
    mockGetInfoAsync
      .mockRejectedValueOnce(new Error("stat failed"))
      .mockResolvedValue({ exists: true, isDirectory: false, size: 10 });
    await expect(compressImageIfNeeded("file://err.jpg")).resolves.toBe("file://out.jpg");
  });

  it("reads compressed bytes as base64", async () => {
    mockGetInfoAsync.mockResolvedValue({ exists: true, isDirectory: false, size: 10 });
    mockReadAsStringAsync.mockResolvedValue("abc123");
    await expect(compressImageToBase64("file://ok.jpg")).resolves.toEqual({
      uri: "file://ok.jpg",
      base64: "abc123",
    });
    expect(IMAGE_UPLOAD_SOFT_LIMIT_BYTES).toBe(1_000_000);
  });

  it("deletes temporary files only when flagged", async () => {
    await deleteTemporaryUploadFile("file://tmp.jpg", false);
    expect(mockDeleteAsync).not.toHaveBeenCalled();
    mockDeleteAsync.mockRejectedValue(new Error("gone"));
    await expect(deleteTemporaryUploadFile("file://tmp.jpg", true)).resolves.toBeUndefined();
  });

  it("prepares return photos and rejects empty sources", async () => {
    await expect(prepareReturnPhotoForUpload("   ")).rejects.toThrow(/could not be read/);

    mockManipulateAsync.mockResolvedValue({ uri: "file://ret1.jpg" });
    mockGetInfoAsync.mockResolvedValue({ exists: true, isDirectory: false, size: 100_000 });
    await expect(prepareReturnPhotoForUpload("file://ret.jpg")).resolves.toEqual({
      uri: "file://ret1.jpg",
      isTemporaryUploadFile: true,
    });
  });

  it("walks return compress steps, deletes previous frames, and keeps the last frame", async () => {
    mockManipulateAsync
      .mockResolvedValueOnce({ uri: "file://r1.jpg" })
      .mockResolvedValueOnce({ uri: "file://r2.jpg" })
      .mockResolvedValueOnce({ uri: "file://r3.jpg" });
    mockGetInfoAsync.mockResolvedValue({ exists: true, isDirectory: false, size: 2_000_000 });
    await expect(prepareReturnPhotoForUpload("file://ret.jpg", 900_000)).resolves.toEqual({
      uri: "file://r3.jpg",
      isTemporaryUploadFile: true,
    });
    expect(mockDeleteAsync).toHaveBeenCalled();
  });

  it("accepts a prepared JPEG when size is unknown", async () => {
    mockManipulateAsync.mockResolvedValue({ uri: "file://cache.jpg" });
    mockGetInfoAsync.mockResolvedValue({ exists: true, isDirectory: false });
    await expect(prepareReturnPhotoForUpload("file://ret.jpg")).resolves.toEqual({
      uri: "file://cache.jpg",
      isTemporaryUploadFile: true,
    });
  });

  it("throws when return photo preparation fails with no output", async () => {
    mockManipulateAsync.mockRejectedValue(new Error("fail"));
    await expect(prepareReturnPhotoForUpload("file://ret.jpg")).rejects.toThrow(/too large/);
  });
});
