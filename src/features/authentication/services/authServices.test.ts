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
  tokenStorage: {
    getToken: jest.fn(async () => "tok"),
  },
}));

jest.mock("@/shared/services/sessionExpiry", () => ({
  isUnauthorizedResponse: (response: Response) => response.status === 401,
  forceReauthentication: jest.fn(async () => undefined),
}));

import * as SecureStore from "expo-secure-store";
import { RESIDENT_SESSION_IDLE_MS } from "@/features/authentication/models/auth.types";
import {
  fetchConsentNotice,
  fetchResidentConsentStatus,
  saveResidentConsent,
} from "@/features/authentication/services/consentApi";
import {
  getResidentProfile,
  logoutResident,
  registerResident,
  requestResidentLoginOtp,
  verifyResidentLoginOtp,
  clearResidentProfileCache,
} from "@/features/authentication/services/residentAuthApi";
import { loginStaff } from "@/features/authentication/services/staffAuthApi";
import {
  clearResidentSession,
  clearSessionMemoryCache,
  clearStaffSession,
  getResidentSession,
  getStaffSession,
  setResidentSession,
  setStaffSession,
} from "@/features/authentication/services/sessionStorage";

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

describe("sessionStorage", () => {
  beforeEach(() => {
    mockMemory.clear();
    clearSessionMemoryCache();
    (SecureStore.getItemAsync as jest.Mock).mockClear();
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-21T00:00:00.000Z"));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("stores and reads valid resident and staff sessions", async () => {
    const resident = {
      residentId: "r1",
      societyId: "s1",
      expiresAt: Date.now() + RESIDENT_SESSION_IDLE_MS,
    };
    const staff = {
      userId: "u1",
      username: "staff",
      role: "Staff",
      societyIds: ["s1"],
      primarySocietyId: "s1",
      expiresAt: Date.now() + 60_000,
    };
    await setResidentSession(resident);
    await setStaffSession(staff);
    clearSessionMemoryCache();
    await expect(getResidentSession()).resolves.toMatchObject({ residentId: "r1" });
    await expect(getStaffSession()).resolves.toMatchObject({ userId: "u1" });
  });

  it("rejects expired or incomplete sessions and invalid JSON", async () => {
    mockMemory.set("SPH_resident_session", JSON.stringify({ residentId: "r1", societyId: "s1", expiresAt: 1 }));
    mockMemory.set("SPH_staff_session", "{not-json");
    await expect(getResidentSession()).resolves.toBeNull();
    await expect(getStaffSession()).resolves.toBeNull();
  });

  it("slides resident expiry only after the write interval", async () => {
    await setResidentSession({
      residentId: "r1",
      societyId: "s1",
      expiresAt: Date.now() + RESIDENT_SESSION_IDLE_MS - 1000,
    });
    const first = await getResidentSession();
    expect(first?.expiresAt).toBe(Date.now() + RESIDENT_SESSION_IDLE_MS - 1000);

    await setResidentSession({
      residentId: "r1",
      societyId: "s1",
      expiresAt: Date.now() + 1000,
    });
    const slid = await getResidentSession();
    expect(slid?.expiresAt).toBe(Date.now() + RESIDENT_SESSION_IDLE_MS);
  });

  it("coalesces pending reads and clears sessions", async () => {
    mockMemory.set(
      "SPH_resident_session",
      JSON.stringify({ residentId: "r1", societyId: "s1", expiresAt: Date.now() + 60_000 }),
    );
    mockMemory.set(
      "SPH_staff_session",
      JSON.stringify({
        userId: "u1",
        username: "staff",
        role: "Staff",
        societyIds: [],
        primarySocietyId: null,
        expiresAt: Date.now() + 60_000,
      }),
    );
    const [a, b] = await Promise.all([getResidentSession(), getResidentSession()]);
    expect(a?.residentId).toBe("r1");
    expect(b?.residentId).toBe("r1");
    const [c, d] = await Promise.all([getStaffSession(), getStaffSession()]);
    expect(c?.userId).toBe("u1");
    expect(d?.userId).toBe("u1");
    await clearResidentSession();
    await clearStaffSession();
    await expect(getResidentSession()).resolves.toBeNull();
    await expect(getStaffSession()).resolves.toBeNull();
  });

  it("drops expired in-memory sessions", async () => {
    await setResidentSession({
      residentId: "r1",
      societyId: "s1",
      expiresAt: Date.now() - 1,
    });
    await setStaffSession({
      userId: "u1",
      username: "staff",
      role: "Staff",
      societyIds: [],
      primarySocietyId: null,
      expiresAt: Date.now() - 1,
    });
    await expect(getResidentSession()).resolves.toBeNull();
    await expect(getStaffSession()).resolves.toBeNull();
  });
});

