import NetInfo from "@react-native-community/netinfo";
import {
  batchConfirmIntake,
  confirmIntake,
  uploadParcelPhoto,
  type ConfirmIntakePayload,
} from "@/features/package-intake/services/intakeApi";
import { syncStaffCacheAfterIntake } from "@/features/package-intake/services/intakeCacheSync";
import {
  countPendingIntake,
  getLatestIntakeQueueError,
  listDueIntake,
  markIntakeFailed,
  markIntakeSynced,
  markIntakeSyncing,
  prepareIntakeQueueForFlush,
  purgeSyncedOlderThan,
} from "@/features/package-intake/services/intakeQueueDb";

/** Upload deferred arrival photo before confirm so ConfirmIntake can link PackageImage. */
async function ensureQueuedArrivalUploaded(payload: ConfirmIntakePayload): Promise<void> {
  if (!payload.clientPhotoId || !payload.localArrivalPhotoUri) return;
  await uploadParcelPhoto(payload.clientPhotoId, payload.localArrivalPhotoUri);
}

type SyncListener = (pendingCount: number) => void;

let flushing = false;
let started = false;
let netUnsub: (() => void) | null = null;
const listeners = new Set<SyncListener>();

async function notify(): Promise<void> {
  const count = await countPendingIntake();
  listeners.forEach((listener) => listener(count));
}

export function subscribeIntakeQueue(listener: SyncListener): () => void {
  listeners.add(listener);
  void countPendingIntake().then(listener).catch(() => listener(0));
  return () => {
    listeners.delete(listener);
  };
}

export async function flushIntakeQueue(options?: { force?: boolean }): Promise<{
  pending: number;
  lastError: string | null;
}> {
  const force = Boolean(options?.force);
  if (flushing) {
    return {
      pending: await countPendingIntake(),
      lastError: await getLatestIntakeQueueError(),
    };
  }

  const net = await NetInfo.fetch();
  if (!net.isConnected) {
    await notify();
    return {
      pending: await countPendingIntake(),
      lastError: "Phone is offline",
    };
  }

  flushing = true;
  try {
    await prepareIntakeQueueForFlush(force);
    await purgeSyncedOlderThan();
    const due = await listDueIntake(20);
    if (due.length === 0) {
      return {
        pending: await countPendingIntake(),
        lastError: await getLatestIntakeQueueError(),
      };
    }

    for (const row of due) {
      await markIntakeSyncing(row.id);
    }

    const payloads = due.map((row) => ({
      id: row.id,
      attempts: row.attempts,
      payload: JSON.parse(row.payloadJson) as ConfirmIntakePayload,
    }));

    try {
      const uploadFailedIds = new Set<string>();
      for (const item of payloads) {
        try {
          await ensureQueuedArrivalUploaded(item.payload);
        } catch (err) {
          uploadFailedIds.add(item.id);
          const message = err instanceof Error ? err.message : "Arrival photo upload failed";
          await markIntakeFailed(item.id, item.attempts + 1, message);
        }
      }

      const toBatch = payloads.filter((item) => !uploadFailedIds.has(item.id));
      if (toBatch.length === 0) {
        return {
          pending: await countPendingIntake(),
          lastError: await getLatestIntakeQueueError(),
        };
      }

      const batch = await batchConfirmIntake(toBatch.map((item) => item.payload));
      const byClientId = new Map(
        batch.results.map((result) => [result.clientRequestId ?? "", result]),
      );

      for (const item of toBatch) {
        const result =
          byClientId.get(item.payload.clientRequestId) ??
          batch.results.find(
            (row) =>
              (row.awb ?? "").toUpperCase() === item.payload.awb.trim().toUpperCase(),
          );

        if (result?.succeeded) {
          if (result.intake) {
            syncStaffCacheAfterIntake(item.payload, result.intake);
          }
          await markIntakeSynced(item.id);
          continue;
        }

        const message = result?.error ?? `Batch item failed (${result?.statusCode ?? 0})`;
        await markIntakeFailed(item.id, item.attempts + 1, message);
      }
    } catch {
      // Batch endpoint unavailable / network flake → fall back to single confirms.
      for (const item of payloads) {
        try {
          await ensureQueuedArrivalUploaded(item.payload);
          const confirmed = await confirmIntake(item.payload);
          syncStaffCacheAfterIntake(item.payload, confirmed);
          await markIntakeSynced(item.id);
        } catch (err) {
          const message = err instanceof Error ? err.message : "Sync failed";
          await markIntakeFailed(item.id, item.attempts + 1, message);
        }
      }
    }

    return {
      pending: await countPendingIntake(),
      lastError: await getLatestIntakeQueueError(),
    };
  } finally {
    // Never leave rows stuck in syncing if flush aborts mid-way.
    await prepareIntakeQueueForFlush(false);
    flushing = false;
    await notify();
  }
}

export function startIntakeQueueSync(): void {
  if (started) return;
  started = true;

  netUnsub = NetInfo.addEventListener((state) => {
    if (state.isConnected) {
      void flushIntakeQueue();
    }
  });

  void flushIntakeQueue({ force: true });
  // Periodic sweep so backoff windows eventually fire while app is open.
  setInterval(() => {
    void flushIntakeQueue();
  }, 30_000);
}

export function stopIntakeQueueSync(): void {
  netUnsub?.();
  netUnsub = null;
  started = false;
}
