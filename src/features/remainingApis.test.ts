const fetchMock = jest.fn();
globalThis.fetch = fetchMock as unknown as typeof fetch;

jest.mock("@/shared/services/tokenStorage", () => ({
  tokenStorage: { getToken: jest.fn(async () => "tok") },
}));

jest.mock("@/shared/services/sessionExpiry", () => ({
  isUnauthorizedResponse: (response: Response) => response.status === 401,
  forceReauthentication: jest.fn(async () => undefined),
}));

import {
  bookDeliverySlot,
  getDeliverySlotAvailability,
} from "@/features/delivery-slots/services/deliverySlotApi";
import {
  authorizePackageCollector,
  mapCollector,
  revokePackageCollector,
} from "@/features/authorized-collector/services/packageConnectApi";
import {
  getCachedDispatchedPackages,
  invalidateDispatchedPackagesCache,
  isDispatchedPackagesCacheFresh,
  removeCachedDispatchedPackage,
  setCachedDispatchedPackages,
  subscribeToDispatchedPackages,
  upsertCachedDispatchedPackage,
} from "@/features/package-handover/services/handoverPackageCache";
import {
  createSupportRequest,
  getResidentSupportConfig,
  listPublishedFaqs,
  listSupportRequests,
} from "@/features/resident-support/services/supportApi";
import {
  clearShelfInventoryCache,
  fetchShelfInventory,
  mapShelfInventoryRow,
} from "@/features/shelf-management/services/shelfInventoryApi";
import {
  cancelVacationHold,
  getVacationHold,
  saveVacationHold,
} from "@/features/vacation-hold/services/vacationHoldApi";
import type { HubPackage } from "@/shared/services/packageApi";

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

describe("deliverySlotApi", () => {
  beforeEach(() => fetchMock.mockReset());

  it("maps availability windows and booking errors", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        Date: "2026-12-21",
        Windows: [
          {
            WindowStart: "s",
            WindowEnd: "e",
            Label: "AM",
            Capacity: "4",
            BookedCount: 4,
            Remaining: 0,
            IsDefaultWindow: true,
            IsPast: false,
          },
        ],
        RemainingRescheduleAttempts: 1,
        MaxRescheduleAttempts: 0,
        ResidentBookingCount: 2,
      }),
    );
    const availability = await getDeliverySlotAvailability("s1", "2026-12-21", " p1 ");
    expect(availability.windows[0].isFull).toBe(true);
    expect(availability.maxRescheduleAttempts).toBe(3);

    fetchMock.mockResolvedValueOnce(jsonResponse(500, { Message: "slots down" }));
    await expect(getDeliverySlotAvailability("s1", "2026-12-21")).rejects.toThrow("slots down");
  });

  it("books door slots, counter pickup, and 409 conflicts", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        Id: "b1",
        SocietyId: "s1",
        ResidentId: "r1",
        PackageId: "p1",
        WindowStart: "s",
        WindowEnd: "e",
        Status: "booked",
        Message: "saved",
        RemainingRescheduleAttempts: 2,
        MaxRescheduleAttempts: 0,
        ResidentBookingCount: 1,
      }),
    );
    await expect(
      bookDeliverySlot({
        societyId: "s1",
        residentId: "r1",
        packageId: "p1",
        preferredDeliveryMethod: "DoorDelivery",
        windowStart: "s",
        windowEnd: "e",
      }),
    ).resolves.toMatchObject({ id: "b1", message: "saved", maxRescheduleAttempts: 3 });

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { message: "Counter pickup selected" }));
    await expect(
      bookDeliverySlot({
        societyId: "s1",
        residentId: "r1",
        packageId: "p1",
        preferredDeliveryMethod: "CounterPickup",
      }),
    ).resolves.toMatchObject({ status: "counter" });

    fetchMock.mockResolvedValueOnce(
      jsonResponse(409, { message: "full", slot: { id: "b2", status: "booked" } }),
    );
    await expect(
      bookDeliverySlot({
        societyId: "s1",
        residentId: "r1",
        packageId: "p1",
        preferredDeliveryMethod: "DoorDelivery",
      }),
    ).rejects.toMatchObject({ message: "full", booking: expect.objectContaining({ id: "b2" }) });

    fetchMock.mockResolvedValueOnce(jsonResponse(409, {}));
    await expect(
      bookDeliverySlot({
        societyId: "s1",
        residentId: "r1",
        packageId: "p1",
        preferredDeliveryMethod: "DoorDelivery",
      }),
    ).rejects.toThrow(/unavailable/);

    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    await expect(
      bookDeliverySlot({
        societyId: "s1",
        residentId: "r1",
        packageId: "p1",
        preferredDeliveryMethod: "DoorDelivery",
      }),
    ).rejects.toThrow(/Failed to book delivery slot/);
  });
});

