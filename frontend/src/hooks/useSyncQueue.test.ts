import "fake-indexeddb/auto";
import { renderHook, act, waitFor } from "@testing-library/react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { useSyncQueue } from "./useSyncQueue";
import { enqueue, listByStatus, markFailed, markConflict, _resetDb } from "../offline/queue";

function setOnline(value: boolean) {
  Object.defineProperty(navigator, "onLine", { configurable: true, value });
}
const op = (endpoint = "/collections") => ({
  entityType: "collections",
  entityId: null,
  method: "POST" as const,
  endpoint,
  body: { name: "x" },
  entityUpdatedAt: null,
});
const okResponse = () => ({ ok: true, status: 201, json: async () => ({}) }) as Response;

describe("useSyncQueue", () => {
  beforeEach(async () => {
    await _resetDb();
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase("hoard-offline");
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okResponse()));
  });
  afterEach(() => {
    setOnline(true);
    vi.unstubAllGlobals();
  });

  it("drains pending operations when online and exposes counts", async () => {
    setOnline(true);
    await enqueue(op());
    const { result } = renderHook(() => useSyncQueue());
    await waitFor(() => expect(result.current.counts.applied).toBe(1));
    expect(result.current.counts.pending).toBe(0);
  });

  it("does not drain while offline, drains on reconnect", async () => {
    setOnline(false);
    await enqueue(op());
    const { result } = renderHook(() => useSyncQueue());
    await waitFor(() => expect(result.current.counts.pending).toBe(1));
    expect(fetch).not.toHaveBeenCalled();
    await act(async () => {
      setOnline(true);
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(() => expect(result.current.counts.applied).toBe(1));
  });

  it("retry re-queues a failed operation and sends it", async () => {
    setOnline(true);
    const created = await enqueue(op());
    await markFailed(created.id, "HTTP 422");
    const { result } = renderHook(() => useSyncQueue());
    await waitFor(() => expect(result.current.failed).toHaveLength(1));
    await act(async () => {
      await result.current.retry(created.id);
    });
    await waitFor(() => expect(result.current.counts.applied).toBe(1));
  });

  it("resolveConflict(false) discards, resolveConflict(true) re-applies", async () => {
    setOnline(true);
    const a = await enqueue(op("/a"));
    const b = await enqueue(op("/b"));
    await markConflict(a.id);
    await markConflict(b.id);
    const { result } = renderHook(() => useSyncQueue());
    await waitFor(() => expect(result.current.conflicts).toHaveLength(2));
    await act(async () => {
      await result.current.resolveConflict(a.id, false);
    });
    await act(async () => {
      await result.current.resolveConflict(b.id, true);
    });
    await waitFor(() => expect(result.current.counts.applied).toBe(1));
    expect(await listByStatus("conflict")).toHaveLength(0);
  });
});
