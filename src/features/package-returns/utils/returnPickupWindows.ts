import type { DeliverySlotWindow } from "@/features/delivery-slots/models/deliverySlot.types";
import type { ReturnPickupWindow } from "@/features/package-returns/models/packageReturn.types";

export type ReturnPickupDayOption = {
  date: Date;
  dateOnly: string;
  tabLabel: string;
  shortDateLabel: string;
};

export type ReturnPickupSlotOption = {
  windowStart: string;
  windowEnd: string;
  slotLabel: string;
  displayRange: string;
  isPast: boolean;
};

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const BUILT_IN_WINDOWS: Array<{ startHour: number; endHour: number; label: string }> = [
  { startHour: 9, endHour: 12, label: "9-12" },
  { startHour: 12, endHour: 15, label: "12-3" },
  { startHour: 15, endHour: 18, label: "3-6" },
  { startHour: 18, endHour: 21, label: "6-9" },
];

export function toLocalDateOnly(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatShortDate(date: Date): string {
  return `${String(date.getDate()).padStart(2, "0")} ${SHORT_MONTHS[date.getMonth()]}`;
}

export function buildReturnPickupDayOptions(now: Date = new Date()): ReturnPickupDayOption[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return [0, 1, 2].map((offset) => {
    const date = new Date(today);
    date.setDate(today.getDate() + offset);
    const shortDateLabel = formatShortDate(date);
    const tabLabel =
      offset === 0
        ? "Today"
        : offset === 1
          ? "Tomorrow"
          : `${SHORT_DAYS[date.getDay()]}, ${date.getDate()} ${SHORT_MONTHS[date.getMonth()]}`;
    return {
      date,
      dateOnly: toLocalDateOnly(date),
      tabLabel,
      shortDateLabel,
    };
  });
}

function formatHourClock(hour: number, minute: number): string {
  const period = hour >= 12 ? "PM" : "AM";
  const twelveHour = hour % 12 || 12;
  return minute === 0
    ? `${twelveHour} ${period}`
    : `${twelveHour}:${String(minute).padStart(2, "0")} ${period}`;
}

export function formatClockRangeFromIso(windowStart: string, windowEnd: string, fallbackLabel?: string): string {
  const startMs = Date.parse(windowStart);
  const endMs = Date.parse(windowEnd);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    return fallbackLabel || "";
  }
  const start = new Date(startMs);
  const end = new Date(endMs);
  return `${formatHourClock(start.getUTCHours(), start.getUTCMinutes())} – ${formatHourClock(
    end.getUTCHours(),
    end.getUTCMinutes(),
  )}`;
}

export function buildFallbackPickupWindows(dateOnly: string, now: Date = new Date()): ReturnPickupSlotOption[] {
  const todayDateOnly = toLocalDateOnly(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  return BUILT_IN_WINDOWS.map(({ startHour, endHour, label }) => {
    const startH = String(startHour).padStart(2, "0");
    const endH = String(endHour).padStart(2, "0");
    const windowStart = `${dateOnly}T${startH}:00:00.000Z`;
    const windowEnd = `${dateOnly}T${endH}:00:00.000Z`;
    const isPast =
      dateOnly < todayDateOnly || (dateOnly === todayDateOnly && startHour * 60 <= nowMinutes);
    return {
      windowStart,
      windowEnd,
      slotLabel: label,
      displayRange: formatClockRangeFromIso(windowStart, windowEnd, label),
      isPast,
    };
  });
}

export function mapAvailabilityToReturnPickupWindows(
  windows: DeliverySlotWindow[],
): ReturnPickupSlotOption[] {
  return windows.map((window) => ({
    windowStart: window.windowStart,
    windowEnd: window.windowEnd,
    slotLabel: window.label,
    displayRange: formatClockRangeFromIso(window.windowStart, window.windowEnd, window.label),
    isPast: Boolean(window.isPast),
  }));
}

export function toReturnPickupWindow(
  day: ReturnPickupDayOption,
  slot: ReturnPickupSlotOption,
): ReturnPickupWindow {
  return {
    windowStart: slot.windowStart,
    windowEnd: slot.windowEnd,
    label: `${day.shortDateLabel}, ${slot.displayRange.replace("–", "-")}`,
  };
}

export function formatReturnPickupWindowDisplay(
  input: {
    pickupWindowStartUtc?: string | null;
    pickupWindowEndUtc?: string | null;
    pickupWindowLabel?: string | null;
  },
  now: Date = new Date(),
): string | null {
  const startRaw = input.pickupWindowStartUtc?.trim();
  const endRaw = input.pickupWindowEndUtc?.trim();
  const storedLabel = input.pickupWindowLabel?.trim();

  if (startRaw && endRaw) {
    const startMs = Date.parse(startRaw);
    const endMs = Date.parse(endRaw);
    if (Number.isFinite(startMs) && Number.isFinite(endMs)) {
      const start = new Date(startMs);
      const startDateOnly = `${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(
        2,
        "0",
      )}-${String(start.getUTCDate()).padStart(2, "0")}`;
      const todayDateOnly = toLocalDateOnly(now);
      const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      const tomorrowDateOnly = toLocalDateOnly(tomorrow);

      const dayPrefix =
        startDateOnly === todayDateOnly
          ? "Today"
          : startDateOnly === tomorrowDateOnly
            ? "Tomorrow"
            : `${String(start.getUTCDate()).padStart(2, "0")} ${SHORT_MONTHS[start.getUTCMonth()]}`;
      const range = formatClockRangeFromIso(startRaw, endRaw);
      return `${dayPrefix} · ${range}`;
    }
  }

  return storedLabel || null;
}
