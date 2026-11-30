import "fake-indexeddb/auto";
import { describe, it, expect, vi, afterEach } from "vitest";
import fc from "fast-check";
import { enqueue, listByStatus, _resetDb } from "./queue";
import { drainQueue } from "./sync";
import { API_BASE_URL } from "../services/api";

/**
 * Property 9: the offline queue preserves FIFO order of applied operations.
 * **Validates: Requirements 17.6, 17.7**
 */
async function freshDb() {
  await _resetDb();
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase("hoard-offline");
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

describe("Property 9: FIFO order of the offline queue", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends operations in enqueue order and only drains the accepted ones", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: 1, maxLength: 12 }),
        fc.integer({ min: 0, max: 12 }),
        async (ids, failAt) => {
          await freshDb();
          const sent: string[] = [];
          vi.stubGlobal(
            "fetch",
            vi.fn(async (url: string) => {
              if (sent.length === failAt) throw new Error("network");
              sent.push(url);
              return { ok: true, status: 201, json: async () => ({}) } as Response;
            }),
          );
          for (const [i, id] of ids.entries()) {
            await enqueue({
              entityType: "items",
              entityId: null,
              method: "POST",
              endpoint: `/items/${i}-${id}`,
              body: {},
              entityUpdatedAt: null,
            });
          }
          await drainQueue();
          const expected = ids.map((id, i) => `${API_BASE_URL}/items/${i}-${id}`);
          const accepted = Math.min(failAt, ids.length);
          // Sent order equals enqueue order, truncated at the first failure.
          expect(sent).toEqual(expected.slice(0, accepted));
          // Only accepted operations left the pending state.
          expect(await listByStatus("applied")).toHaveLength(accepted);
          expect(await listByStatus("pending")).toHaveLength(ids.length - accepted);
        },
      ),
      { numRuns: 100 },
    );
  }, 120_000);
});
