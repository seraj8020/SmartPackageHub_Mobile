import {
  formatOverdueBadgeDuration,
  formatOverdueWaitingDuration,
  getPackageOverdueInfo,
} from "@/features/package-inbox/utils/residentPackageStatus";

describe("getPackageOverdueInfo", () => {
  it("shows overdue only for shelved packages past the shelf-time threshold", () => {
    const now = Date.now();
    const overdue = getPackageOverdueInfo({
      status: "Shelved",
      receivedAt: new Date(now - 50 * 60 * 60 * 1000).toISOString(),
      shelfAssignedAtUtc: new Date(now - 48 * 60 * 60 * 1000).toISOString(),
    });
    expect(overdue.isOverdue).toBe(true);
    expect(overdue.overdueDays).toBe(2);

    const fresh = getPackageOverdueInfo({
      status: "Shelved",
      receivedAt: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
      shelfAssignedAtUtc: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
    });
    expect(fresh.isOverdue).toBe(false);

    expect(getPackageOverdueInfo({ status: "Dispatched", receivedAt: new Date(now - 72 * 60 * 60 * 1000).toISOString() }).isOverdue).toBe(false);
    expect(getPackageOverdueInfo({ status: "Delivered", receivedAt: new Date(now - 72 * 60 * 60 * 1000).toISOString() }).isOverdue).toBe(false);
    expect(getPackageOverdueInfo({ status: "Cancelled", receivedAt: new Date(now - 72 * 60 * 60 * 1000).toISOString() }).isOverdue).toBe(false);
  });

  it("trusts API overdue flags when present", () => {
    expect(
      getPackageOverdueInfo({
        status: "Shelved",
        isOverdue: true,
        heldHours: 30,
        overdueDays: 1,
        receivedAt: new Date().toISOString(),
      }),
    ).toMatchObject({ isOverdue: true, heldHours: 30, overdueDays: 1 });

    expect(
      getPackageOverdueInfo({
        status: "Shelved",
        isOverdue: false,
        receivedAt: new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString(),
      }).isOverdue,
    ).toBe(false);
  });

  it("formats waiting duration in hours and days", () => {
    expect(formatOverdueBadgeDuration({ isOverdue: true, heldHours: 14, overdueDays: 1 })).toBe("14h");
    expect(formatOverdueBadgeDuration({ isOverdue: true, heldHours: 30, overdueDays: 1 })).toBe("1d");
    expect(formatOverdueBadgeDuration({ isOverdue: true, heldHours: 48, overdueDays: 2 })).toBe("2d");
    expect(formatOverdueBadgeDuration({ isOverdue: true, heldHours: 0, overdueDays: 3 })).toBe("3d");

    expect(formatOverdueWaitingDuration({ isOverdue: true, heldHours: 1, overdueDays: 1 })).toBe("1 hour");
    expect(formatOverdueWaitingDuration({ isOverdue: true, heldHours: 14, overdueDays: 1 })).toBe("14 hours");
    expect(formatOverdueWaitingDuration({ isOverdue: true, heldHours: 24, overdueDays: 1 })).toBe("1 day");
    expect(formatOverdueWaitingDuration({ isOverdue: true, heldHours: 25, overdueDays: 1 })).toBe("1 day 1 hour");
    expect(formatOverdueWaitingDuration({ isOverdue: true, heldHours: 30, overdueDays: 1 })).toBe("1 day 6 hours");
    expect(formatOverdueWaitingDuration({ isOverdue: true, heldHours: 48, overdueDays: 2 })).toBe("2 days");
    expect(formatOverdueWaitingDuration({ isOverdue: true, heldHours: 50, overdueDays: 2 })).toBe("2 days 2 hours");
    expect(formatOverdueWaitingDuration({ isOverdue: true, heldHours: 0, overdueDays: 3 })).toBe("3 days");
  });
});
