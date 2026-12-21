const fetchMock = jest.fn();
globalThis.fetch = fetchMock as unknown as typeof fetch;

const mockMemory = new Map<string, string>();
const mockReadAsStringAsync = jest.fn(async () => "YmFzZTY0");

jest.mock("expo-file-system/legacy", () => ({
  readAsStringAsync: (...args: unknown[]) => mockReadAsStringAsync(...args),
  EncodingType: { Base64: "base64" },
}));

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (key: string) => mockMemory.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockMemory.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockMemory.delete(key);
  }),
}));

jest.mock("@/shared/services/tokenStorage", () => ({
  tokenStorage: { getToken: jest.fn(async () => "tok") },
}));

jest.mock("@/shared/services/sessionExpiry", () => ({
  isUnauthorizedResponse: (response: Response) => response.status === 401,
  forceReauthentication: jest.fn(async () => undefined),
}));

import * as SecureStore from "expo-secure-store";
import {
  assignPackageReturnShelf,
  getSocietyPackageReturns,
  markPackageReturnReceived,
  requestPackageReturn,
  uploadReturnPhoto,
} from "@/features/package-returns/services/packageReturnApi";
import {
  clearReturnRequestDraft,
  getReturnRequestDraft,
  saveReturnRequestDraft,
} from "@/features/package-returns/services/returnRequestDraftStorage";
import {
  hasUnreadStaffReturns,
  markStaffReturnRead,
} from "@/features/package-returns/services/staffReturnReadStorage";

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    clone() {
      return this;
    },
  } as unknown as Response;
}

describe("packageReturnApi", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    mockReadAsStringAsync.mockResolvedValue("YmFzZTY0");
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    (console.warn as jest.Mock).mockRestore?.();
  });

  it("uploads a return photo and maps errors", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    await expect(uploadReturnPhoto("ret1", { uri: "file://p.jpg", sortOrder: 0 })).resolves.toBeUndefined();
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { Message: "bad photo" }));
    await expect(uploadReturnPhoto("ret1", { uri: "file://p.jpg", sortOrder: 1 })).rejects.toThrow("bad photo");
    fetchMock.mockResolvedValueOnce(jsonResponse(400, {}));
    await expect(uploadReturnPhoto("ret1", { uri: "file://p.jpg", sortOrder: 1 })).rejects.toThrow(/Unable to upload photo/);
  });

  it("requests a return and treats notification failures as warnings", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        Id: "ret1",
        PackageId: "p1",
        Status: "ReturnRequested",
        Message: "ok",
        NotificationFailed: true,
      }),
    );
    await expect(requestPackageReturn("p1", "r1", "DamagedInside", "  cracked ")).resolves.toMatchObject({
      id: "ret1",
      status: "ReturnRequested",
    });
    expect(console.warn).toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { notificationError: "sms down" }));
    await expect(requestPackageReturn("p2", "r1")).resolves.toMatchObject({
      packageId: "p2",
      message: "Return request received.",
      notificationError: "sms down",
    });

    fetchMock.mockResolvedValueOnce(jsonResponse(400, { message: "not eligible" }));
    await expect(requestPackageReturn("p1", "r1")).rejects.toThrow("not eligible");
  });

  it("lists society returns from array or wrapped payloads", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        data: [
          {
            Id: "ret1",
            PackageId: "p1",
            ResidentId: "r1",
            Status: "ReturnRequested",
            Reason: "Expired",
            IsColdStorage: true,
            HasHubIntakeDamage: true,
            HubIntakeDamageNote: "dent",
            Photos: [{ Id: "ph1" }, { id: "" }],
          },
          { id: "skip" },
        ],
      }),
    );
    const rows = await getSocietyPackageReturns("soc");
    expect(rows).toHaveLength(1);
    expect(rows[0].photos).toEqual([{ id: "ph1" }]);
    expect(rows[0].societyId).toBe("soc");

    fetchMock.mockResolvedValueOnce(jsonResponse(200, [{ id: "ret2", packageId: "p2", reason: "Other", status: "Open" }]));
    await expect(getSocietyPackageReturns("soc")).resolves.toHaveLength(1);

    fetchMock.mockResolvedValueOnce(jsonResponse(500, { Message: "returns down" }));
    await expect(getSocietyPackageReturns("soc")).rejects.toThrow("returns down");
  });

  it("receives a return and assigns a shelf", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    await expect(markPackageReturnReceived("ret1")).resolves.toBeUndefined();
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { ShelfCode: "R-1-1" }));
    await expect(assignPackageReturnShelf("ret1", "R-1-1")).resolves.toEqual({ shelfCode: "R-1-1" });
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { message: "shelf fail" }));
    await expect(assignPackageReturnShelf("ret1", "R-1-1")).rejects.toThrow("shelf fail");
  });
});

describe("return request draft storage", () => {
  beforeEach(() => mockMemory.clear());

  it("round-trips a valid draft and ignores invalid JSON", async () => {
    await expect(getReturnRequestDraft()).resolves.toBeNull();
    await saveReturnRequestDraft({
      packageId: "p1",
      packageLabel: "PKG",
      reason: "Other",
      note: "n",
      photos: [],
      pickerPending: false,
    });
    await expect(getReturnRequestDraft()).resolves.toMatchObject({ packageId: "p1" });
    mockMemory.set("SPH_return_request_draft", JSON.stringify({ packageId: "p1" }));
    await expect(getReturnRequestDraft()).resolves.toBeNull();
    mockMemory.set("SPH_return_request_draft", "{bad");
    await expect(getReturnRequestDraft()).resolves.toBeNull();
    await clearReturnRequestDraft();
  });
});

describe("staff return read storage", () => {
  beforeEach(() => {
    mockMemory.clear();
    (SecureStore.getItemAsync as jest.Mock).mockClear();
  });

  it("detects unread returns and records reads", async () => {
    await expect(hasUnreadStaffReturns("u1", "s1", [])).resolves.toBe(false);
    await expect(hasUnreadStaffReturns("u1", "s1", ["ret1"])).resolves.toBe(true);
    await markStaffReturnRead("", "s1", "ret1");
    await markStaffReturnRead("u1", "s1", "ret1");
    await markStaffReturnRead("u1", "s1", "ret1");
    await expect(hasUnreadStaffReturns("u1", "s1", ["ret1"])).resolves.toBe(false);
  });

  it("treats storage failures as empty reads", async () => {
    (SecureStore.getItemAsync as jest.Mock).mockRejectedValueOnce(new Error("fail"));
    await expect(hasUnreadStaffReturns("u1", "s1", ["ret1"])).resolves.toBe(true);
    mockMemory.set("SPH_staff_return_reads:u1:s1", JSON.stringify({ not: "array" }));
    await expect(hasUnreadStaffReturns("u1", "s1", ["ret1"])).resolves.toBe(true);
    (SecureStore.setItemAsync as jest.Mock).mockRejectedValueOnce(new Error("fail"));
    await expect(markStaffReturnRead("u1", "s1", "ret2")).resolves.toBeUndefined();
  });
});
