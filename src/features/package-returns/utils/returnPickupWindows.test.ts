import {
  buildFallbackPickupWindows,
  buildReturnPickupDayOptions,
  formatReturnPickupWindowDisplay,
  toReturnPickupWindow,
} from "@/features/package-returns/utils/returnPickupWindows";

describe("returnPickupWindows", () => {
  it("builds 3 day options and marks past windows on Today as unavailable", () => {
    const now = new Date(2026, 11, 26, 13, 30, 0); // 26 Dec 2026, 1:30 PM local
    const days = buildReturnPickupDayOptions(now);
    expect(days.map((d) => d.tabLabel)).toEqual(["Today", "Tomorrow", "Mon, 28 Dec"]);
    expect(days[0].dateOnly).toBe("2026-12-26");
    expect(days[1].dateOnly).toBe("2026-12-27");

    const todaySlots = buildFallbackPickupWindows(days[0].dateOnly, now);
    expect(todaySlots.map((s) => s.isPast)).toEqual([true, true, false, false]);

    const tomorrowSlots = buildFallbackPickupWindows(days[1].dateOnly, now);
    expect(tomorrowSlots.every((s) => !s.isPast)).toBe(true);

    const picked = toReturnPickupWindow(days[1], tomorrowSlots[0]);
    expect(picked).toEqual({
      windowStart: "2026-12-27T09:00:00.000Z",
      windowEnd: "2026-12-27T12:00:00.000Z",
      label: "27 Dec, 9 AM - 12 PM",
    });
  });

  it("formats stored pickup windows relative to Today, Tomorrow, or calendar date", () => {
    const now = new Date(2026, 11, 26, 10, 0, 0);
    expect(
      formatReturnPickupWindowDisplay(
        {
          pickupWindowStartUtc: "2026-12-26T15:00:00Z",
          pickupWindowEndUtc: "2026-12-26T18:00:00Z",
          pickupWindowLabel: "26 Dec, 3 PM - 6 PM",
        },
        now,
      ),
    ).toBe("Today · 3 PM – 6 PM");

    expect(
      formatReturnPickupWindowDisplay(
        {
          pickupWindowStartUtc: "2026-12-27T09:00:00Z",
          pickupWindowEndUtc: "2026-12-27T12:00:00Z",
          pickupWindowLabel: "27 Dec, 9 AM - 12 PM",
        },
        now,
      ),
    ).toBe("Tomorrow · 9 AM – 12 PM");

    expect(
      formatReturnPickupWindowDisplay(
        {
          pickupWindowStartUtc: "2026-12-29T18:00:00Z",
          pickupWindowEndUtc: "2026-12-29T21:00:00Z",
        },
        now,
      ),
    ).toBe("29 Dec · 6 PM – 9 PM");

    expect(formatReturnPickupWindowDisplay({ pickupWindowLabel: "Custom slot" }, now)).toBe("Custom slot");
    expect(formatReturnPickupWindowDisplay({}, now)).toBeNull();
  });
});
