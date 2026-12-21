import "@/test/nativeMocks";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useStaffReceive } from "@/features/package-inbox/hooks/useStaffReceive";
import { hubPackage, stubFetch } from "@/test/testUtils";

jest.mock("@react-navigation/native", () => ({
  useIsFocused: () => true,
}));

jest.mock("@/shared/services/packageApi", () => ({
  getSocietyPackages: jest.fn(),
  dispatchPackage: jest.fn(),
}));

jest.mock("@/features/package-inbox/services/arrivalPhotoHeaders", () => ({
  staffArrivalThumbUrl: jest.fn(() => null),
  warmArrivalThumbs: jest.fn(async () => ({})),
}));

jest.mock("@/features/package-inbox/services/staffPackageCache", () => ({
  STAFF_PACKAGES_CACHE_TTL_MS: 60_000,
  getCachedStaffPackages: jest.fn(() => null),
  isStaffPackagesCacheFresh: jest.fn(() => false),
  setCachedStaffPackages: jest.fn(),
  subscribeToStaffPackages: jest.fn(() => jest.fn()),
  updateCachedStaffPackage: jest.fn(),
}));

jest.mock("@/features/package-handover/services/handoverPackageCache", () => ({
  upsertCachedDispatchedPackage: jest.fn(),
}));

const packageApi = jest.requireMock("@/shared/services/packageApi");
const cache = jest.requireMock("@/features/package-inbox/services/staffPackageCache");

describe("useStaffReceive", () => {
  beforeEach(() => {
    stubFetch();
    jest.clearAllMocks();
    packageApi.getSocietyPackages.mockResolvedValue([hubPackage({ status: "Received" })]);
  });

  it("loads packages and reports a missing society", async () => {
    const { result } = renderHook(() => useStaffReceive("soc-1"));
    await waitFor(() => expect(result.current.hubPackages).toHaveLength(1));
    const missing = renderHook(() => useStaffReceive(""));
    await waitFor(() => expect(missing.result.current.packageLoadError).toMatch(/Society session/));
  });

  it("dispatches and marks shelved", async () => {
    packageApi.dispatchPackage.mockResolvedValue({ success: true });
    cache.getCachedStaffPackages.mockReturnValue([hubPackage({ status: "Shelved" })]);
    const { result } = renderHook(() => useStaffReceive("soc-1"));
    await waitFor(() => expect(result.current.hubPackages.length).toBeGreaterThan(0));
    await act(async () => {
      await result.current.dispatch(hubPackage({ status: "Shelved" }));
    });
    act(() => {
      result.current.markShelved(hubPackage(), "A-1-1", false);
    });
    packageApi.dispatchPackage.mockResolvedValue({ success: false, message: "nope" });
    await act(async () => {
      await result.current.dispatch(hubPackage());
    });
    expect(result.current.errors["pkg-1"]).toBeTruthy();
  });

  it("uses a fresh cache and reports load errors", async () => {
    cache.getCachedStaffPackages.mockReturnValue([hubPackage({ status: "Received" })]);
    cache.isStaffPackagesCacheFresh.mockReturnValue(true);
    const cached = renderHook(() => useStaffReceive("soc-1"));
    await waitFor(() => expect(cached.result.current.hubPackages).toHaveLength(1));
    cache.getCachedStaffPackages.mockReturnValue(null);
    cache.isStaffPackagesCacheFresh.mockReturnValue(false);
    packageApi.getSocietyPackages.mockRejectedValue(new Error("Unable to load packages"));
    const failed = renderHook(() => useStaffReceive("soc-1"));
    await waitFor(() => expect(failed.result.current.packageLoadError).toBeTruthy());
    packageApi.dispatchPackage.mockRejectedValue(new Error("dispatch failed"));
    await act(async () => {
      await failed.result.current.dispatch(hubPackage());
    });
  });
});
