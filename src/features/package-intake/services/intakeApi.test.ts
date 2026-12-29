const fetchMock = jest.fn();
globalThis.fetch = fetchMock as unknown as typeof fetch;

const mockGetInfoAsync = jest.fn();
const mockReadAsStringAsync = jest.fn();

jest.mock("expo-file-system/legacy", () => ({
  getInfoAsync: (...args: unknown[]) => mockGetInfoAsync(...args),
  deleteAsync: jest.fn(async () => undefined),
  readAsStringAsync: (...args: unknown[]) => mockReadAsStringAsync(...args),
  EncodingType: { Base64: "base64" },
}));

jest.mock("expo-image-manipulator", () => ({
  manipulateAsync: jest.fn(),
  SaveFormat: { JPEG: "jpeg" },
}));

jest.mock("@/shared/services/tokenStorage", () => ({
  tokenStorage: { getToken: jest.fn(async () => "tok") },
}));

jest.mock("@/shared/services/sessionExpiry", () => ({
  isUnauthorizedResponse: (response: Response) => response.status === 401,
  forceReauthentication: jest.fn(async () => undefined),
}));

import {
  approveCod,
  assignShelf,
  batchConfirmIntake,
  confirmIntake,
  getIntakeCarriers,
  linkParcelPhoto,
  matchResident,
  rejectCod,
  searchResidents,
  sortCarriersForDropdown,
  suggestShelf,
  toApiConfirmPayload,
  uploadDamagePhoto,
  uploadParcelPhoto,
  type ConfirmIntakePayload,
} from "@/features/package-intake/services/intakeApi";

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

const payload: ConfirmIntakePayload = {
  awb: "AWB123456",
  clientRequestId: "c1",
  isDamaged: false,
  matchStatus: "matched",
  isColdStorage: false,
  localArrivalPhotoUri: "file://local.jpg",
  societyId: "s1",
};

