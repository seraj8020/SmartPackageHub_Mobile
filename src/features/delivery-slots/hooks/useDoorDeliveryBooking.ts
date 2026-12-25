import { useEffect, useMemo, useState } from "react";
import {
  bookDeliverySlot,
  getDeliverySlotAvailability,
} from "@/features/delivery-slots/services/deliverySlotApi";
import type {
  DeliverySlotAvailability,
  DeliverySlotBooking,
  DeliverySlotWindow,
  PreferredDeliveryMethod,
} from "@/features/delivery-slots/models/deliverySlot.types";
import { upsertCachedResidentPackage } from "@/features/package-inbox/services/residentPackageCache";
import type { HubPackage } from "@/shared/services/packageApi";

function toDateOnly(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(base: Date, days: number): Date {
  const next = new Date(base);
  next.setDate(next.getDate() + days);
  return next;
}

function formatDayTab(date: Date, index: number): string {
  if (index === 0) return "Today";
  if (index === 1) return "Tomorrow";
  return date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

function sameInstant(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  const left = Date.parse(a);
  const right = Date.parse(b);
  if (Number.isFinite(left) && Number.isFinite(right)) return left === right;
  return a === b;
}

function sameClockWindow(aStart?: string | null, aEnd?: string | null, window?: DeliverySlotWindow): boolean {
  if (!aStart || !aEnd || !window) return false;
  const bookedStart = Date.parse(aStart);
  const bookedEnd = Date.parse(aEnd);
  const windowStart = Date.parse(window.windowStart);
  const windowEnd = Date.parse(window.windowEnd);
  if (
    Number.isFinite(bookedStart) &&
    Number.isFinite(bookedEnd) &&
    Number.isFinite(windowStart) &&
    Number.isFinite(windowEnd)
  ) {
    const booked = new Date(bookedStart);
    const winStart = new Date(windowStart);
    return (
      booked.getUTCHours() === winStart.getUTCHours() &&
      booked.getUTCMinutes() === winStart.getUTCMinutes() &&
      new Date(bookedEnd).getUTCHours() === new Date(windowEnd).getUTCHours() &&
      new Date(bookedEnd).getUTCMinutes() === new Date(windowEnd).getUTCMinutes()
    );
  }
  return sameInstant(aStart, window.windowStart) && sameInstant(aEnd, window.windowEnd);
}

function isSelectableWindow(window: DeliverySlotWindow): boolean {
  return !window.isFull && !window.isDefaultWindow && !window.isPast;
}

function findBookedWindow(
  windows: DeliverySlotWindow[],
  pkg: HubPackage,
): DeliverySlotWindow | null {
  const byTime = windows.find((window) =>
    sameClockWindow(pkg.deliverySlotWindowStart, pkg.deliverySlotWindowEnd, window),
  );
  if (byTime) return byTime;

  const label = pkg.deliverySlotLabel?.trim().toLowerCase();
  if (!label) return null;
  return windows.find((window) => window.label.trim().toLowerCase() === label) ?? null;
}

function initialDayIndex(
  dayOptions: Array<{ dateOnly: string }>,
  pkg: HubPackage,
): number {
  const start = pkg.deliverySlotWindowStart;
  if (!start) return 0;
  const parsed = Date.parse(start);
  if (!Number.isFinite(parsed)) return 0;
  const dateOnly = toDateOnly(new Date(parsed));
  const index = dayOptions.findIndex((day) => day.dateOnly === dateOnly);
  return index >= 0 ? index : 0;
}

export function useDoorDeliveryBooking(options: {
  pkg: HubPackage;
  residentId: string;
  societyId: string;
}) {
  const { residentId, societyId } = options;
  const selectedPackage = options.pkg;

  const dayOptions = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return [0, 1, 2].map((offset) => {
      const date = addDays(today, offset);
      return {
        date,
        dateOnly: toDateOnly(date),
        label: formatDayTab(date, offset),
      };
    });
  }, []);

  const [deliveryMethod, setDeliveryMethod] = useState<PreferredDeliveryMethod>(() =>
    selectedPackage.preferredDeliveryMethod === "CounterPickup"
      ? "CounterPickup"
      : "DoorDelivery",
  );
  const [selectedDayIndex, setSelectedDayIndex] = useState(() =>
    initialDayIndex(dayOptions, selectedPackage),
  );
  const [availability, setAvailability] = useState<DeliverySlotAvailability | null>(null);
  const [selectedWindow, setSelectedWindow] = useState<DeliverySlotWindow | null>(null);
  const [doorNote, setDoorNote] = useState("");
  const [loadingAvailability, setLoadingAvailability] = useState(false);
  const [booking, setBooking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (deliveryMethod !== "DoorDelivery") {
      setAvailability(null);
      setSelectedWindow(null);
      setLoadingAvailability(false);
      return;
    }

    if (!societyId) {
      setAvailability(null);
      setSelectedWindow(null);
      setLoadingAvailability(false);
      setError("Society session is missing. Sign in again.");
      return;
    }

    let mounted = true;
    const day = dayOptions[selectedDayIndex];
    if (!day) return;
    setLoadingAvailability(true);
    setError(null);
    getDeliverySlotAvailability(societyId, day.dateOnly, selectedPackage.id)
      .then((data) => {
        if (!mounted) return;
        setAvailability(data);
        setSelectedWindow((current) => {
          const bookedDate = selectedPackage.deliverySlotWindowStart
            ? toDateOnly(new Date(Date.parse(selectedPackage.deliverySlotWindowStart)))
            : null;
          const bookedOnThisDay = !bookedDate || bookedDate === day.dateOnly;
          const booked = bookedOnThisDay
            ? findBookedWindow(data.windows, selectedPackage)
            : null;
          // Keep highlighting an existing booking even if that window is now past/full.
          if (booked) return booked;
          if (current) {
            const match = data.windows.find(
              (window) =>
                window.windowStart === current.windowStart &&
                window.windowEnd === current.windowEnd,
            );
            if (match && isSelectableWindow(match)) return match;
          }
          return data.windows.find(isSelectableWindow) ?? null;
        });
      })
      .catch((err: unknown) => {
        if (mounted) {
          setAvailability(null);
          setSelectedWindow(null);
          setError(err instanceof Error ? err.message : "Unable to load slot availability.");
        }
      })
      .finally(() => {
        if (mounted) setLoadingAvailability(false);
      });
    return () => {
      mounted = false;
    };
  }, [dayOptions, selectedDayIndex, societyId, deliveryMethod, selectedPackage]);

  async function submitBooking(): Promise<DeliverySlotBooking | null> {
    if (!residentId || !societyId) {
      setError("Resident session is missing. Sign in again.");
      return null;
    }
    if (deliveryMethod === "DoorDelivery" && !selectedWindow) {
      setError("Select a delivery window for door delivery.");
      return null;
    }
    setBooking(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await bookDeliverySlot({
        societyId,
        residentId,
        packageId: selectedPackage.id,
        preferredDeliveryMethod: deliveryMethod,
        windowStart:
          deliveryMethod === "DoorDelivery" ? selectedWindow?.windowStart : undefined,
        windowEnd: deliveryMethod === "DoorDelivery" ? selectedWindow?.windowEnd : undefined,
        notes: deliveryMethod === "DoorDelivery" ? doorNote.trim() || undefined : undefined,
      });
      if (deliveryMethod === "DoorDelivery") {
        setSuccess(
          result.message?.trim() ||
            `Door delivery saved for ${selectedWindow?.label}.`,
        );
      } else {
        setSuccess("Counter pickup selected. Staff will keep the package at the hub.");
      }
      setDoorNote("");

      // Update inbox cache immediately so the slot label is visible on goBack.
      upsertCachedResidentPackage(residentId, {
        id: selectedPackage.id,
        preferredDeliveryMethod: deliveryMethod,
        deliverySlotStatus:
          deliveryMethod === "DoorDelivery" ? result.status || "booked" : undefined,
        deliverySlotLabel:
          deliveryMethod === "DoorDelivery" ? selectedWindow?.label ?? result.notes : undefined,
        deliverySlotWindowStart:
          deliveryMethod === "DoorDelivery" ? result.windowStart || selectedWindow?.windowStart : undefined,
        deliverySlotWindowEnd:
          deliveryMethod === "DoorDelivery" ? result.windowEnd || selectedWindow?.windowEnd : undefined,
      });

      if (deliveryMethod === "DoorDelivery") {
        const day = dayOptions[selectedDayIndex];
        if (day) {
          const refreshed = await getDeliverySlotAvailability(
            societyId,
            day.dateOnly,
            selectedPackage.id,
          );
          setAvailability(refreshed);
        }
      }
      return result;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unable to save delivery preference.");
      return null;
    } finally {
      setBooking(false);
    }
  }

  const remainingRescheduleAttempts = availability?.remainingRescheduleAttempts;
  const maxRescheduleAttempts = availability?.maxRescheduleAttempts ?? 3;
  const rescheduleLimitReached =
    deliveryMethod === "DoorDelivery" &&
    remainingRescheduleAttempts != null &&
    remainingRescheduleAttempts <= 0 &&
    !sameClockWindow(
      selectedPackage.deliverySlotWindowStart,
      selectedPackage.deliverySlotWindowEnd,
      selectedWindow ?? undefined,
    );

  const canSubmit =
    deliveryMethod === "CounterPickup" ||
    (deliveryMethod === "DoorDelivery" &&
      Boolean(selectedWindow) &&
      isSelectableWindow(selectedWindow!) &&
      !rescheduleLimitReached);

  return {
    selectedPackage,
    deliveryMethod,
    setDeliveryMethod,
    dayOptions,
    selectedDayIndex,
    setSelectedDayIndex,
    availability,
    selectedWindow,
    setSelectedWindow,
    doorNote,
    setDoorNote,
    loadingAvailability,
    booking,
    error,
    success,
    canSubmit,
    remainingRescheduleAttempts,
    maxRescheduleAttempts,
    rescheduleLimitReached,
    submitBooking,
  };
}
