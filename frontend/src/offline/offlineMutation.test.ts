import "fake-indexeddb/auto";
import { describe, it, expect, afterEach, vi } from "vitest";
import { enqueueIfOffline, OPERATION_QUEUED_EVENT } from "./offlineMutation";
import { listByStatus } from "./queue";

function setOnline(value: boolean) {
  Object.defineProperty(navigator, "onLine", { configurable: true, value });
}

describe("enqueueIfOffline", () => {
  afterEach(() => setOnline(true));

  it("returns null when online", async () => {
    setOnline(true);
    expect(await enqueueIfOffline("/collections", { method: "POST", body: "{}" })).toBeNull();
  });

  it("returns null for GET requests", async () => {
    setOnline(false);
    expect(await enqueueIfOffline("/collections", {})).toBeNull();
  });

  it("returns null for FormData and non-queueable endpoints", async () => {
    setOnline(false);
    expect(
      await enqueueIfOffline("/items/1/images", { method: "POST", body: new FormData() }),
    ).toBeNull();
    expect(await enqueueIfOffline("/backups", { method: "POST", body: "{}" })).toBeNull();
  });

  it("queues a JSON mutation and emits the event", async () => {
    setOnline(false);
    const handler = vi.fn();
    window.addEventListener(OPERATION_QUEUED_EVENT, handler);
    const before = (await listByStatus("pending")).length;
    const result = await enqueueIfOffline("/collections/c9?x=1", {
      method: "PUT",
      body: JSON.stringify({ name: "n", updated_at: "2024-01-01T00:00:00Z" }),
    });
    window.removeEventListener(OPERATION_QUEUED_EVENT, handler);
    expect(result?.queued).toBe(true);
    expect(handler).toHaveBeenCalledTimes(1);
    const pending = await listByStatus("pending");
    expect(pending).toHaveLength(before + 1);
    const last = pending[pending.length - 1];
    expect(last?.entityType).toBe("collections");
    expect(last?.entityId).toBe("c9");
    expect(last?.entityUpdatedAt).toBe("2024-01-01T00:00:00Z");
  });
});
