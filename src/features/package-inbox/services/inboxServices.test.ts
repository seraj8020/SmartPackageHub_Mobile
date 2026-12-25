const fetchMock = jest.fn();
globalThis.fetch = fetchMock as unknown as typeof fetch;

const mockMemory = new Map<string, string>();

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

jest.mock("@/shared/services/apiClient", () => {
  const actual = jest.requireActual("@/shared/services/apiClient");
  return {
    ...actual,
    authTokenHeader: jest.fn(async () => ({ Authorization: "Bearer tok" })),
  };
});

import * as SecureStore from "expo-secure-store";
import { authTokenHeader } from "@/shared/services/apiClient";
import {
  applyMyCorrection,
  createDataRightsRequest,
  listMyDataRightsRequests,
} from "@/features/package-inbox/services/dataRightsApi";
import {
  createErasureRequest,
  getCurrentErasureRequest,
} from "@/features/package-inbox/services/erasureApi";
import {
  dismissOverdueReminders,
  loadDueOverdueReminderIds,
} from "@/features/package-inbox/services/overdueCollectionReminder";
import {
  loadResidentNotificationPrefs,
  saveResidentNotificationPrefs,
} from "@/features/package-inbox/services/residentNotificationPrefs";
import {
  clearResidentPackagesCache,
  getCachedResidentPackages,
  isResidentPackagesCacheFresh,
  setCachedResidentPackages,
  upsertCachedResidentPackage,
} from "@/features/package-inbox/services/residentPackageCache";
import {
  clearStaffPackagesCache,
  getCachedStaffPackages,
  isStaffPackagesCacheFresh,
  markStaffPackagesCacheStale,
  removeCachedStaffPackage,
  setCachedStaffPackages,
  subscribeToStaffPackages,
  updateCachedStaffPackage,
} from "@/features/package-inbox/services/staffPackageCache";
import {
  clearArrivalPhotoHeadersCache,
  ensureArrivalPhotoHeaders,
  prefetchArrivalThumbs,
  residentArrivalThumbUrl,
  staffArrivalThumbUrl,
  warmArrivalThumbs,
} from "@/features/package-inbox/services/arrivalPhotoHeaders";
import type { HubPackage } from "@/shared/services/packageApi";

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    arrayBuffer: async () => new ArrayBuffer(0),
    clone() {
      return this;
    },
  } as unknown as Response;
}

const pkg = (id: string): HubPackage =>
  ({
    id,
    courier: "Amazon",
    tracking: id,
    flat: "101",
    weight: "",
    receivedAt: "2026-01-01",
    category: "Misc",
  }) as HubPackage;

describe("dataRightsApi", () => {
  beforeEach(() => fetchMock.mockReset());

  it("lists, creates, and applies corrections", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, [
        { Id: "d1", RequestType: "Access", Status: "Open", ResidentId: "r1", SocietyId: "s1", SlaDueAtUtc: "t" },
        { requestType: "Other" },
      ]),
    );
    await expect(listMyDataRightsRequests("r1")).resolves.toHaveLength(1);
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { not: "array" }));
    await expect(listMyDataRightsRequests("r1")).resolves.toEqual([]);
    fetchMock.mockResolvedValueOnce(jsonResponse(404, { message: "missing api" }));
    await expect(listMyDataRightsRequests("r1")).rejects.toThrow("missing api");
    fetchMock.mockResolvedValueOnce(jsonResponse(404, {}));
    await expect(listMyDataRightsRequests("r1")).rejects.toThrow(/Data rights API not found/);
    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    await expect(listMyDataRightsRequests("r1")).rejects.toThrow(/Unable to load data-rights requests/);

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { request: { id: "d2", requestType: "Correction", status: "Open" } }));
    await expect(createDataRightsRequest("r1", { requestType: "Correction" })).resolves.toMatchObject({ id: "d2" });
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { Message: "nope" }));
    await expect(createDataRightsRequest("r1", { requestType: "Access" })).rejects.toThrow("nope");

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { id: "d2", requestType: "Correction", status: "Done" }));
    await expect(applyMyCorrection("r1", "d2", { fullName: "Asha" })).resolves.toMatchObject({ status: "Done" });
    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    await expect(applyMyCorrection("r1", "d2")).rejects.toThrow(/Unable to apply correction/);
  });
});