describe("consentApi", () => {
  beforeEach(() => fetchMock.mockReset());

  it("maps notice and resident consent status", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, { NoticeVersion: "n1", PolicyVersion: "p1", PrivacyPolicyUrl: "https://p" }),
    );
    await expect(fetchConsentNotice()).resolves.toEqual({
      noticeVersion: "n1",
      policyVersion: "p1",
      privacyPolicyUrl: "https://p",
    });
    fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
    await expect(fetchConsentNotice()).rejects.toThrow(/privacy notice/);

    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        ConsentRequired: true,
        CurrentNoticeVersion: "n1",
        CurrentPolicyVersion: "p1",
        AcceptedNoticeVersion: "n0",
        AcceptedPolicyVersion: "p0",
        PrivacyPolicyUrl: "https://p",
        CoreServiceAccepted: true,
        MarketingAccepted: false,
        AnalyticsAccepted: true,
        LastAction: "accept",
      }),
    );
    await expect(fetchResidentConsentStatus("r1")).resolves.toMatchObject({
      consentRequired: true,
      coreServiceAccepted: true,
      lastAction: "accept",
    });
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { Message: "consent down" }));
    await expect(fetchResidentConsentStatus("r1")).rejects.toThrow("consent down");
  });

  it("saves consent and maps errors", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { consentRequired: false, coreServiceAccepted: true }));
    await expect(
      saveResidentConsent("r1", {
        coreService: true,
        marketing: false,
        analytics: false,
        noticeVersion: "n1",
        policyVersion: "p1",
        channel: "Mobile",
      }),
    ).resolves.toMatchObject({ consentRequired: false, coreServiceAccepted: true });
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { message: "bad consent" }));
    await expect(
      saveResidentConsent("r1", {
        coreService: true,
        marketing: false,
        analytics: false,
        noticeVersion: "n1",
        policyVersion: "p1",
        channel: "Mobile",
      }),
    ).rejects.toThrow("bad consent");
  });
});

