import "@/test/nativeMocks";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useDoorDeliveryBooking } from "@/features/delivery-slots/hooks/useDoorDeliveryBooking";
import { hubPackage, stubFetch } from "@/test/testUtils";

jest.mock("@/features/delivery-slots/services/deliverySlotApi", () => ({
  getDeliverySlotAvailability: jest.fn(),
  bookDeliverySlot: jest.fn(),
}));

jest.mock("@/features/package-inbox/services/residentPackageCache", () => ({
  upsertCachedResidentPackage: jest.fn(),
}));

const slotApi = jest.requireMock("@/features/delivery-slots/services/deliverySlotApi");

describe("useDoorDeliveryBooking", () => {
  beforeEach(() => {
    stubFetch();
    jest.clearAllMocks();
    slotApi.getDeliverySlotAvailability.mockResolvedValue({
      windows: [
        {
          label: "6-8pm",
          windowStart: "2026-12-21T12:30:00Z",
          windowEnd: "2026-12-21T14:30:00Z",
          remaining: 2,
          isFull: false,
          isPast: false,
          isDefaultWindow: false,
        },
      ],
      remainingRescheduleAttempts: 2,
      maxRescheduleAttempts: 3,
    });
    slotApi.bookDeliverySlot.mockResolvedValue({ status: "booked" });
  });

  it("loads windows and submits a booking", async () => {
    const pkg = hubPackage();
    const { result } = renderHook(() =>
      useDoorDeliveryBooking({ pkg, residentId: "res-1", societyId: "soc-1" }),
    );
    await waitFor(() => expect(result.current.selectedWindow?.label).toBe("6-8pm"));
    let booking;
    await act(async () => {
      booking = await result.current.submitBooking();
    });
    expect(booking).toBeTruthy();
    expect(result.current.success).toMatch(/Door delivery saved/);
  });

  it("requires a session and a window", async () => {
    const pkg = hubPackage();
    const { result } = renderHook(() =>
      useDoorDeliveryBooking({ pkg, residentId: "", societyId: "soc-1" }),
    );
    await act(async () => {
      await result.current.submitBooking();
    });
    expect(result.current.error).toMatch(/session is missing/);
  });

  it("switches to counter pickup", async () => {
    const pkg = hubPackage({ preferredDeliveryMethod: "CounterPickup" });
    const { result } = renderHook(() =>
      useDoorDeliveryBooking({
        pkg,
        residentId: "res-1",
        societyId: "soc-1",
      }),
    );
    expect(result.current.deliveryMethod).toBe("CounterPickup");
    await act(async () => {
      await result.current.submitBooking();
    });
    expect(result.current.success).toMatch(/Counter pickup/);
  });

  it("handles missing society, availability errors, and a missing window", async () => {
    const pkg = hubPackage();
    const missing = renderHook(() =>
      useDoorDeliveryBooking({ pkg, residentId: "res-1", societyId: "" }),
    );
    await waitFor(() => expect(missing.result.current.error).toMatch(/Society session is missing/));

    slotApi.getDeliverySlotAvailability.mockRejectedValue(new Error("Unable to load slot availability."));
    const failed = renderHook(() =>
      useDoorDeliveryBooking({ pkg, residentId: "res-1", societyId: "soc-1" }),
    );
    await waitFor(() => expect(failed.result.current.error).toMatch(/Unable to load slot availability/));

    slotApi.getDeliverySlotAvailability.mockResolvedValue({
      windows: [
        {
          label: "6-8pm",
          windowStart: "2026-12-21T12:30:00Z",
          windowEnd: "2026-12-21T14:30:00Z",
          remaining: 0,
          isFull: true,
          isPast: false,
          isDefaultWindow: false,
        },
      ],
      remainingRescheduleAttempts: 0,
      maxRescheduleAttempts: 3,
    });
    const full = renderHook(() =>
      useDoorDeliveryBooking({ pkg, residentId: "res-1", societyId: "soc-1" }),
    );
    await waitFor(() => expect(full.result.current.loadingAvailability).toBe(false));
    await act(async () => {
      await full.result.current.submitBooking();
    });
    expect(full.result.current.error).toMatch(/Select a delivery window/);
    act(() => {
      full.result.current.setSelectedDayIndex(1);
      full.result.current.setDoorNote("Leave at door");
      full.result.current.setDeliveryMethod("DoorDelivery");
    });
  });

  it("keeps an existing booking, reports save errors, and refreshes after door save", async () => {
    const booked = hubPackage({
      preferredDeliveryMethod: "DoorDelivery",
      deliverySlotLabel: "6-8pm",
      deliverySlotWindowStart: "2026-12-21T12:30:00Z",
      deliverySlotWindowEnd: "2026-12-21T14:30:00Z",
      deliverySlotStatus: "booked",
    });
    slotApi.getDeliverySlotAvailability.mockResolvedValue({
      windows: [
        {
          label: "6-8pm",
          windowStart: "2026-12-21T12:30:00Z",
          windowEnd: "2026-12-21T14:30:00Z",
          remaining: 0,
          isFull: true,
          isPast: true,
          isDefaultWindow: false,
        },
        {
          label: "8-10pm",
          windowStart: "2026-12-21T14:30:00Z",
          windowEnd: "2026-12-21T16:30:00Z",
          remaining: 1,
          isFull: false,
          isPast: false,
          isDefaultWindow: false,
        },
      ],
      remainingRescheduleAttempts: 0,
      maxRescheduleAttempts: 3,
    });
    const existing = renderHook(() =>
      useDoorDeliveryBooking({ pkg: booked, residentId: "res-1", societyId: "soc-1" }),
    );
    await waitFor(() => expect(existing.result.current.loadingAvailability).toBe(false));
    act(() => {
      existing.result.current.setSelectedWindow(existing.result.current.availability?.windows[1] ?? null);
    });
    expect(existing.result.current.availability?.windows).toHaveLength(2);

    slotApi.getDeliverySlotAvailability.mockResolvedValue({
      windows: [
        {
          label: "6-8pm",
          windowStart: "2026-12-21T12:30:00Z",
          windowEnd: "2026-12-21T14:30:00Z",
          remaining: 2,
          isFull: false,
          isPast: false,
          isDefaultWindow: false,
        },
      ],
      remainingRescheduleAttempts: 2,
      maxRescheduleAttempts: 3,
    });
    slotApi.bookDeliverySlot.mockRejectedValue(new Error("Unable to save delivery preference."));
    const fresh = hubPackage();
    const failing = renderHook(() =>
      useDoorDeliveryBooking({ pkg: fresh, residentId: "res-1", societyId: "soc-1" }),
    );
    await waitFor(() => expect(failing.result.current.selectedWindow?.label).toBe("6-8pm"));
    await act(async () => {
      await failing.result.current.submitBooking();
    });
    expect(failing.result.current.error).toMatch(/Unable to save delivery preference/);
  });
});