describe("supportApi", () => {
  beforeEach(() => fetchMock.mockReset());

  it("lists faqs, config, tickets, and creates requests", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, [{ Id: "f1", Category: "", Question: "Q", Answer: "A", SortOrder: "2" }]),
    );
    await expect(listPublishedFaqs({ category: " pickup ", q: " otp " })).resolves.toEqual([
      { id: "f1", category: "General", question: "Q", answer: "A", sortOrder: 2 },
    ]);
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { not: "array" }));
    await expect(listPublishedFaqs()).resolves.toEqual([]);
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { message: "faq down" }));
    await expect(listPublishedFaqs()).rejects.toThrow("faq down");

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { SupportEmail: "", SupportPhone: "1800" }));
    await expect(getResidentSupportConfig()).resolves.toEqual({
      supportEmail: "hello@byonverse.com",
      supportPhone: "1800",
    });
    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    await expect(getResidentSupportConfig()).rejects.toThrow(/Unable to load support config/);

    fetchMock.mockResolvedValueOnce(jsonResponse(200, [{ Id: "t1", Topic: "otp", Status: "" }]));
    await expect(listSupportRequests("r1")).resolves.toEqual([
      expect.objectContaining({ id: "t1", category: "otp", status: "Open", urgency: "Normal" }),
    ]);
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    await expect(listSupportRequests("r1")).resolves.toEqual([]);
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { Message: "tickets down" }));
    await expect(listSupportRequests("r1")).rejects.toThrow("tickets down");

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { id: "t2", subject: "Help", message: "m" }));
    await expect(
      createSupportRequest({
        residentId: "r1",
        societyId: "s1",
        subject: "Help",
        category: "other",
        urgency: "High",
        message: "m",
      }),
    ).resolves.toMatchObject({ id: "t2" });
    fetchMock.mockResolvedValueOnce(jsonResponse(400, {}));
    await expect(
      createSupportRequest({
        residentId: "r1",
        subject: "Help",
        category: "other",
        urgency: "Low",
        message: "m",
      }),
    ).rejects.toThrow(/Unable to submit support request/);
  });
});

describe("shelfInventoryApi", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    clearShelfInventoryCache();
  });

  it("maps inventory rows and caches results", async () => {
    expect(
      mapShelfInventoryRow({
        Id: "sh1",
        Code: "G-1-1",
        Packages: [{ Id: "p1", ResidentName: "", PackageNumber: "", Courier: "" }],
        IsFull: true,
        IsColdStorage: true,
        IsReturnShelf: true,
      }),
    ).toMatchObject({
      id: "sh1",
      packages: [{ residentName: "Resident unavailable", packageNumber: "—", courier: "Courier" }],
    });

    fetchMock.mockResolvedValueOnce(jsonResponse(200, [{ id: "sh1", code: "G-1-1", capacity: 2, packageCount: 1 }]));
    const first = await fetchShelfInventory("s1");
    const second = await fetchShelfInventory("s1");
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { not: "array" }));
    await expect(fetchShelfInventory("s1", { force: true })).resolves.toEqual([]);
  });

  it("coalesces in-flight inventory loads and maps errors", async () => {
    let resolveFetch: (value: Response) => void = () => undefined;
    fetchMock.mockReturnValue(
      new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      }),
    );
    const p1 = fetchShelfInventory("s2");
    const p2 = fetchShelfInventory("s2");
    resolveFetch(jsonResponse(200, []));
    await expect(Promise.all([p1, p2])).resolves.toEqual([[], []]);

    clearShelfInventoryCache("s2");
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { detail: "inv down" }));
    await expect(fetchShelfInventory("s2")).rejects.toThrow("inv down");
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { title: "bad title" }));
    await expect(fetchShelfInventory("s3")).rejects.toThrow("bad title");
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error("x");
      },
      clone() {
        return this;
      },
    });
    await expect(fetchShelfInventory("s4")).rejects.toThrow(/Unable to load shelf inventory/);
    clearShelfInventoryCache();
  });
});