describe("intakeApi", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    mockGetInfoAsync.mockReset();
    mockReadAsStringAsync.mockReset();
    mockGetInfoAsync.mockResolvedValue({ exists: true, isDirectory: false, size: 100 });
    mockReadAsStringAsync.mockResolvedValue("YmFzZTY0");
  });

  it("strips local-only fields and sorts carriers with Other last", () => {
    expect(toApiConfirmPayload(payload)).not.toHaveProperty("localArrivalPhotoUri");
    expect(sortCarriersForDropdown(["meesho", "Amazon", "Other", "amazon", "BlueDart"])).toEqual([
      "amazon",
      "BlueDart",
      "meesho",
      "Other",
    ]);
  });

  it("matches and searches residents from camel or Pascal payloads", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        Status: "matched",
        Matches: [{ Id: "r1", Name: "Asha", Tower: "A", FlatNumber: "101", IsActive: true }],
      }),
    );
    await expect(matchResident({ tower: "A", flat: "101", name: "Asha", societyId: "s1" })).resolves.toMatchObject({
      status: "matched",
      matches: [{ id: "r1", unit: "A-101" }],
    });
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { Message: "lookup failed" }));
    await expect(matchResident({})).rejects.toThrow("lookup failed");

    fetchMock.mockResolvedValueOnce(jsonResponse(200, [{ id: "r2", name: "", unit: "" }]));
    await expect(searchResidents("asha", "s1")).resolves.toEqual([
      expect.objectContaining({ id: "r2", name: "Resident", unit: "Resident" }),
    ]);
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { not: "array" }));
    await expect(searchResidents("x")).resolves.toEqual([]);
    fetchMock.mockResolvedValueOnce(jsonResponse(400, {}));
    await expect(searchResidents("x")).rejects.toThrow(/Resident search failed/);
  });

  it("loads carriers with fallbacks", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    await expect(getIntakeCarriers("s1")).resolves.toEqual(["Other"]);
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { data: ["Delhivery", " ", "Amazon"] }));
    await expect(getIntakeCarriers()).resolves.toEqual(["Amazon", "Delhivery", "Other"]);
    fetchMock.mockResolvedValueOnce(jsonResponse(200, []));
    await expect(getIntakeCarriers()).resolves.toEqual(["Other"]);
  });

  it("confirms intake and maps Pascal case results", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        IntakeId: "i1",
        PackageId: "p1",
        PkgNumber: "PKG",
        Awb: "AWB123456",
        Courier: "Amazon",
        ShelfCode: "G-1-1",
        Status: "Received",
        IsCod: true,
        CodAmount: "40",
        CodApprovalStatus: "Pending",
        PickupOtp: "111222",
        PickupQrPayload: "qr",
        NotificationStatus: "Sent",
        MatchStatus: "matched",
        PhotoStored: true,
        Resident: { Id: "r1", Name: "Asha", Tower: "A", FlatNumber: "101", Unit: "A-101", IsActive: true },
      }),
    );
    await expect(confirmIntake(payload)).resolves.toMatchObject({
      intakeId: "i1",
      packageId: "p1",
      isCod: true,
      codAmount: 40,
      resident: { id: "r1" },
    });
    const body = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body));
    expect(body.localArrivalPhotoUri).toBeUndefined();
    fetchMock.mockResolvedValueOnce(jsonResponse(409, { message: "duplicate" }));
    await expect(confirmIntake(payload)).rejects.toThrow("duplicate");
  });

  it("maps batch intake results", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        Total: 1,
        Succeeded: 1,
        Failed: 0,
        Results: [
          {
            ClientRequestId: "c1",
            Awb: "AWB123456",
            Succeeded: true,
            StatusCode: 200,
            Intake: { intakeId: "i1", packageId: "p1", pkgNumber: "P", awb: "AWB123456", shelfCode: "G" },
          },
        ],
      }),
    );
    await expect(batchConfirmIntake([payload])).resolves.toMatchObject({
      total: 1,
      succeeded: 1,
      results: [{ succeeded: true, intake: { packageId: "p1" } }],
    });
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { Message: "batch down" }));
    await expect(batchConfirmIntake([payload])).rejects.toThrow("batch down");
  });

  it("suggests and assigns shelves and COD actions", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { ShelfCode: "G-2-1" }));
    await expect(suggestShelf("s1", { towerOrWing: " G ", isColdStorage: true })).resolves.toEqual({
      shelfCode: "G-2-1",
    });
    fetchMock.mockResolvedValueOnce(jsonResponse(400, {}));
    await expect(suggestShelf()).rejects.toThrow(/Shelf suggestion failed/);

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { intakeId: "i1", packageId: "p1", shelfCode: "G-1" }));
    await expect(assignShelf("p1", "G-1", true)).resolves.toMatchObject({ shelfCode: "G-1" });
    expect(fetchMock.mock.calls.at(-1)?.[1]).toEqual(
      expect.objectContaining({
        headers: expect.objectContaining({ "Idempotency-Key": expect.any(String) }),
      }),
    );
    fetchMock.mockRejectedValueOnce(new TypeError("network down"));
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { intakeId: "i1", packageId: "p1", shelfCode: "G-1" }));
    await expect(assignShelf("p1", "G-1", true)).resolves.toMatchObject({ shelfCode: "G-1" });
    const retryKeys = fetchMock.mock.calls
      .slice(-2)
      .map((call) => (call[1] as { headers?: Record<string, string> }).headers?.["Idempotency-Key"]);
    expect(retryKeys[0]).toBeTruthy();
    expect(retryKeys[0]).toBe(retryKeys[1]);
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { message: "full" }));
    await expect(assignShelf("p1", "G-1")).rejects.toThrow("full");

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { succeeded: true, pickupOtp: "999" }));
    await expect(approveCod("p1")).resolves.toMatchObject({ succeeded: true });
    fetchMock.mockResolvedValueOnce(jsonResponse(400, {}));
    await expect(approveCod("p1")).rejects.toThrow(/COD approval failed/);
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { succeeded: true }));
    await expect(rejectCod("p1")).resolves.toMatchObject({ succeeded: true });
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { Message: "no" }));
    await expect(rejectCod("p1")).rejects.toThrow("no");
  });

  it("uploads damage and parcel photos and links them", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    await expect(uploadDamagePhoto("i1", "data:image/jpeg;base64,AAA", "dent")).resolves.toBeUndefined();
    const damageBody = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body));
    expect(damageBody.imageBase64).toBe("AAA");
    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    await expect(uploadDamagePhoto("i1", "AAA")).rejects.toThrow(/Damage photo failed/);

    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { clientPhotoId: "ph1", storageKey: "k", linked: true }),
    );
    await expect(uploadParcelPhoto("ph1", "file://p.jpg")).resolves.toMatchObject({ linked: true });
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { message: "too big" }));
    await expect(uploadParcelPhoto("ph1", "file://p.jpg")).rejects.toThrow("too big");

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { clientPhotoId: "ph1", linked: true }));
    await expect(linkParcelPhoto("ph1", "i1", "p1")).resolves.toMatchObject({ linked: true });
    fetchMock.mockResolvedValueOnce(jsonResponse(400, {}));
    await expect(linkParcelPhoto("ph1")).rejects.toThrow(/Parcel photo link failed/);
  });
});
