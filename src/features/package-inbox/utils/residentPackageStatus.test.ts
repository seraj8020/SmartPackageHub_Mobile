import { getPackageOverdueInfo } from "@/features/package-inbox/utils/residentPackageStatus";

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
    ).toMatchObject({ isOverdue: true, overdueDays: 1 });

    expect(
      getPackageOverdueInfo({
        status: "Shelved",
        isOverdue: false,
        receivedAt: new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString(),
      }).isOverdue,
    ).toBe(false);
  });
});
