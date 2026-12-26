export type PackageReturnReason =
  | "NotAsExpected"
  | "DamagedInside"
  | "Expired"
  | "TechnicalFault"
  | "Other";

export type ReturnPickupWindow = {
  windowStart: string;
  windowEnd: string;
  label: string;
};

export type RequestPackageReturnRequest = {
  residentId: string;
  reason: PackageReturnReason;
  note?: string;
  pickupWindowStartUtc?: string;
  pickupWindowEndUtc?: string;
  pickupWindowLabel?: string;
};

export type RequestPackageReturnResponse = {
  id?: string;
  packageId?: string;
  status?: string;
  message?: string;
  pickupWindowStartUtc?: string;
  pickupWindowEndUtc?: string;
  pickupWindowLabel?: string;
  /** The return is still created when the backend cannot deliver its notification. */
  notificationError?: string;
};

/** A local image selected by the resident, before it is uploaded. */
export type ReturnPhotoUpload = {
  uri: string;
  sortOrder: number;
  fileName?: string | null;
  mimeType?: string | null;
  /** True only for our compressed cache copy; safe to remove after upload. */
  isTemporaryUploadFile?: boolean;
};

export type ReturnPhoto = { id: string };

export type StaffPackageReturn = {
  id: string;
  packageId: string;
  residentId: string;
  societyId: string;
  status: string;
  shelfCode?: string;
  reason: string;
  note?: string;
  requestedAtUtc?: string;
  pickupWindowStartUtc?: string;
  pickupWindowEndUtc?: string;
  pickupWindowLabel?: string;
  pkgNumber?: string;
  isColdStorage: boolean;
  courierPartner?: string;
  courierAwb?: string;
  residentName?: string;
  towerWing?: string;
  unit?: string;
  hasHubIntakeDamage: boolean;
  hubIntakeDamageNote?: string;
  photos: ReturnPhoto[];
};

export type ReturnEligibilityInput = {
  status?: string | null;
  packageStatus?: string | null;
  returnStatus?: string | null;
  deliveredAt?: string | null;
  windowDays?: number;
  /** When true, blank status counts as Delivered (history list). */
  treatBlankAsDelivered?: boolean;
  /**
   * History rows are completed deliveries. Treat as delivered unless already
   * return-requested — do not require package lifecycle == Delivered.
   */
  fromDeliveryHistory?: boolean;
};

export type ReturnEligibility = {
  canRequest: boolean;
  alreadyRequested: boolean;
  isDelivered: boolean;
  withinWindow: boolean;
  /** Resident-facing status line (always set). */
  message: string;
};
