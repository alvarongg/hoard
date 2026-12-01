import { afterEach, describe, expect, it, vi } from "vitest";

import { lookupApi } from "./lookupApi";

afterEach(() => vi.unstubAllGlobals());

describe("lookupApi", () => {
  it("queries by code and camel-cases the response", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ code: "1", valid: true, matches: [], owned_item_ids: ["a"] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const result = await lookupApi.byCode("0045496830434");
    expect(String((fetchMock.mock.calls as unknown as string[][])[0]?.[0])).toContain("/lookup?code=0045496830434");
    expect(result.ownedItemIds).toEqual(["a"]);
  });

  it("encodes the title query", async () => {
    const fetchMock = vi.fn(async () => new Response("[]", { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    await lookupApi.byTitle("super mario & luigi");
    expect(String((fetchMock.mock.calls as unknown as string[][])[0]?.[0])).toContain("/lookup/title?q=super%20mario%20%26%20luigi");
  });
});