describe("erasureApi", () => {
  beforeEach(() => fetchMock.mockReset());

  it("loads current erasure status and creates requests", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(204, {}));
    await expect(getCurrentErasureRequest("r1")).resolves.toBeNull();
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        Id: "e1",
        ResidentId: "r1",
        SocietyId: "s1",
        Status: "Pending",
        Origin: "Mobile",
        RequiresSocietyApproval: true,
        ApprovalReasonCode: "hold",
        ApprovalReasonSummary: "packages",
        SlaPaused: true,
        RequestedAtUtc: "t",
      }),
    );
    await expect(getCurrentErasureRequest("r1")).resolves.toMatchObject({ id: "e1", requiresSocietyApproval: true });
    fetchMock.mockResolvedValueOnce(jsonResponse(404, { Message: "no erase" }));
    await expect(getCurrentErasureRequest("r1")).rejects.toThrow("no erase");
    fetchMock.mockResolvedValueOnce(jsonResponse(404, {}));
    await expect(getCurrentErasureRequest("r1")).rejects.toThrow(/Erase API not found/);
    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    await expect(getCurrentErasureRequest("r1")).rejects.toThrow(/Unable to load erase status/);

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { Request: { id: "e2", status: "Pending" } }));
    await expect(createErasureRequest("r1", true)).resolves.toMatchObject({ id: "e2" });
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { message: "confirm required" }));
    await expect(createErasureRequest("r1", false)).rejects.toThrow("confirm required");
  });
});

describe("overdueCollectionReminder", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    (console.warn as jest.Mock).mockRestore?.();
  });

  it("loads due reminder ids and returns empty on failure", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { packageIds: ["p1", 2, "p2"] }));
    await expect(loadDueOverdueReminderIds("r1")).resolves.toEqual(new Set(["p1", "p2"]));
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { packageIds: "nope" }));
    await expect(loadDueOverdueReminderIds("r1")).resolves.toEqual(new Set());
    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    await expect(loadDueOverdueReminderIds("r1")).resolves.toEqual(new Set());
    fetchMock.mockRejectedValueOnce("offline");
    await expect(loadDueOverdueReminderIds("r1")).resolves.toEqual(new Set());
  });

  it("dismisses reminders in chunks and stops on failure", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, {}));
    const ids = Array.from({ length: 501 }, (_, i) => `p${i}`);
    await dismissOverdueReminders("r1", ids);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    await dismissOverdueReminders("r1", ["p1"]);
    expect(console.warn).toHaveBeenCalled();
  });
});

describe("residentNotificationPrefs", () => {
  beforeEach(() => {
    mockMemory.clear();
    (SecureStore.getItemAsync as jest.Mock).mockClear();
  });

  it("returns defaults, merges stored prefs, and rejects invalid times", async () => {
    await expect(loadResidentNotificationPrefs("r1")).resolves.toMatchObject({ pushEnabled: true, quietStart: "22:00" });
    await saveResidentNotificationPrefs("r1", {
      pushEnabled: false,
      smsEnabled: false,
      quietHoursEnabled: true,
      quietStart: "21:00",
      quietEnd: "06:00",
    });
    await expect(loadResidentNotificationPrefs("r1")).resolves.toMatchObject({
      pushEnabled: false,
      quietStart: "21:00",
    });
    mockMemory.set(
      "sph.resident.notificationPrefs.r1",
      JSON.stringify({ quietStart: "bad", quietEnd: " 07:30 ", smsEnabled: false }),
    );
    await expect(loadResidentNotificationPrefs("r1")).resolves.toMatchObject({
      smsEnabled: false,
      quietStart: "22:00",
      quietEnd: "07:30",
    });
    (SecureStore.getItemAsync as jest.Mock).mockRejectedValueOnce(new Error("fail"));
    await expect(loadResidentNotificationPrefs("r1")).resolves.toMatchObject({ pushEnabled: true });
  });
});

