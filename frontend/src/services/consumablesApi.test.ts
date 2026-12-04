import { afterEach, describe, expect, it, vi } from "vitest";
import { API_BASE_URL } from "./api";
import { consumablePhotoUrl, consumablesApi } from "./consumablesApi";

function mockFetch(body: unknown, status = 200) {
  const spy = vi.fn().mockResolvedValue(
    new Response(status === 204 ? null : JSON.stringify(body), { status }),
  );
  vi.stubGlobal("fetch", spy);
  return spy;
}

afterEach(() => vi.unstubAllGlobals());

describe("consumablesApi", () => {
  it("builds the list query from the filters", async () => {
    const spy = mockFetch([]);
    await consumablesApi.list({ search: " AA ", category: "batteries", lowOnly: true });
    expect(spy.mock.calls[0]?.[0]).toBe(`${API_BASE_URL}/consumables?search=AA&category=batteries&low_only=true`);
  });

  it("sends snake_case bodies when registering a movement", async () => {
    const spy = mockFetch({ id: "m1", consumable_id: "c1", quantity_after: 3 });
    const result = await consumablesApi.addMovement("c1", { kind: "out", quantity: 2, occurredOn: "2026-12-03" });
    const init = spy.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual({ kind: "out", quantity: 2, occurred_on: "2026-12-03" });
    expect(result.quantityAfter).toBe(3);
  });

  it("returns the categories with their counts", async () => {
    mockFetch({ categories: ["batteries", "other"], counts: { batteries: 2 } });
    expect(await consumablesApi.categories()).toEqual({
      categories: ["batteries", "other"],
      counts: { batteries: 2 },
    });
  });

  it("uploads the photo as multipart without a JSON content type", async () => {
    const spy = mockFetch({ id: "c1", has_photo: true });
    await consumablesApi.uploadPhoto("c1", new File(["x"], "p.png", { type: "image/png" }));
    const init = spy.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe("PUT");
    expect(init.body).toBeInstanceOf(FormData);
    expect((init.headers as Record<string, string>)["Content-Type"]).toBeUndefined();
  });

  it("returns the authenticated photo url with a cache-busting version", () => {
    expect(consumablePhotoUrl("c1", "2026-12-03T10:00")).toBe(`${API_BASE_URL}/consumables/c1/photo?v=2026-12-03T10%3A00`);
  });
});
