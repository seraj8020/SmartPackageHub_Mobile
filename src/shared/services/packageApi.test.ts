const fetchMock = jest.fn();
globalThis.fetch = fetchMock as unknown as typeof fetch;

const mockGetToken = jest.fn(async () => "tok");

jest.mock("@/shared/services/tokenStorage", () => ({
  tokenStorage: {
    getToken: (...args: unknown[]) => mockGetToken(...args),
    clearMemoryCache: jest.fn(),
    removeToken: jest.fn(),
  },
}));

jest.mock("@/shared/services/sessionExpiry", () => ({
  isUnauthorizedResponse: (response: Response) => response.status === 401,
  forceReauthentication: jest.fn(async () => undefined),
}));

import { API } from "@/config/env";
import {
  arrivalPhotoRequestHeaders,
  clearSocietiesCache,
  damagePhotoRequestHeaders,
  dispatchPackage,
  generatePackagePickupOtp,
  getResidentHistory,
  getResidentPackageDetail,
  getResidentPackages,
  getSocieties,
  getSocietyById,
  getSocietyDeliveredPackages,
  getSocietyDispatchedPackages,
  getSocietyPackages,
  markPackageDelivered,
  markTowerFloorArrival,
  refreshArrivalPhotoUrl,
  refreshDamagePhotoUrl,
  reShelveAfterFailedDelivery,
  residentArrivalPhotoProxyUrl,
  staffArrivalPhotoProxyUrl,
  startTowerRoute,
  toHubPackage,
} from "@/shared/services/packageApi";
import { getCourierCarriers } from "@/shared/services/courierApi";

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

function urlOf(call: unknown[]): string {
  return String(call[0]);
}

describe("toHubPackage mapping", () => {
  it("maps camel and Pascal case fields and nested damage", () => {
    const mapped = toHubPackage({
      Id: "p1",
      RecipientName: "Asha",
      Courier: "Amazon",
      TrackingNumber: "TRK1",
      CourierAwb: "AWB1",
      TowerWing: "A",
      FlatNumber: "101",
      Floor: 1,
      Weight: "1.2kg",
      length: 10,
      widthCm: "8",
      height: 0,
      ReceivedAt: "2026-01-01T00:00:00.000Z",
      ShelfAssignedAt: "2026-01-02T00:00:00.000Z",
      DeliveredAt: "2026-01-03T00:00:00.000Z",
      Category: "Docs",
      ShelfCode: "G-1-1",
      ShelfTowerOrWing: "G",
      ShelfZone: "Z",
      ShelfAisle: "1",
      ShelfTier: "2",
      ShelfCapacity: 4,
      IsColdStorage: true,
      Status: "Shelved",
      ReturnStatus: "ReturnRequested",
      Reason: "DamagedInside",
      ReturnRequestNote: "cracked",
      RequestedAt: "2026-01-04T00:00:00.000Z",
      IsCod: true,
      CodAmount: "50",
      CodApprovalStatus: "Pending",
      PkgNumber: "PKG1",
      DeliverySlotStatus: "booked",
      DeliverySlotLabel: "Evening",
      DeliverySlotWindowStart: "s",
      DeliverySlotWindowEnd: "e",
      PreferredDeliveryMethod: "DoorDelivery",
      HasArrivalPhoto: true,
      AuthorizedCollectorName: "Ravi",
      AuthorizedCollectorPhone: "999",
      AuthorizedCollectorNote: "desk",
      hubIntakeNote: {
        IsDamaged: true,
        DamageNote: "dented",
        DamagePhotoUrl: "/photos/d1",
      },
      hubArrivalPhoto: { PhotoUrl: "https://cdn.example/a.jpg" },
    });
    expect(mapped.id).toBe("p1");
    expect(mapped.weight).toBe("1.2 kg");
    expect(mapped.floor).toBe(1);
    expect(mapped.lengthCm).toBe(10);
    expect(mapped.widthCm).toBe(8);
    expect(mapped.heightCm).toBeUndefined();
    expect(mapped.isDamaged).toBe(true);
    expect(mapped.damageNote).toBe("dented");
    expect(mapped.damagePhotoUrl).toContain("/photos/d1");
    expect(mapped.arrivalPhotoUrl).toBe("https://cdn.example/a.jpg");
    expect(mapped.hasArrivalPhoto).toBe(true);
    expect(mapped.shelfTier).toBe(2);
  });

  it("applies defaults and object-like ids", () => {
    const mapped = toHubPackage({
      id: { toString: () => "obj-id" },
      tracking: "",
      weight: "",
      courier: "",
    });
    expect(mapped.id).toBe("obj-id");
    expect(mapped.courier).toBe("Courier");
    expect(mapped.tracking).toBe("—");
    expect(mapped.category).toBe("Miscellaneous");
    expect(mapped.flat).toBe("");
    expect(mapped.weight).toBe("");
    expect(toHubPackage({ id: { foo: 1 }, tracking: "t" }).id).toBe("");
  });
});