describe("package caches", () => {
  it("stores, patches, and clears resident packages", () => {
    clearResidentPackagesCache();
    expect(getCachedResidentPackages("r1")).toBeUndefined();
    expect(isResidentPackagesCacheFresh("r1")).toBe(false);
    setCachedResidentPackages("r1", [pkg("p1")]);
    expect(isResidentPackagesCacheFresh("r1")).toBe(true);
    expect(isResidentPackagesCacheFresh("r1", Date.now() + 60_000)).toBe(false);
    upsertCachedResidentPackage("missing", { id: "p1", status: "Dispatched" });
    expect(getCachedResidentPackages("missing")).toBeUndefined();
    upsertCachedResidentPackage("r1", { id: "p1", status: "Dispatched" });
    expect(getCachedResidentPackages("r1")?.[0].status).toBe("Dispatched");
    clearResidentPackagesCache("r1");
    expect(getCachedResidentPackages("r1")).toBeUndefined();
  });

  it("notifies staff package listeners and updates cache rows", () => {
    clearStaffPackagesCache("s1");
    const listener = jest.fn();
    const unsub = subscribeToStaffPackages("s1", listener);
    setCachedStaffPackages("s1", [pkg("p1")]);
    expect(listener).toHaveBeenCalled();
    expect(isStaffPackagesCacheFresh("s1")).toBe(true);
    updateCachedStaffPackage("s1", { ...pkg("p1"), status: "Shelved" });
    updateCachedStaffPackage("s1", pkg("p2"));
    expect(getCachedStaffPackages("s1")).toHaveLength(2);
    markStaffPackagesCacheStale("missing");
    markStaffPackagesCacheStale("s1");
    expect(isStaffPackagesCacheFresh("s1")).toBe(false);
    removeCachedStaffPackage("missing", "p1");
    removeCachedStaffPackage("s1", "p1");
    expect(getCachedStaffPackages("s1")?.map((row) => row.id)).toEqual(["p2"]);
    unsub();
    clearStaffPackagesCache("s1");
  });
});

describe("arrivalPhotoHeaders", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    clearArrivalPhotoHeadersCache();
    (authTokenHeader as jest.Mock).mockReset();
    (authTokenHeader as jest.Mock).mockResolvedValue({ Authorization: "Bearer tok" });
  });

  it("builds thumb urls from arrival metadata", () => {
    expect(staffArrivalThumbUrl({ id: "p1", arrivalPhotoUrl: "https://cdn/a.jpg" })).toBe("https://cdn/a.jpg");
    expect(staffArrivalThumbUrl({ id: "p1", hasArrivalPhoto: true })).toContain("/packages/p1/arrival-photo");
    expect(staffArrivalThumbUrl({ id: "", hasArrivalPhoto: true })).toBeUndefined();
    expect(residentArrivalThumbUrl({ id: "p1", hasArrivalPhoto: true }, "r1")).toContain("/residents/r1/");
    expect(residentArrivalThumbUrl({ id: "p1", hasArrivalPhoto: false }, "r1")).toBeUndefined();
  });

  it("caches headers and coalesces in-flight loads", async () => {
    const first = ensureArrivalPhotoHeaders();
    const second = ensureArrivalPhotoHeaders();
    await expect(Promise.all([first, second])).resolves.toEqual([
      { Authorization: "Bearer tok" },
      { Authorization: "Bearer tok" },
    ]);
    await expect(ensureArrivalPhotoHeaders()).resolves.toEqual({ Authorization: "Bearer tok" });
    expect(authTokenHeader).toHaveBeenCalledTimes(1);

    clearArrivalPhotoHeadersCache();
    (authTokenHeader as jest.Mock).mockResolvedValueOnce({});
    await expect(ensureArrivalPhotoHeaders()).resolves.toBeUndefined();
    clearArrivalPhotoHeadersCache();
    (authTokenHeader as jest.Mock).mockRejectedValueOnce(new Error("fail"));
    await expect(ensureArrivalPhotoHeaders()).resolves.toBeUndefined();
  });

  it("prefetches thumbs and warms with a timeout", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, {}));
    await prefetchArrivalThumbs(["https://cdn/a.jpg", undefined, "https://cdn/b.jpg"], { Authorization: "Bearer tok" }, 1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockRejectedValueOnce(new Error("net"));
    await expect(prefetchArrivalThumbs(["https://cdn/c.jpg"])).resolves.toBeUndefined();
    jest.useFakeTimers();
    const warmed = warmArrivalThumbs(["https://cdn/d.jpg"], { maxWaitMs: 1, limit: 1 });
    jest.advanceTimersByTime(5);
    await expect(warmed).resolves.toEqual({ Authorization: "Bearer tok" });
    jest.useRealTimers();
  });
});
