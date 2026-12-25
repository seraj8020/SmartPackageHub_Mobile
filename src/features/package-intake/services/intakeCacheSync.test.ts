const mockUpdate = jest.fn();

jest.mock("@/features/package-inbox/services/staffPackageCache", () => ({
  updateCachedStaffPackage: (...args: unknown[]) => mockUpdate(...args),
}));

import { syncStaffCacheAfterIntake } from "@/features/package-intake/services/intakeCacheSync";
import type { ConfirmIntakePayload, ConfirmIntakeResult } from "@/features/package-intake/services/intakeApi";

const payload: ConfirmIntakePayload = {
  awb: "AWB9",
  clientRequestId: "c1",
  isDamaged: false,
  matchStatus: "matched",
  isColdStorage: true,
  societyId: "s1",
  tower: "B",
  flatNumber: "202",
  recipientName: "Ravi",
  residentId: "r2",
  staffUserId: "u1",
  courier: "DTDC",
  weight: 2,
  length: 1,
  width: 1,
  height: 1,
  category: "Docs",
  shelfCode: "G-1-1",
  clientPhotoId: "ph1",
  isCod: true,
  codAmount: 10,
};

const result: ConfirmIntakeResult = {
  intakeId: "i1",
  packageId: "p1",
  pkgNumber: "PKG",
  awb: "AWB9",
  courier: "Amazon",
  shelfCode: "G-2-2",
  status: "Shelved",
  pickupQrPayload: "",
  notificationStatus: "Queued",
  matchStatus: "matched",
  photoStored: true,
  resident: { id: "r1", name: "Asha", tower: "A", flatNumber: "101", isActive: true, unit: "A-101" },
  isCod: true,
  codAmount: 12,
  codApprovalStatus: "Pending",
};

describe("intakeCacheSync", () => {
  beforeEach(() => mockUpdate.mockReset());

  it("skips queued, missing society, or missing package ids", () => {
    syncStaffCacheAfterIntake({ ...payload, societyId: "" }, result);
    syncStaffCacheAfterIntake(payload, { ...result, packageId: "" });
    syncStaffCacheAfterIntake(payload, { ...result, queuedOffline: true });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("maps confirm results into the staff cache", () => {
    syncStaffCacheAfterIntake(payload, result);
    expect(mockUpdate).toHaveBeenCalledWith(
      "s1",
      expect.objectContaining({
        id: "p1",
        recipientName: "Asha",
        tower: "A",
        flat: "101",
        courier: "Amazon",
        status: "Shelved",
        shelfCode: "G-2-2",
        hasArrivalPhoto: true,
      }),
    );
  });

  it("falls back to payload fields when the result is sparse", () => {
    syncStaffCacheAfterIntake(payload, {
      ...result,
      resident: null,
      courier: null,
      awb: "",
      status: "",
      shelfCode: "",
      photoStored: false,
      pkgNumber: "",
    });
    expect(mockUpdate).toHaveBeenCalledWith(
      "s1",
      expect.objectContaining({
        recipientName: "Ravi",
        courier: "DTDC",
        tracking: "AWB9",
        status: "Received",
        shelfCode: "G-1-1",
      }),
    );
  });
});