describe("packageApi network", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    mockGetToken.mockResolvedValue("tok");
    clearSocietiesCache();
  });

  it("loads and caches societies, including wrapped payloads", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        data: [
          { Id: "s1", Name: "Green", ContactEmail: "a@b.c", Phone: "111" },
          { id: "", name: "skip" },
          { id: 12, name: "Num" },
        ],
      }),
    );
    const first = await getSocieties();
    expect(first).toEqual([
      { id: "s1", name: "Green", contactEmail: "a@b.c", phone: "111" },
      { id: "12", name: "Num", contactEmail: undefined, phone: undefined },
    ]);
    const second = await getSocieties();
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("coalesces in-flight society fetches and maps array payloads", async () => {
    let resolveFetch: (value: Response) => void = () => undefined;
    fetchMock.mockReturnValue(
      new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      }),
    );
    const p1 = getSocieties();
    const p2 = getSocieties();
    resolveFetch(jsonResponse(200, [{ id: "s2", name: "Blue" }]));
    await expect(Promise.all([p1, p2])).resolves.toEqual([
      [{ id: "s2", name: "Blue", contactEmail: undefined, phone: undefined }],
      [{ id: "s2", name: "Blue", contactEmail: undefined, phone: undefined }],
    ]);
  });

  it("throws society fetch errors with API messages", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { Message: "societies down" }));
    await expect(getSocieties()).rejects.toThrow("societies down");
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: async () => {
        throw new Error("bad");
      },
      clone() {
        return this;
      },
    });
    await expect(getSocieties()).rejects.toThrow(/Failed to fetch societies \(503\)/);
  });

  it("loads a society, returns null on 404, and maps a missing id", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(404, {}));
    await expect(getSocietyById("missing")).resolves.toBeNull();
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { message: "nope" }));
    await expect(getSocietyById("s1")).rejects.toThrow("nope");
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { name: "OnlyName" }));
    await expect(getSocietyById("fallback-id")).resolves.toEqual({
      id: "fallback-id",
      name: "OnlyName",
      contactEmail: undefined,
      phone: undefined,
    });
  });

  it("loads resident and society package lists", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, [{ id: "p1", tracking: "T", flat: "1" }]));
    await expect(getResidentPackages("r 1")).resolves.toHaveLength(1);
    expect(urlOf(fetchMock.mock.calls[0])).toContain("/residents/r%201/packages");

    fetchMock.mockResolvedValueOnce(jsonResponse(400, { message: "bad resident" }));
    await expect(getResidentPackages("r1")).rejects.toThrow("bad resident");

    fetchMock.mockResolvedValueOnce(jsonResponse(200, [{ id: "p2", tracking: "T2", flat: "2" }]));
    await expect(getSocietyPackages("soc")).resolves.toHaveLength(1);
    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    await expect(getSocietyPackages("soc")).rejects.toThrow(/Failed to fetch society packages/);

    fetchMock.mockResolvedValueOnce(jsonResponse(200, [{ id: "d1", tracking: "D", flat: "3" }]));
    await expect(getSocietyDispatchedPackages("soc")).resolves.toHaveLength(1);
    fetchMock.mockResolvedValueOnce(jsonResponse(200, [{ id: "d2", tracking: "D2", flat: "4" }]));
    await expect(getSocietyDeliveredPackages("soc")).resolves.toHaveLength(1);
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { Message: "list fail" }));
    await expect(getSocietyDispatchedPackages("soc")).rejects.toThrow("list fail");
  });

  it("maps resident package detail including returns, collector, and history", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        package: { id: "p1", tracking: "T", flat: "101", tower: "A" },
        yourReturnRequest: {
          status: "ReturnRequested",
          reason: "Expired",
          note: "late",
          requestedAtUtc: "2026-01-05T00:00:00.000Z",
          photos: [{ Id: "ph1", PhotoUrl: "/p.jpg" }, { id: "" }, {}],
        },
        authorizedCollector: {
          id: "c1",
          collectorName: "Nia",
          collectorPhone: "888",
          note: "gate",
          expiresAtUtc: "2026-12-31T00:00:00.000Z",
        },
        deliveryScheduleHistory: [
          {
            id: "h1",
            action: "book",
            status: "booked",
            label: "AM",
            windowStart: "s",
            windowEnd: "e",
            createdAtUtc: "t",
            cancelledAtUtc: "c",
            notes: "n",
            isCurrent: "true",
          },
        ],
        hubIntakeNote: { damageNote: "scratch", damagePhotoUrl: "https://cdn/d.jpg" },
      }),
    );
    const detail = await getResidentPackageDetail("r1", "p1");
    expect(detail.returnStatus).toBe("ReturnRequested");
    expect(detail.returnPhotos).toEqual([{ id: "ph1", photoUrl: "/p.jpg" }]);
    expect(detail.authorizedCollectorName).toBe("Nia");
    expect(detail.deliveryScheduleHistory?.[0].isCurrent).toBe(true);
    expect(detail.residentId).toBe("r1");
  });

  it("maps collector fields from the envelope when nested collector is absent", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        id: "p9",
        tracking: "T",
        flat: "1",
        authorizedCollectorName: "Env",
        authorizedCollectorPhone: "1",
        authorizedCollectorNote: "n",
        DeliveryScheduleHistory: "not-array",
      }),
    );
    const detail = await getResidentPackageDetail("r1", "p9");
    expect(detail.authorizedCollectorName).toBe("Env");
    expect(detail.deliveryScheduleHistory).toEqual([]);
  });

  it("rejects empty or failed package detail responses", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: async () => {
        throw new Error("bad");
      },
      clone() {
        return this;
      },
    });
    await expect(getResidentPackageDetail("r1", "p1")).rejects.toThrow(/Failed to load package detail/);
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => null,
      clone() {
        return this;
      },
    });
    await expect(getResidentPackageDetail("r1", "p1")).rejects.toThrow(/empty or invalid JSON/);
  });

  it("refreshes damage and arrival photo URLs", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { url: "/d.jpg" }));
    await expect(refreshDamagePhotoUrl("r1", "p1")).resolves.toContain("/d.jpg");
    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    await expect(refreshDamagePhotoUrl("r1", "p1")).rejects.toThrow(/Failed to refresh damage photo/);
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    await expect(refreshDamagePhotoUrl("r1", "p1")).rejects.toThrow(/was not returned/);
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => null,
      clone() {
        return this;
      },
    });
    await expect(refreshDamagePhotoUrl("r1", "p1")).rejects.toThrow(/empty or invalid JSON/);

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { ArrivalPhotoUrl: "https://cdn/a.jpg" }));
    await expect(refreshArrivalPhotoUrl("r1", "p1")).resolves.toBe("https://cdn/a.jpg");
    fetchMock.mockResolvedValueOnce(jsonResponse(401, {}));
    await expect(refreshArrivalPhotoUrl("r1", "p1")).rejects.toThrow(/Failed to refresh arrival photo/);
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { photoUrl: "" }));
    await expect(refreshArrivalPhotoUrl("r1", "p1")).rejects.toThrow(/was not returned/);
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => null,
      clone() {
        return this;
      },
    });
    await expect(refreshArrivalPhotoUrl("r1", "p1")).rejects.toThrow(/empty or invalid JSON/);
  });

  it("builds photo proxy URLs and auth headers for same-origin photos", async () => {
    expect(residentArrivalPhotoProxyUrl("r 1", "p 1")).toContain("/residents/r%201/packages/p%201/arrival-photo");
    expect(staffArrivalPhotoProxyUrl("p 1")).toContain("/packages/p%201/arrival-photo");
    await expect(damagePhotoRequestHeaders("not a url")).resolves.toBeUndefined();
    await expect(damagePhotoRequestHeaders("https://other.example/photo")).resolves.toBeUndefined();
    const same = `${API}/packages/p1/arrival-photo`;
    await expect(arrivalPhotoRequestHeaders(same)).resolves.toEqual({ Authorization: "Bearer tok" });
    mockGetToken.mockResolvedValueOnce(null);
    await expect(damagePhotoRequestHeaders(same)).resolves.toEqual({});
  });

  it("maps history rows, date ranges, and return photo ids", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, [
        {
          id: "h1",
          packageId: "p1",
          courier: "DTDC",
          deliveredAt: "2026-01-01",
          method: "Door",
          status: "Completed",
          returnPhotoIds: ["a", 2, ""],
          isDamaged: true,
          trackingNumber: "T",
          courierAwb: "A",
        },
        {
          PackageId: "p2",
          Status: "ReturnRequested",
          MethodOfDelivery: "Counter",
          CollectedAt: "2026-01-02",
        },
      ]),
    );
    const rows = await getResidentHistory("r1", { fromDate: " 2026-01-01 ", toDate: "2026-01-31" });
    expect(urlOf(fetchMock.mock.calls[0])).toContain("fromDate=2026-01-01");
    expect(rows[0].packageStatus).toBe("Delivered");
    expect(rows[0].returnPhotos).toEqual([{ id: "a" }, { id: "2" }]);
    expect(rows[1].returnStatus).toBe("ReturnRequested");
    expect(rows[1].id).toBe("p2");

    fetchMock.mockResolvedValueOnce(jsonResponse(500, { message: "history down" }));
    await expect(getResidentHistory("r1")).rejects.toThrow("history down");
  });

  it("marks delivered, dispatched, pickup OTP, re-shelve, and routes", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, true));
    await expect(
      markPackageDelivered("p1", { token: "otp", method: "CounterPickup" }),
    ).resolves.toMatchObject({ success: true, packageId: "p1" });
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { Success: true, Message: "ok" }));
    await expect(
      markPackageDelivered("p1", { token: "otp", method: "DoorDelivery" }),
    ).resolves.toMatchObject({ message: "ok" });
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { succeeded: false, message: "bad otp" }));
    await expect(
      markPackageDelivered("p1", { token: "x", method: "CounterPickup" }),
    ).rejects.toThrow("bad otp");
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { Message: "deliver fail" }));
    await expect(
      markPackageDelivered("p1", { token: "x", method: "CounterPickup" }),
    ).rejects.toThrow("deliver fail");

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { pickupOtp: "123456", smsQueued: true }));
    await expect(generatePackagePickupOtp("p1")).resolves.toMatchObject({ pickupOtp: "123456", smsQueued: true });
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { Succeeded: false, Message: "no otp" }));
    await expect(generatePackagePickupOtp("p1")).rejects.toThrow("no otp");
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { succeeded: true }));
    await expect(generatePackagePickupOtp("p1")).rejects.toThrow(/did not return a pickup OTP/);
    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    await expect(generatePackagePickupOtp("p1")).rejects.toThrow(/Pickup OTP generation failed/);

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { succeeded: true }));
    await expect(dispatchPackage("p1")).resolves.toMatchObject({ success: true });
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { Success: false, message: "busy" }));
    await expect(dispatchPackage("p1")).rejects.toThrow("busy");
    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    await expect(dispatchPackage("p1")).rejects.toThrow(/Package dispatch failed/);

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { succeeded: true, ShelfCode: "G-1-1" }));
    await expect(reShelveAfterFailedDelivery("p1", "  G-2-2 ")).resolves.toMatchObject({
      shelfCode: "G-1-1",
    });
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { Succeeded: false, message: "full" }));
    await expect(reShelveAfterFailedDelivery("p1")).rejects.toThrow("full");
    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    await expect(reShelveAfterFailedDelivery("p1")).rejects.toThrow(/Unable to return package to shelf/);

    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { LoggedCount: 2, PackageIds: ["a", "b"], Message: "ok" }),
    );
    await expect(markTowerFloorArrival("s1", "A", 3)).resolves.toEqual({
      message: "ok",
      loggedCount: 2,
      packageIds: ["a", "b"],
    });
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    await expect(markTowerFloorArrival("s1", "A")).resolves.toMatchObject({ message: "Arrival logged." });
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { message: "route fail" }));
    await expect(markTowerFloorArrival("s1", "A")).rejects.toThrow("route fail");

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { DispatchedCount: 1, PackageIds: ["p1"] }));
    await expect(startTowerRoute("s1", "A", null)).resolves.toMatchObject({
      message: "Route started.",
      dispatchedCount: 1,
    });
    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    await expect(startTowerRoute("s1", "A")).rejects.toThrow(/Unable to start tower route/);
  });
});

describe("courierApi", () => {
  it("re-exports intake carriers", () => {
    expect(typeof getCourierCarriers).toBe("function");
  });
});
