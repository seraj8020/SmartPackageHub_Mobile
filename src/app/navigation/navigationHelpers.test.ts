const fetchMock = jest.fn();
globalThis.fetch = fetchMock as unknown as typeof fetch;

const mockGetToken = jest.fn();
const mockRemoveToken = jest.fn(async () => undefined);
const mockGetStaff = jest.fn();
const mockGetResident = jest.fn();
const mockClearStaff = jest.fn(async () => undefined);
const mockClearResident = jest.fn(async () => undefined);

jest.mock("@/shared/services/tokenStorage", () => ({
  tokenStorage: {
    getToken: (...args: unknown[]) => mockGetToken(...args),
    removeToken: (...args: unknown[]) => mockRemoveToken(...args),
  },
}));

jest.mock("@/features/authentication/services/sessionStorage", () => ({
  getStaffSession: (...args: unknown[]) => mockGetStaff(...args),
  getResidentSession: (...args: unknown[]) => mockGetResident(...args),
  clearStaffSession: (...args: unknown[]) => mockClearStaff(...args),
  clearResidentSession: (...args: unknown[]) => mockClearResident(...args),
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 12, left: 0 }),
}));

import { CommonActions } from "@react-navigation/native";
import { Dimensions, Platform } from "react-native";
import { renderHook } from "@testing-library/react-native";
import { resetToRoot } from "@/app/navigation/navigationHelpers";
import { resolveInitialRoute } from "@/app/navigation/resolveInitialRoute";
import { useTabBarBottomInset } from "@/app/navigation/useTabBarBottomInset";

function jsonResponse(status: number): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({}),
    clone() {
      return this;
    },
  } as unknown as Response;
}

describe("navigationHelpers", () => {
  it("resets to a root stack screen", () => {
    const navigation = { dispatch: jest.fn() };
    resetToRoot(navigation, "Launch");
    expect(navigation.dispatch).toHaveBeenCalledWith(
      CommonActions.reset({
        index: 0,
        routes: [{ name: "Launch" }],
      }),
    );
  });
});

describe("resolveInitialRoute", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    mockGetToken.mockReset();
    mockRemoveToken.mockClear();
    mockGetStaff.mockReset();
    mockGetResident.mockReset();
    mockClearStaff.mockClear();
    mockClearResident.mockClear();
  });

  it("returns Launch when signed out", async () => {
    mockGetToken.mockResolvedValue(null);
    await expect(resolveInitialRoute()).resolves.toBe("Launch");
  });

  it("keeps a live staff session and signs out on 401", async () => {
    mockGetToken.mockResolvedValue("tok");
    mockGetStaff.mockResolvedValue({ userId: "u1" });
    fetchMock.mockResolvedValueOnce(jsonResponse(200));
    await expect(resolveInitialRoute()).resolves.toBe("StaffApp");

    fetchMock.mockResolvedValueOnce(jsonResponse(401));
    await expect(resolveInitialRoute()).resolves.toBe("Launch");
    expect(mockClearStaff).toHaveBeenCalled();
    expect(mockRemoveToken).toHaveBeenCalled();
  });

  it("keeps staff signed in when the probe fails due to network", async () => {
    mockGetToken.mockResolvedValue("tok");
    mockGetStaff.mockResolvedValue({ userId: "u1" });
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    await expect(resolveInitialRoute()).resolves.toBe("StaffApp");
  });

  it("resolves resident sessions and clears orphan tokens", async () => {
    mockGetToken.mockResolvedValue("tok");
    mockGetStaff.mockResolvedValue(null);
    mockGetResident.mockResolvedValue({ residentId: "r1" });
    fetchMock.mockResolvedValueOnce(jsonResponse(200));
    await expect(resolveInitialRoute()).resolves.toBe("ResidentApp");

    fetchMock.mockResolvedValueOnce(jsonResponse(401));
    await expect(resolveInitialRoute()).resolves.toBe("Launch");
    expect(mockClearResident).toHaveBeenCalled();

    fetchMock.mockRejectedValueOnce(new Error("offline"));
    await expect(resolveInitialRoute()).resolves.toBe("ResidentApp");

    mockGetResident.mockResolvedValue(null);
    await expect(resolveInitialRoute()).resolves.toBe("Launch");
    expect(mockRemoveToken).toHaveBeenCalled();
  });
});

describe("useTabBarBottomInset", () => {
  const originalOs = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, "OS", { configurable: true, value: originalOs });
  });

  it("returns the safe-area inset on iOS", () => {
    Object.defineProperty(Platform, "OS", { configurable: true, value: "ios" });
    const { result } = renderHook(() => useTabBarBottomInset());
    expect(result.current).toBe(12);
  });

  it("floors Android inset when the system bar gap is small", () => {
    Object.defineProperty(Platform, "OS", { configurable: true, value: "android" });
    jest.spyOn(Dimensions, "get").mockImplementation((dim) =>
      dim === "screen" ? { width: 400, height: 800, scale: 2, fontScale: 2 } : { width: 400, height: 790, scale: 2, fontScale: 2 },
    );
    const { result } = renderHook(() => useTabBarBottomInset());
    expect(result.current).toBe(48);
    (Dimensions.get as jest.Mock).mockRestore?.();
  });
});
