import * as SecureStore from "expo-secure-store";
import type {
  PackageReturnReason,
  ReturnPhotoUpload,
  ReturnPickupWindow,
} from "@/features/package-returns/models/packageReturn.types";

const DRAFT_KEY = "SPH_return_request_draft";

export type ReturnRequestDraft = {
  packageId: string;
  packageLabel: string;
  reason: PackageReturnReason | null;
  note: string;
  pickupWindow?: ReturnPickupWindow | null;
  photos: ReturnPhotoUpload[];
  /** Set immediately before the OS picker opens; used to restore a killed activity. */
  pickerPending: boolean;
};

export async function getReturnRequestDraft(): Promise<ReturnRequestDraft | null> {
  try {
    const raw = await SecureStore.getItemAsync(DRAFT_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as ReturnRequestDraft;
    return draft.packageId && draft.packageLabel ? draft : null;
  } catch {
    return null;
  }
}

export async function saveReturnRequestDraft(draft: ReturnRequestDraft): Promise<void> {
  await SecureStore.setItemAsync(DRAFT_KEY, JSON.stringify(draft));
}

export async function clearReturnRequestDraft(): Promise<void> {
  await SecureStore.deleteItemAsync(DRAFT_KEY).catch(() => undefined);
}
