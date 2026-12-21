const mockFetchNet = jest.fn();
const mockAddListener = jest.fn(() => jest.fn());
const mockBatch = jest.fn();
const mockConfirm = jest.fn();
const mockUpload = jest.fn();
const mockCacheSync = jest.fn();
const mockCount = jest.fn();
const mockLatestError = jest.fn();
const mockListDue = jest.fn();
const mockMarkFailed = jest.fn();
const mockMarkSynced = jest.fn();
const mockMarkSyncing = jest.fn();
const mockPrepare = jest.fn();
const mockPurge = jest.fn();

jest.mock("@react-native-community/netinfo", () => ({
  __esModule: true,
  default: {
    fetch: (...args: unknown[]) => mockFetchNet(...args),
    addEventListener: (...args: unknown[]) => mockAddListener(...args),
  },
}));

jest.mock("@/features/package-intake/services/intakeApi", () => ({
  batchConfirmIntake: (...args: unknown[]) => mockBatch(...args),
  confirmIntake: (...args: unknown[]) => mockConfirm(...args),
  uploadParcelPhoto: (...args: unknown[]) => mockUpload(...args),
}));

jest.mock("@/features/package-intake/services/intakeCacheSync", () => ({
  syncStaffCacheAfterIntake: (...args: unknown[]) => mockCacheSync(...args),
}));

jest.mock("@/features/package-intake/services/intakeQueueDb", () => ({
  countPendingIntake: (...args: unknown[]) => mockCount(...args),
  getLatestIntakeQueueError: (...args: unknown[]) => mockLatestError(...args),
  listDueIntake: (...args: unknown[]) => mockListDue(...args),
  markIntakeFailed: (...args: unknown[]) => mockMarkFailed(...args),
  markIntakeSynced: (...args: unknown[]) => mockMarkSynced(...args),
  markIntakeSyncing: (...args: unknown[]) => mockMarkSyncing(...args),
  prepareIntakeQueueForFlush: (...args: unknown[]) => mockPrepare(...args),
  purgeSyncedOlderThan: (...args: unknown[]) => mockPurge(...args),
}));

import {
  flushIntakeQueue,
  startIntakeQueueSync,
  stopIntakeQueueSync,
  subscribeIntakeQueue,
} from "@/features/package-intake/services/intakeQueueSync";

const dueRow = {
  id: "q1",
  clientRequestId: "c1",
  payloadJson: JSON.stringify({
    awb: "AWB1",
    clientRequestId: "c1",
    clientPhotoId: "ph1",
    localArrivalPhotoUri: "file://p.jpg",
  }),
  status: "pending",
  attempts: 1,
  nextAttemptAt: 0,
  lastError: null,
  createdAt: 1,
  updatedAt: 1,
  localReceiptJson: null,
};