describe("residentAuthApi", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    clearResidentProfileCache();
  });

  it("loads, caches, and coalesces resident profiles", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        Id: "r1",
        SocietyId: 9,
        SocietyName: "Green",
        FullName: "Asha",
        PhoneNumber: "999",
        TowerWing: "A",
        FlatNumber: "101",
      }),
    );
    const first = await getResidentProfile("r1");
    expect(first).toMatchObject({ id: "r1", societyId: "9", fullName: "Asha" });
    const second = await getResidentProfile("r1");
    expect(second).toBe(first);
    let resolveProfile: (value: Response) => void = () => undefined;
    fetchMock.mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        resolveProfile = resolve;
      }),
    );
    clearResidentProfileCache("r1");
    const pendingA = getResidentProfile("r1");
    const pendingB = getResidentProfile("r1");
    resolveProfile(jsonResponse(200, { id: "r1", societyId: "s1" }));
    await expect(Promise.all([pendingA, pendingB])).resolves.toEqual([
      expect.objectContaining({ id: "r1" }),
      expect.objectContaining({ id: "r1" }),
    ]);

    clearResidentProfileCache("r1");
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { id: "r1", societyId: "s1" }));
    await expect(getResidentProfile("r1")).resolves.toMatchObject({ societyId: "s1" });
  });

  it("throws profile errors", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { Message: "profile down" }));
    await expect(getResidentProfile("r2")).rejects.toThrow("profile down");
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error("bad");
      },
      clone() {
        return this;
      },
    });
    clearResidentProfileCache();
    await expect(getResidentProfile("r3")).rejects.toThrow(/Unable to load resident profile/);
  });

  it("registers residents and maps conflict and validation errors", async () => {
    const request = {
      fullName: "Asha",
      societyId: "s1",
      towerWing: "A",
      flatNumber: "101",
      phoneNumber: "9999999999",
      coreServiceConsent: true as const,
      marketingConsent: false,
      analyticsConsent: false,
      noticeVersion: "n1",
      policyVersion: "p1",
      channel: "Mobile" as const,
    };
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { Id: "new-id" }));
    await expect(registerResident(request)).resolves.toMatchObject({ id: "new-id", fullName: "Asha" });
    fetchMock.mockResolvedValueOnce(jsonResponse(409, {}));
    await expect(registerResident(request)).rejects.toThrow(/already exists/);
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { detail: "bad flat" }));
    await expect(registerResident(request)).rejects.toThrow("bad flat");
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { title: "invalid" }));
    await expect(registerResident(request)).rejects.toThrow("invalid");
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error("bad");
      },
    });
    await expect(registerResident(request)).rejects.toThrow(/could not create/);
  });

  it("requests and verifies OTP with status-specific messages", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { Otp: "123456" }));
    await expect(requestResidentLoginOtp("999")).resolves.toBe("123456");
    fetchMock.mockResolvedValueOnce(jsonResponse(404, {}));
    await expect(requestResidentLoginOtp("999")).rejects.toThrow(/not registered/);
    fetchMock.mockResolvedValueOnce(jsonResponse(429, {}));
    await expect(requestResidentLoginOtp("999")).rejects.toThrow(/Too many/);
    fetchMock.mockResolvedValueOnce(jsonResponse(500, { message: "sms down" }));
    await expect(requestResidentLoginOtp("999")).rejects.toThrow("sms down");

    fetchMock.mockResolvedValueOnce(jsonResponse(410, {}));
    await expect(verifyResidentLoginOtp("999", "000000")).rejects.toThrow(/expired/);
    fetchMock.mockResolvedValueOnce(jsonResponse(400, { Message: "wrong" }));
    await expect(verifyResidentLoginOtp("999", "000000")).rejects.toThrow("wrong");
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { token: "t" }));
    await expect(verifyResidentLoginOtp("999", "123456")).rejects.toThrow(/incomplete/);
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        Token: "t1",
        Resident: { Id: "r1", SocietyId: "s1" },
        FullName: "Asha",
        ConsentRequired: "true",
        PhoneNumber: "999",
        TowerWing: "A",
        FlatNumber: "101",
      }),
    );
    await expect(verifyResidentLoginOtp("999", "123456")).resolves.toMatchObject({
      token: "t1",
      residentId: "r1",
      societyId: "s1",
      consentRequired: true,
    });
  });

  it("logs out without throwing when the server fails", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    await expect(logoutResident()).resolves.toBeUndefined();
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
    await expect(logoutResident()).resolves.toBeUndefined();
    (console.warn as jest.Mock).mockRestore?.();
  });
});

describe("staffAuthApi", () => {
  beforeEach(() => fetchMock.mockReset());

  it("maps a successful staff login and filters empty society ids", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(200, {
        Token: "st",
        UserId: "u1",
        Username: "guard",
        Role: "Staff",
        SocietyIds: ["s1", "00000000-0000-0000-0000-000000000000", "", 2],
        PrimarySocietyId: "00000000-0000-0000-0000-000000000000",
      }),
    );
    await expect(loginStaff("guard", "pw")).resolves.toEqual({
      token: "st",
      userId: "u1",
      username: "guard",
      role: "Staff",
      societyIds: ["s1"],
      primarySocietyId: "s1",
    });
  });

  it("uses fallbacks when optional fields are missing", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { token: "t", userId: "u2" }));
    await expect(loginStaff("typed", "pw")).resolves.toMatchObject({
      username: "typed",
      role: "Staff",
      primarySocietyId: null,
    });
  });

  it("throws login and incomplete-response errors", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { Message: "nope" }));
    await expect(loginStaff("a", "b")).rejects.toThrow("nope");
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => {
        throw new Error("bad");
      },
    });
    await expect(loginStaff("a", "b")).rejects.toThrow(/Invalid username or password/);
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { token: "t" }));
    await expect(loginStaff("a", "b")).rejects.toThrow(/incomplete/);
  });
});
