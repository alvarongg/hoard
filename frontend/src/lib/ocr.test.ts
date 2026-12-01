import { afterEach, describe, expect, it, vi } from "vitest";

import { buildSearchQuery, isOcrAvailable } from "./ocr";

afterEach(() => vi.unstubAllGlobals());

function stubFetch(existing: string[]): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => ({
      ok: existing.some((e) => url.endsWith(e)),
      headers: new Headers({ "content-type": "application/octet-stream" }),
    })),
  );
}

describe("isOcrAvailable", () => {
  it("is false when the worker asset is missing", async () => {
    stubFetch(["/lang/eng.traineddata.gz"]);
    expect(await isOcrAvailable("en")).toBe(false);
  });

  it("is false when no language data is installed", async () => {
    stubFetch(["/worker.min.js"]);
    expect(await isOcrAvailable("es")).toBe(false);
  });

  it("is true with worker and one language", async () => {
    stubFetch(["/worker.min.js", "/lang/eng.traineddata.gz"]);
    expect(await isOcrAvailable("es")).toBe(true);
  });

  it("treats an HTML SPA fallback as missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, headers: new Headers({ "content-type": "text/html" }) })),
    );
    expect(await isOcrAvailable("en")).toBe(false);
  });

  it("is false when fetch fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    expect(await isOcrAvailable("en")).toBe(false);
  });
});

describe("buildSearchQuery", () => {
  it("keeps the longest lines and strips noise", () => {
    const text = "™ ©\nSUPER MARIO BROS.\nNintendo\n!!\nfor the NES system";
    expect(buildSearchQuery(text)).toBe("for the NES system SUPER MARIO BROS Nintendo");
  });

  it("returns empty for text without usable lines", () => {
    expect(buildSearchQuery("  \n.. \n")).toBe("");
  });
});
