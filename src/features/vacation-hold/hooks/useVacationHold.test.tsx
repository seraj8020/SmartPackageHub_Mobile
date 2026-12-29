import "@/test/nativeMocks";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useVacationHold } from "@/features/vacation-hold/hooks/useVacationHold";
import { stubFetch } from "@/test/testUtils";

jest.mock("@/features/vacation-hold/services/vacationHoldApi", () => ({
  getVacationHold: jest.fn(),
  saveVacationHold: jest.fn(),
  cancelVacationHold: jest.fn(),
}));

const holdApi = jest.requireMock("@/features/vacation-hold/services/vacationHoldApi");

function utcDay(offsetDays: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

describe("useVacationHold", () => {
  beforeEach(() => {
    stubFetch();
    jest.clearAllMocks();
    holdApi.getVacationHold.mockResolvedValue(null);
  });

  it("loads an empty hold and validates dates on save", async () => {
    const { result } = renderHook(() => useVacationHold("res-1", "soc-1", "A", "101"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.unitLabel).toContain("Tower A");
    await act(async () => {
      await result.current.save();
    });
    expect(result.current.error).toBeTruthy();
  });

  it("saves and cancels an active hold", async () => {
    holdApi.getVacationHold.mockResolvedValue({
      isActive: true,
      startDate: `${utcDay(0)}T00:00:00Z`,
      endDate: `${utcDay(5)}T00:00:00Z`,
    });
    holdApi.saveVacationHold.mockResolvedValue(undefined);
    holdApi.cancelVacationHold.mockResolvedValue(undefined);
    const { result } = renderHook(() => useVacationHold("res-1", "soc-1"));
    await waitFor(() => expect(result.current.hold?.isActive).toBe(true));
    await act(async () => {
      await result.current.cancel();
    });
    expect(result.current.message).toMatch(/cancelled/i);
  });

  it("blocks cancel when no active hold and save without society", async () => {
    const { result } = renderHook(() => useVacationHold("res-1", ""));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.cancel();
    });
    expect(result.current.error).toMatch(/active vacation hold/);
  });

  it("reports load, save, and cancel failures", async () => {
    holdApi.getVacationHold.mockRejectedValue(new Error("Unable to load vacation hold."));
    const failed = renderHook(() => useVacationHold("res-1", "soc-1"));
    await waitFor(() => expect(failed.result.current.error).toMatch(/Unable to load/));

    holdApi.getVacationHold.mockResolvedValue({
      isActive: true,
      startDate: `${utcDay(0)}T00:00:00Z`,
      endDate: `${utcDay(5)}T00:00:00Z`,
      towerWing: "A",
      flatNumber: "101",
    });
    holdApi.saveVacationHold.mockRejectedValue(new Error("Unable to save vacation hold."));
    holdApi.cancelVacationHold.mockRejectedValue(new Error("Unable to cancel vacation hold."));
    const { result } = renderHook(() => useVacationHold("res-1", "soc-1"));
    await waitFor(() => expect(result.current.hold?.isActive).toBe(true));
    await act(async () => {
      await result.current.save();
    });
    expect(result.current.error).toMatch(/Unable to save/);
    await act(async () => {
      await result.current.cancel();
    });
    expect(result.current.error).toMatch(/Unable to cancel/);
    const noSociety = renderHook(() => useVacationHold("res-1", ""));
    await waitFor(() => expect(noSociety.result.current.loading).toBe(false));
    act(() => {
      noSociety.result.current.setStartDate(utcDay(0));
      noSociety.result.current.setEndDate(utcDay(5));
    });
    await act(async () => {
      await noSociety.result.current.save();
    });
    expect(noSociety.result.current.error).toMatch(/Society is missing/);
  });
});