describe("intakeQueueSync", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(global, "setInterval").mockImplementation((() => 1) as unknown as typeof setInterval);
    mockFetchNet.mockReset();
    mockAddListener.mockClear();
    mockBatch.mockReset();
    mockConfirm.mockReset();
    mockUpload.mockReset();
    mockCacheSync.mockReset();
    mockCount.mockReset();
    mockLatestError.mockReset();
    mockListDue.mockReset();
    mockMarkFailed.mockReset();
    mockMarkSynced.mockReset();
    mockMarkSyncing.mockReset();
    mockPrepare.mockReset();
    mockPurge.mockReset();
    mockFetchNet.mockResolvedValue({ isConnected: true });
    mockCount.mockResolvedValue(0);
    mockLatestError.mockResolvedValue(null);
    mockListDue.mockResolvedValue([]);
    mockPrepare.mockResolvedValue(undefined);
    mockPurge.mockResolvedValue(undefined);
    mockMarkFailed.mockResolvedValue(undefined);
    mockMarkSynced.mockResolvedValue(undefined);
    mockMarkSyncing.mockResolvedValue(undefined);
    mockUpload.mockResolvedValue(undefined);
    stopIntakeQueueSync();
  });

  afterEach(() => {
    stopIntakeQueueSync();
    (global.setInterval as unknown as jest.Mock).mockRestore?.();
    jest.useRealTimers();
  });

  it("notifies subscribers with pending counts and recovers from count errors", async () => {
    mockCount.mockResolvedValueOnce(3);
    const listener = jest.fn();
    const unsub = subscribeIntakeQueue(listener);
    await Promise.resolve();
    expect(listener).toHaveBeenCalledWith(3);
    unsub();

    mockCount.mockRejectedValueOnce(new Error("db"));
    const fallback = jest.fn();
    subscribeIntakeQueue(fallback);
    await Promise.resolve();
    await Promise.resolve();
    expect(fallback).toHaveBeenCalledWith(0);
  });

  it("returns offline without flushing", async () => {
    mockFetchNet.mockResolvedValue({ isConnected: false });
    mockCount.mockResolvedValue(2);
    await expect(flushIntakeQueue()).resolves.toEqual({ pending: 2, lastError: "Phone is offline" });
  });

  it("returns early when nothing is due", async () => {
    mockCount.mockResolvedValue(0);
    mockLatestError.mockResolvedValue("old");
    await expect(flushIntakeQueue({ force: true })).resolves.toEqual({ pending: 0, lastError: "old" });
    expect(mockPrepare).toHaveBeenCalledWith(true);
  });

  it("uploads photos, batches successes, and matches by AWB fallback", async () => {
    mockListDue.mockResolvedValue([dueRow, { ...dueRow, id: "q2", payloadJson: JSON.stringify({ awb: "AWB2", clientRequestId: "c2" }) }]);
    mockBatch.mockResolvedValue({
      results: [
        { clientRequestId: "c1", succeeded: true, intake: { packageId: "p1" } },
        { awb: "awb2", succeeded: false, error: "dup", statusCode: 409 },
      ],
    });
    mockCount.mockResolvedValue(1);
    mockLatestError.mockResolvedValue("dup");
    await expect(flushIntakeQueue()).resolves.toEqual({ pending: 1, lastError: "dup" });
    expect(mockUpload).toHaveBeenCalledWith("ph1", "file://p.jpg");
    expect(mockCacheSync).toHaveBeenCalled();
    expect(mockMarkSynced).toHaveBeenCalledWith("q1");
    expect(mockMarkFailed).toHaveBeenCalledWith("q2", 2, "dup");
  });

  it("returns the in-flight snapshot when a flush is already running", async () => {
    let releasePrepare: () => void = () => undefined;
    mockPrepare.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          releasePrepare = resolve;
        }),
    );
    mockCount.mockResolvedValue(4);
    mockLatestError.mockResolvedValue("busy");
    const first = flushIntakeQueue();
    await Promise.resolve();
    await Promise.resolve();
    await expect(flushIntakeQueue()).resolves.toEqual({ pending: 4, lastError: "busy" });
    mockPrepare.mockResolvedValue(undefined);
    releasePrepare();
    await first;
  });

  it("records non-Error photo failures and batch misses without intake payloads", async () => {
    mockListDue.mockResolvedValue([
      dueRow,
      { ...dueRow, id: "q4", payloadJson: JSON.stringify({ awb: "AWB4", clientRequestId: "c4" }) },
      { ...dueRow, id: "q5", payloadJson: JSON.stringify({ awb: "AWB5", clientRequestId: "c5" }) },
    ]);
    mockUpload.mockRejectedValueOnce("nope").mockResolvedValue(undefined);
    mockBatch.mockResolvedValue({
      results: [
        { clientRequestId: "c4", succeeded: true },
        { clientRequestId: "c5", succeeded: false, statusCode: 500 },
      ],
    });
    mockCount.mockResolvedValue(2);
    await flushIntakeQueue();
    expect(mockMarkFailed).toHaveBeenCalledWith("q1", 2, "Arrival photo upload failed");
    expect(mockMarkSynced).toHaveBeenCalledWith("q4");
    expect(mockMarkFailed).toHaveBeenCalledWith("q5", 2, "Batch item failed (500)");
  });

  it("marks photo upload failures and skips empty batches", async () => {
    mockListDue.mockResolvedValue([dueRow]);
    mockUpload.mockRejectedValue(new Error("photo fail"));
    mockCount.mockResolvedValue(1);
    mockLatestError.mockResolvedValue("photo fail");
    await expect(flushIntakeQueue()).resolves.toEqual({ pending: 1, lastError: "photo fail" });
    expect(mockBatch).not.toHaveBeenCalled();
  });

  it("falls back to single confirm when the batch endpoint fails", async () => {
    mockListDue.mockResolvedValue([
      dueRow,
      { ...dueRow, id: "q3", payloadJson: JSON.stringify({ awb: "AWB3", clientRequestId: "c3" }) },
    ]);
    mockBatch.mockRejectedValue(new Error("batch unavailable"));
    mockConfirm.mockResolvedValueOnce({ packageId: "p3" }).mockRejectedValueOnce("nope");
    mockCount.mockResolvedValue(1);
    await flushIntakeQueue();
    expect(mockConfirm).toHaveBeenCalledTimes(2);
    expect(mockMarkSynced).toHaveBeenCalledWith("q1");
    expect(mockMarkFailed).toHaveBeenCalledWith("q3", 2, "Sync failed");
  });

  it("starts once, flushes on reconnect, and stops", async () => {
    mockFetchNet.mockResolvedValue({ isConnected: true });
    startIntakeQueueSync();
    startIntakeQueueSync();
    expect(mockAddListener).toHaveBeenCalledTimes(1);
    const listener = mockAddListener.mock.calls[0][0] as (state: { isConnected: boolean }) => void;
    listener({ isConnected: true });
    listener({ isConnected: false });
    stopIntakeQueueSync();
    expect(mockAddListener.mock.results[0].value).toHaveBeenCalled();
  });
});
