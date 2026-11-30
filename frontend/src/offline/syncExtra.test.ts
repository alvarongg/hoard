import "fake-indexeddb/auto";
import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import {
  enqueue,
  listByStatus,
  remove,
  requeue,
  subscribeQueue,
  _resetDb,
} from "./queue";
import { drainQueue, setInvalidator } from "./sync";
import type { NewQueuedOperation } from "./types";

function op(overrides: Partial<NewQueuedOperation> = {}): NewQueuedOperation {
  return {
    entityType: "collections",
    entityId: null,
    method: "POST",
    endpoint: "/collections",
    body: { name: "x" },
    entityUpdatedAt: null,
    ...overrides,
  };
}
const ok = () => ({ ok: true, status: 201, json: async () => ({}) }) as Response;

async function resetDb() {
  await _resetDb();
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase("hoard-offline");
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

describe("drainQueue (extra)", () => {
  beforeEach(async () => {
    await resetDb();
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    setInvalidator(null);
    vi.unstubAllGlobals();
  });

  it("two simultaneous drains do not send an operation twice", async () => {
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    fetchMock.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 10));
      return ok();
    });
    await enqueue(op({ endpoint: "/a" }));
    await enqueue(op({ endpoint: "/b" }));
    await Promise.all([drainQueue(), drainQueue()]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await listByStatus("applied")).toHaveLength(2);
  });

  it("detects conflicts when the server returns snake_case updated_at", async () => {
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ updated_at: "2030-01-01T00:00:00Z" }),
    } as Response);
    await enqueue(
      op({
        method: "PUT",
        entityId: "c1",
        endpoint: "/collections/c1",
        entityUpdatedAt: "2020-01-01T00:00:00Z",
      }),
    );
    const result = await drainQueue();
    expect(result.conflicts).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("409 from the server marks conflict", async () => {
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    fetchMock.mockResolvedValue({ ok: false, status: 409, json: async () => ({}) });
    await enqueue(op());
    const result = await drainQueue();
    expect(result.conflicts).toBe(1);
  });

  it("invalidates the entity type of applied and conflicted operations", async () => {
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    fetchMock.mockResolvedValue(ok());
    const invalidate = vi.fn();
    setInvalidator(invalidate);
    await enqueue(op({ entityType: "wishlist" }));
    await drainQueue();
    expect(invalidate).toHaveBeenCalledWith("wishlist");
  });

  it("stops after 5 failed network attempts and marks failed", async () => {
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    fetchMock.mockRejectedValue(new Error("network"));
    await enqueue(op());
    for (let i = 0; i < 5; i++) await drainQueue();
    expect(await listByStatus("failed")).toHaveLength(1);
    expect(await listByStatus("pending")).toHaveLength(0);
  });
});

describe("queue helpers", () => {
  beforeEach(resetDb);

  it("requeue resets a failed operation to pending", async () => {
    const created = await enqueue(op());
    const { markFailed } = await import("./queue");
    await markFailed(created.id, "boom");
    await requeue(created.id);
    const pending = await listByStatus("pending");
    expect(pending).toHaveLength(1);
    expect(pending[0]?.error).toBeNull();
  });

  it("remove deletes the operation and notifies subscribers", async () => {
    const created = await enqueue(op());
    const listener = vi.fn();
    const unsubscribe = subscribeQueue(listener);
    await remove(created.id);
    expect(listener).toHaveBeenCalled();
    expect(await listByStatus("pending")).toHaveLength(0);
    unsubscribe();
  });
});
