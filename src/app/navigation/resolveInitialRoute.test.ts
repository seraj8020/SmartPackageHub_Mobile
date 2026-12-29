import "@/test/nativeMocks";
import { resolveInitialRoute } from "@/app/navigation/resolveInitialRoute";
import { stubFetch } from "@/test/testUtils";

jest.mock("@/shared/services/tokenStorage", () => ({
  tokenStorage: {
    getToken: jest.fn(),
    removeToken: jest.fn(async () => undefined),
  },
}));

jest.mock("@/features/authentication/services/sessionStorage", () => ({
  getStaffSession: jest.fn(),
  getResidentSession: jest.fn(),
  clearStaffSession: jest.fn(async () => undefined),
  clearResidentSession: jest.fn(async () => undefined),
}));

const tokenApi = jest.requireMock("@/shared/services/tokenStorage");
const sessionApi = jest.requireMock("@/features/authentication/services/sessionStorage");

describe("resolveInitialRoute", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.EXPO_PUBLIC_APP_VARIANT;
    delete process.env.APP_VARIANT;
  });

  it("returns Launch when there is no token", async () => {
    tokenApi.tokenStorage.getToken.mockResolvedValue(null);
    await expect(resolveInitialRoute()).resolves.toBe("Launch");
  });

  it("returns StaffApp when the staff session probe succeeds", async () => {
    tokenApi.tokenStorage.getToken.mockResolvedValue("tok");
    sessionApi.getStaffSession.mockResolvedValue({ userId: "s1" });
    stubFetch(async () => ({ ok: true, status: 200, json: async () => ({}) }) as Response);
    await expect(resolveInitialRoute()).resolves.toBe("StaffApp");
  });

  it("clears an expired staff session on 401", async () => {
    tokenApi.tokenStorage.getToken.mockResolvedValue("tok");
    sessionApi.getStaffSession.mockResolvedValue({ userId: "s1" });
    stubFetch(async () => ({ ok: false, status: 401, json: async () => ({}) }) as Response);
    await expect(resolveInitialRoute()).resolves.toBe("Launch");
    expect(sessionApi.clearStaffSession).toHaveBeenCalled();
  });

  it("returns ResidentApp when staff is absent and resident probe succeeds", async () => {
    tokenApi.tokenStorage.getToken.mockResolvedValue("tok");
    sessionApi.getStaffSession.mockResolvedValue(null);
    sessionApi.getResidentSession.mockResolvedValue({ residentId: "r1" });
    stubFetch(async () => ({ ok: true, status: 200, json: async () => ({}) }) as Response);
    await expect(resolveInitialRoute()).resolves.toBe("ResidentApp");
  });

  it("keeps the session on a network error", async () => {
    tokenApi.tokenStorage.getToken.mockResolvedValue("tok");
    sessionApi.getStaffSession.mockResolvedValue({ userId: "s1" });
    stubFetch(async () => {
      throw new Error("offline");
    });
    await expect(resolveInitialRoute()).resolves.toBe("StaffApp");
  });

  it("clears the token when no local session exists", async () => {
    tokenApi.tokenStorage.getToken.mockResolvedValue("tok");
    sessionApi.getStaffSession.mockResolvedValue(null);
    sessionApi.getResidentSession.mockResolvedValue(null);
    await expect(resolveInitialRoute()).resolves.toBe("Launch");
    expect(tokenApi.tokenStorage.removeToken).toHaveBeenCalled();
  });

  it("ignores a staff session in the resident app", async () => {
    process.env.EXPO_PUBLIC_APP_VARIANT = "resident";
    tokenApi.tokenStorage.getToken.mockResolvedValue("tok");
    sessionApi.getStaffSession.mockResolvedValue({ userId: "s1" });
    sessionApi.getResidentSession.mockResolvedValue(null);
    await expect(resolveInitialRoute()).resolves.toBe("Launch");
    expect(sessionApi.getStaffSession).not.toHaveBeenCalled();
    delete process.env.EXPO_PUBLIC_APP_VARIANT;
  });

  it("opens StaffApp in the staff app and ignores a resident session", async () => {
    process.env.EXPO_PUBLIC_APP_VARIANT = "staff";
    tokenApi.tokenStorage.getToken.mockResolvedValue("tok");
    sessionApi.getStaffSession.mockResolvedValue({ userId: "s1" });
    stubFetch(async () => ({ ok: true, status: 200, json: async () => ({}) }) as Response);
    await expect(resolveInitialRoute()).resolves.toBe("StaffApp");

    sessionApi.getStaffSession.mockResolvedValue(null);
    sessionApi.getResidentSession.mockResolvedValue({ residentId: "r1" });
    await expect(resolveInitialRoute()).resolves.toBe("Launch");
    expect(sessionApi.getResidentSession).not.toHaveBeenCalled();
    delete process.env.EXPO_PUBLIC_APP_VARIANT;
  });
});
