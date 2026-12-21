type QueueRow = {
  id: string;
  client_request_id: string;
  payload_json: string;
  status: string;
  attempts: number;
  next_attempt_at: number;
  last_error: string | null;
  created_at: number;
  updated_at: number;
  local_receipt_json: string | null;
};

const mockRows: QueueRow[] = [];

const mockFakeDb = {
  execAsync: jest.fn(async () => undefined),
  runAsync: jest.fn(async (sql: string, ...params: unknown[]) => {
    const text = sql.replace(/\s+/g, " ");
    if (text.includes("INSERT INTO intake_queue")) {
      mockRows.push({
        id: String(params[0]),
        client_request_id: String(params[1]),
        payload_json: String(params[2]),
        status: "pending",
        attempts: 0,
        next_attempt_at: Number(params[3]),
        last_error: null,
        created_at: Number(params[4]),
        updated_at: Number(params[5]),
        local_receipt_json: String(params[6]),
      });
      return;
    }
    if (text.includes("SET status = 'pending'")) {
      const now = Number(params[0]);
      for (const row of mockRows) {
        if (row.status === "syncing") {
          row.status = "pending";
          row.updated_at = now;
        }
      }
      return;
    }
    if (text.includes("SET next_attempt_at = 0")) {
      const now = Number(params[0]);
      for (const row of mockRows) {
        if (row.status === "pending" || row.status === "failed") {
          row.next_attempt_at = 0;
          row.updated_at = now;
        }
      }
      return;
    }
    if (text.includes("SET status = 'syncing'")) {
      const row = mockRows.find((item) => item.id === String(params[1]));
      if (row) {
        row.status = "syncing";
        row.updated_at = Number(params[0]);
      }
      return;
    }
    if (text.includes("SET status = 'synced'")) {
      const row = mockRows.find((item) => item.id === String(params[1]));
      if (row) {
        row.status = "synced";
        row.last_error = null;
        row.updated_at = Number(params[0]);
      }
      return;
    }
    if (text.includes("SET status = 'failed'")) {
      const row = mockRows.find((item) => item.id === String(params[4]));
      if (row) {
        row.status = "failed";
        row.attempts = Number(params[0]);
        row.next_attempt_at = Number(params[1]);
        row.last_error = String(params[2]);
        row.updated_at = Number(params[3]);
      }
      return;
    }
    if (text.includes("DELETE FROM intake_queue")) {
      const cutoff = Number(params[0]);
      for (let i = mockRows.length - 1; i >= 0; i -= 1) {
        if (mockRows[i].status === "synced" && mockRows[i].updated_at < cutoff) mockRows.splice(i, 1);
      }
    }
  }),
  getFirstAsync: jest.fn(async (sql: string) => {
    const text = sql.replace(/\s+/g, " ");
    if (text.includes("COUNT(*)")) {
      return { c: mockRows.filter((row) => ["pending", "failed", "syncing"].includes(row.status)).length };
    }
    if (text.includes("last_error")) {
      const found = [...mockRows]
        .filter((row) => ["pending", "failed", "syncing"].includes(row.status) && row.last_error?.trim())
        .sort((a, b) => b.updated_at - a.updated_at)[0];
      return found ? { last_error: found.last_error } : null;
    }
    return null;
  }),
  getAllAsync: jest.fn(async (_sql: string, now: number, limit: number) =>
    mockRows
      .filter((row) => (row.status === "pending" || row.status === "failed") && row.next_attempt_at <= now)
      .sort((a, b) => a.created_at - b.created_at)
      .slice(0, limit),
  ),
};

jest.mock("expo-sqlite", () => ({
  openDatabaseAsync: jest.fn(async () => mockFakeDb),
}));

jest.mock("expo-crypto", () => ({
  randomUUID: () => "queue-id-1",
}));

import * as SQLite from "expo-sqlite";
import {
  buildLocalReceipt,
  countPendingIntake,
  enqueueIntake,
  getLatestIntakeQueueError,
  listDueIntake,
  markIntakeFailed,
  markIntakeSynced,
  markIntakeSyncing,
  nextBackoffMs,
  prepareIntakeQueueForFlush,
  purgeSyncedOlderThan,
} from "@/features/package-intake/services/intakeQueueDb";
import type { ConfirmIntakePayload } from "@/features/package-intake/services/intakeApi";

const payload: ConfirmIntakePayload = {
  awb: "ABCDEFGH99",
  clientRequestId: "req-1",
  isDamaged: false,
  matchStatus: "matched",
  isColdStorage: false,
  recipientName: "Asha",
  residentId: "r1",
  tower: "A",
  flatNumber: "101",
  courier: "Amazon",
  isCod: true,
  codAmount: 25,
};

describe("intakeQueueDb", () => {
  beforeEach(() => {
    mockRows.length = 0;
    jest.spyOn(Date, "now").mockReturnValue(1_000_000);
  });

  afterEach(() => {
    (Date.now as jest.Mock).mockRestore?.();
  });

  it("opens a mocked sqlite database rather than a device DB", async () => {
    await countPendingIntake();
    expect(SQLite.openDatabaseAsync).toHaveBeenCalled();
  });

  it("builds a local offline receipt with or without a recipient", () => {
    expect(buildLocalReceipt(payload)).toMatchObject({
      pkgNumber: "LOCAL-ABCDEFGH",
      status: "QueuedOffline",
      queuedOffline: true,
      resident: { name: "Asha", unit: "A-101" },
      codApprovalStatus: "Pending",
    });
    expect(buildLocalReceipt({ ...payload, recipientName: undefined, isCod: false }).resident).toBeNull();
    expect(buildLocalReceipt({ ...payload, recipientName: "Solo", tower: undefined, flatNumber: undefined }).resident?.unit).toBe(
      "Solo",
    );
  });

  it("enqueues, lists due rows, and tracks pending counts", async () => {
    const receipt = await enqueueIntake(payload);
    expect(receipt.queuedOffline).toBe(true);
    await expect(countPendingIntake()).resolves.toBe(1);
    const due = await listDueIntake(10);
    expect(due).toHaveLength(1);
    expect(due[0].clientRequestId).toBe("req-1");
  });

  it("recovers syncing rows, forces backoff, and marks outcomes", async () => {
    await enqueueIntake(payload);
    await markIntakeSyncing("queue-id-1");
    await expect(listDueIntake()).resolves.toHaveLength(0);
    await prepareIntakeQueueForFlush(true);
    await expect(listDueIntake()).resolves.toHaveLength(1);

    await markIntakeFailed("queue-id-1", 1, "x".repeat(600));
    await expect(getLatestIntakeQueueError()).resolves.toHaveLength(500);
    await expect(listDueIntake()).resolves.toHaveLength(0);

    mockRows[0].next_attempt_at = 0;
    await markIntakeSynced("queue-id-1");
    await expect(countPendingIntake()).resolves.toBe(0);
    await expect(getLatestIntakeQueueError()).resolves.toBeNull();
  });

  it("purges old synced rows and caps backoff", async () => {
    await enqueueIntake(payload);
    await markIntakeSynced("queue-id-1");
    mockRows[0].updated_at = 1;
    await purgeSyncedOlderThan(10);
    expect(mockRows).toHaveLength(0);
    expect(nextBackoffMs(0)).toBe(2000);
    expect(nextBackoffMs(20)).toBe(15 * 60 * 1000);
  });
});