describe("vacationHoldApi", () => {
  beforeEach(() => fetchMock.mockReset());

  it("loads, saves, and cancels holds", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(204, {}));
    await expect(getVacationHold("r1")).resolves.toBeNull();
    fetchMock.mockResolvedValueOnce(jsonResponse(404, {}));
    await expect(getVacationHold("r1")).resolves.toBeNull();
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        Id: "h1",
        SocietyId: "s1",
        ResidentId: "r1",
        FromDate: "2026-12-22",
        ToDate: "2026-12-24",
        IsActive: true,
        TowerWing: "A",
        FlatNumber: "101",
      }),
    );
    await expect(getVacationHold("r1")).resolves.toMatchObject({ id: "h1", isActive: true, startDate: "2026-12-22" });
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { message: "hold down" }));
    await expect(getVacationHold("r1")).rejects.toThrow("hold down");
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error("bad");
      },
    });
    await expect(getVacationHold("r1")).rejects.toThrow(/Unable to load vacation hold/);
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { id: 7, isActive: true, startDate: 1 }));
    await expect(getVacationHold("r1")).resolves.toMatchObject({ id: "7" });

    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    await expect(
      saveVacationHold("r1", { societyId: "s1", startDate: "2026-12-22T00:00:00.000Z", endDate: "2026-12-24T00:00:00.000Z" }),
    ).resolves.toBeUndefined();
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { Message: "bad dates" }));
    await expect(
      saveVacationHold("r1", { societyId: "s1", startDate: "a", endDate: "b" }),
    ).rejects.toThrow("bad dates");

    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    await expect(cancelVacationHold("r1")).resolves.toBeUndefined();
    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    await expect(cancelVacationHold("r1")).rejects.toThrow(/Unable to cancel vacation hold/);
  });
});

describe("packageConnectApi and handover cache", () => {
  beforeEach(() => fetchMock.mockReset());

  it("authorizes and revokes collectors", async () => {
    expect(
      mapCollector({
        Id: "c1",
        PackageId: "p1",
        CollectorName: "Nia",
        CollectorPhone: "1",
        Note: "gate",
        AuthorizedAtUtc: "t",
        ExpiresAtUtc: "e",
        IsActive: true,
      }),
    ).toMatchObject({ id: "c1", isActive: true });
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    await expect(
      authorizePackageCollector("r1", "p1", { collectorName: "Nia" }),
    ).resolves.toBeUndefined();
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { message: "bad collector" }));
    await expect(authorizePackageCollector("r1", "p1", { collectorName: "" })).rejects.toThrow("bad collector");
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error("bad");
      },
    });
    await expect(authorizePackageCollector("r1", "p1", { collectorName: "Nia" })).rejects.toThrow(
      /Unable to authorize collector/,
    );
    expect(mapCollector({ id: 3, isActive: false })).toMatchObject({ id: "3", isActive: false });
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    await expect(revokePackageCollector("r1", "p1")).resolves.toBeUndefined();
    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    await expect(revokePackageCollector("r1", "p1")).rejects.toThrow(/Unable to revoke collector/);
  });

  it("manages dispatched package cache freshness", () => {
    invalidateDispatchedPackagesCache("s1");
    expect(isDispatchedPackagesCacheFresh("s1")).toBe(false);
    const listener = jest.fn();
    const unsub = subscribeToDispatchedPackages("s1", listener);
    setCachedDispatchedPackages("s1", []);
    expect(isDispatchedPackagesCacheFresh("s1")).toBe(false);
    setCachedDispatchedPackages("s1", [pkg("p1")]);
    expect(isDispatchedPackagesCacheFresh("s1")).toBe(true);
    expect(isDispatchedPackagesCacheFresh("s1", Date.now() + 10 * 60 * 1000)).toBe(false);
    upsertCachedDispatchedPackage("s1", { ...pkg("p1"), status: "Dispatched" });
    upsertCachedDispatchedPackage("s1", pkg("p2"));
    expect(getCachedDispatchedPackages("s1")?.[0].id).toBe("p2");
    removeCachedDispatchedPackage("missing", "p1");
    removeCachedDispatchedPackage("s1", "p2");
    expect(getCachedDispatchedPackages("s1")?.map((row) => row.id)).toEqual(["p1"]);
    unsub();
    invalidateDispatchedPackagesCache("s1");
    expect(listener).toHaveBeenCalled();
  });
});
