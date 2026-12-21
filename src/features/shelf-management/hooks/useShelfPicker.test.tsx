import "@/test/nativeMocks";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useShelfPicker } from "@/features/shelf-management/hooks/useShelfPicker";
import { stubFetch } from "@/test/testUtils";

jest.mock("@/features/shelf-management/services/shelfInventoryApi", () => ({
  fetchShelfInventory: jest.fn(),
  clearShelfInventoryCache: jest.fn(),
}));

const shelfApi = jest.requireMock("@/features/shelf-management/services/shelfInventoryApi");

describe("useShelfPicker", () => {
  beforeEach(() => {
    stubFetch();
    jest.clearAllMocks();
    shelfApi.fetchShelfInventory.mockResolvedValue([
      {
        id: "s1",
        code: "A-1-1",
        towerOrWing: "A",
        capacity: 2,
        packageCount: 0,
        isFull: false,
        isColdStorage: false,
        isReturnShelf: false,
        packages: [],
      },
      {
        id: "s2",
        code: "C-1-1",
        capacity: 2,
        packageCount: 0,
        isFull: false,
        isColdStorage: true,
        isReturnShelf: false,
        packages: [],
      },
      {
        id: "s3",
        code: "R-1-1",
        capacity: 2,
        packageCount: 0,
        isFull: false,
        isColdStorage: false,
        isReturnShelf: true,
        packages: [],
      },
    ]);
  });

  it("loads intake shelves and filters by storage and tower", async () => {
    const { result } = renderHook(() => useShelfPicker("soc-1"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.visible.some((item) => item.code === "A-1-1")).toBe(true);
    act(() => {
      result.current.preferStorage(true);
      result.current.preferTower("A");
    });
    expect(result.current.storageFilter).toBe("cold");
    expect(result.current.findOption("A-1-1")?.code).toBe("A-1-1");
    act(() => {
      result.current.markAssigned("A-1-1");
      result.current.refresh();
      result.current.reload();
    });
    expect(result.current.optionsForPackage("A", false).length).toBeGreaterThan(0);
  });

  it("handles empty society and load errors", async () => {
    const empty = renderHook(() => useShelfPicker(""));
    await waitFor(() => expect(empty.result.current.loading).toBe(false));
    shelfApi.fetchShelfInventory.mockRejectedValue(new Error("Unable to load shelves"));
    const failed = renderHook(() => useShelfPicker("soc-1", "return"));
    await waitFor(() => expect(failed.result.current.error).toBe("Unable to load shelves"));
  });
});
